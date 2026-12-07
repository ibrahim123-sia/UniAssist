import { internalHeaders } from "../services/pythonClient.js";

// Admin knowledge-base manager (Data page): /api/admin/kb/* is passed through
// to the AI service, so the browser never talks to Python directly and Python
// doesn't need the JWT secret. Mounted behind protect + requireRole("admin")
// + auditAdminWrites (adminRoutes.js).
//
// Python is called with the internal secret and the admin's id only; the
// admin's sign-in token never leaves this server.
//
// Status codes and JSON bodies (FastAPI's `{detail}` errors included) pass
// through unchanged.

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || "http://localhost:8000";

const KB_TIMEOUT_MS = 60 * 1000;            // chunk edits embed one text
const KB_UPLOAD_TIMEOUT_MS = 10 * 60 * 1000; // a large document: split + embed every chunk
// Python refuses documents over 20 MB; allow that plus the multipart framing.
const MAX_KB_UPLOAD_BYTES = 21 * 1024 * 1024;

class UploadTooLarge extends Error {}

// The request body, streamed to Python, failing once it passes the cap
// (whether or not the client sent a Content-Length).
async function* cappedBody(req, maxBytes) {
  let received = 0;
  for await (const chunk of req) {
    received += chunk.length;
    if (received > maxBytes) throw new UploadTooLarge();
    yield chunk;
  }
}

const tooLarge = (res) =>
  res.status(413).json({ success: false, message: "File too large (max 20 MB)" });

// → Express handler forwarding to `pythonPath` (a string, or a function of
// req for paths with an id). `multipart`: stream the raw request body (the
// /documents upload) instead of re-sending the parsed JSON body.
export const kbProxy = (pythonPath, { multipart = false } = {}) => async (req, res) => {
  const path = typeof pythonPath === "function" ? pythonPath(req) : pythonPath;
  const queryAt = req.originalUrl.indexOf("?");
  const url = `${PYTHON_BACKEND_URL}${path}${queryAt >= 0 ? req.originalUrl.slice(queryAt) : ""}`;

  const headers = { ...internalHeaders(), "X-Admin-Id": String(req.user._id) };

  const init = { method: req.method, headers };
  if (multipart) {
    const type = String(req.headers["content-type"] || "");
    if (!type.toLowerCase().startsWith("multipart/form-data")) {
      return res.status(400).json({ success: false, message: "Expected a multipart/form-data upload" });
    }
    if (Number(req.headers["content-length"]) > MAX_KB_UPLOAD_BYTES) return tooLarge(res);
    headers["Content-Type"] = type;
    init.body = cappedBody(req, MAX_KB_UPLOAD_BYTES);
    init.duplex = "half";
  } else if (req.method === "POST" || req.method === "PATCH") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(req.body ?? {});
  }
  init.signal = AbortSignal.timeout(multipart ? KB_UPLOAD_TIMEOUT_MS : KB_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error instanceof UploadTooLarge || error.cause instanceof UploadTooLarge) return tooLarge(res);
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return res.status(504).json({ success: false, message: "The AI service took too long to respond. Please try again." });
    }
    console.error(`KB proxy ${req.method} ${path} failed:`, error.message);
    return res.status(502).json({ success: false, message: "Could not reach the AI service. Please try again later." });
  }

  // The admin's session was already checked here, so a 401/403 from Python
  // means the two services disagree on a secret. Passing it on would make
  // the web app log the admin out.
  if (response.status === 401 || response.status === 403) {
    console.error(`KB proxy ${req.method} ${path}: AI service answered ${response.status}`);
    return res.status(502).json({
      success: false,
      message: "The AI service rejected the request — check that INTERNAL_SECRET matches in server/.env and python/.env",
    });
  }

  const contentType = response.headers.get("content-type") || "";
  try {
    if (contentType.includes("application/json")) {
      const data = await response.json();
      // res.json, so auditAdminWrites records successful writes.
      return res.status(response.status).json(data);
    }
    // Anything else goes out as plain text, never as HTML from the API origin.
    const text = await response.text();
    return res.status(response.status).type("text/plain").send(text);
  } catch (error) {
    console.error(`KB proxy ${req.method} ${path}: bad response:`, error.message);
    return res.status(502).json({ success: false, message: "The AI service returned an invalid response" });
  }
};
