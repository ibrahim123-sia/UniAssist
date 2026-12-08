import fs from "fs";
import path from "path";
import { AwsClient } from "aws4fetch";

// Uploaded files live on local disk (uploads/...). When R2 is configured they
// are also copied to the bucket under the same key ("uploads/issues/<file>"),
// because a Cloudflare container's disk is wiped whenever it sleeps or is
// redeployed. The Cloudflare Worker serves the public uploads (avatars, event
// posters) straight from the bucket; the fallback below covers anything else
// that reaches this server. Complaint attachments (uploads/issues/) are
// private: only sendPrivateUpload serves them, after an access check.
//
// Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
// (R2_ENDPOINT instead of R2_ACCOUNT_ID for another S3-compatible store).
// Without them everything stays local-only (development).

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
const R2_ENDPOINT = (
  process.env.R2_ENDPOINT || (R2_ACCOUNT_ID ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "")
).replace(/\/+$/, "");

export const remoteStorageEnabled = Boolean(R2_ENDPOINT && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET);

const r2 = remoteStorageEnabled
  ? new AwsClient({
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      service: "s3",
      region: "auto",
    })
  : null;

const objectUrl = (key) => `${R2_ENDPOINT}/${R2_BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`;

// "uploads/issues/x.pdf", "/uploads/issues/x.pdf" or an absolute path under
// the working directory → "uploads/issues/x.pdf". Anything outside uploads/
// → null, so a bad value can never touch other keys.
export const uploadKey = (fileOrUrl) => {
  if (!fileOrUrl) return null;
  let rel = String(fileOrUrl).replace(/\\/g, "/");
  // A stored URL ("/uploads/...") looks absolute to path.isAbsolute too.
  if (rel.startsWith("/uploads/")) rel = rel.slice(1);
  else if (path.isAbsolute(rel)) rel = path.relative(process.cwd(), rel).replace(/\\/g, "/");
  const normalized = path.posix.normalize(rel);
  return normalized.startsWith("uploads/") && !normalized.includes("..") ? normalized : null;
};

// Copy a file multer just wrote to the bucket. Resolves immediately when R2
// isn't configured.
export async function putUpload(filePath, contentType) {
  if (!r2) return;
  const key = uploadKey(filePath);
  if (!key) throw new Error("Upload path outside uploads/");
  const body = await fs.promises.readFile(filePath);
  const res = await r2.fetch(objectUrl(key), {
    method: "PUT",
    body,
    headers: { "Content-Type": contentType || "application/octet-stream" },
  });
  if (!res.ok) throw new Error(`Storing the file failed (R2 ${res.status})`);
}

// Best-effort delete of an upload, locally and in the bucket. Never throws.
export function deleteUpload(fileOrUrl) {
  const key = uploadKey(fileOrUrl);
  if (!key) return;
  fs.unlink(path.join(process.cwd(), key), () => {});
  if (r2) {
    r2.fetch(objectUrl(key), { method: "DELETE" })
      .then((res) => {
        if (!res.ok && res.status !== 404) console.error(`R2 delete failed for ${key}: ${res.status}`);
      })
      .catch((error) => console.error(`R2 delete failed for ${key}:`, error.message));
  }
}

// Private upload folders, relative to uploads/ (complaint attachments).
const PRIVATE_UPLOAD_DIRS = ["issues"];

// Is this request path (relative to the /uploads mount) inside a private
// folder? Decoded and normalised first, so "/%69ssues/x", "/avatars/../issues/x"
// or "//ISSUES/x" can't slip past to the public static handler.
export function isPrivateUploadPath(reqPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(reqPath || ""));
  } catch {
    return true; // malformed: refuse
  }
  // No legitimate upload path has a colon; on Windows "issues::$INDEX_ALLOCATION"
  // would open the issues folder under another name.
  if (decoded.includes(":")) return true;
  const first = path.posix.normalize(`/${decoded.replace(/\\/g, "/")}`).split("/")[1] || "";
  return PRIVATE_UPLOAD_DIRS.includes(first.toLowerCase());
}

// Stream one object from the bucket. → true when sent, false when R2 isn't
// configured or doesn't have it. Throws on a network error.
async function sendFromRemote(req, res, key, cacheControl, contentType) {
  if (!r2) return false;
  const remote = await r2.fetch(objectUrl(key), { method: req.method === "HEAD" ? "HEAD" : "GET" });
  if (!remote.ok) return false;
  res.set("Content-Type", contentType || remote.headers.get("content-type") || "application/octet-stream");
  const length = remote.headers.get("content-length");
  if (length) res.set("Content-Length", length);
  res.set("Cache-Control", cacheControl);
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  res.end(Buffer.from(await remote.arrayBuffer()));
  return true;
}

// Express handler after express.static: a file missing on this (fresh) disk
// is streamed from the bucket instead of a 404. Public uploads only.
export async function serveUploadFromRemote(req, res, next) {
  if (!r2 || (req.method !== "GET" && req.method !== "HEAD")) return next();
  const key = uploadKey(`uploads${req.path}`);
  if (!key || isPrivateUploadPath(req.path)) return next();
  try {
    if (!(await sendFromRemote(req, res, key, "public, max-age=86400"))) next();
  } catch (error) {
    console.error(`R2 read failed for ${key}:`, error.message);
    next();
  }
}

// Send a private upload ("uploads/issues/<file>") that the caller has
// already checked access to: from this disk, else from the bucket. Never
// cached by browsers or proxies.
export async function sendPrivateUpload(req, res, key, contentType) {
  res.set("Cache-Control", "private, no-store");
  const safeKey = uploadKey(key);
  if (!safeKey) return res.status(404).json({ success: false, message: "File not found" });
  const localPath = path.join(process.cwd(), safeKey);
  const onDisk = await fs.promises.access(localPath).then(() => true, () => false);
  if (onDisk) {
    if (contentType) res.type(contentType);
    return res.sendFile(localPath, { cacheControl: false, lastModified: false });
  }
  try {
    if (await sendFromRemote(req, res, safeKey, "private, no-store", contentType)) return;
  } catch (error) {
    console.error(`R2 read failed for ${safeKey}:`, error.message);
  }
  res.status(404).json({ success: false, message: "File not found" });
}
