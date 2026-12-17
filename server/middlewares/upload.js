import multer from "multer";
import fs from "fs";
import { randomUUID } from "node:crypto";
import { putUpload, deleteUpload } from "../services/fileStore.js";

// Paths are fixed (not env-configurable): the stored URLs and the static
// route in server.js both assume uploads/issues, uploads/avatars and
// uploads/listings.
export const UPLOAD_ROOT = "uploads";
const ISSUE_UPLOAD_DIR = `${UPLOAD_ROOT}/issues`;
const AVATAR_UPLOAD_DIR = `${UPLOAD_ROOT}/avatars`;
export const LISTING_UPLOAD_DIR = `${UPLOAD_ROOT}/listings`;

for (const dir of [ISSUE_UPLOAD_DIR, AVATAR_UPLOAD_DIR, LISTING_UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// Exact allow-list. The stored extension comes from this map, never from the
// client's filename, so nothing like .html/.svg can end up being served from
// the API origin (stored XSS).
const IMAGE_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};
const ISSUE_TYPES = { ...IMAGE_TYPES, "application/pdf": ".pdf" };
const POSTER_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

// The browser-declared type is only a claim: the first bytes must agree, so
// e.g. an HTML page can't be stored as "image/png".
const startsWith = (buf, sig, at = 0) => buf.length >= at + sig.length && sig.every((b, i) => buf[at + i] === b);
const ascii = (text) => [...text].map((c) => c.charCodeAt(0));
const SIGNATURES = {
  "image/jpeg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  "image/png": (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/gif": (b) => startsWith(b, ascii("GIF87a")) || startsWith(b, ascii("GIF89a")),
  "image/webp": (b) => startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8),
  "application/pdf": (b) => startsWith(b, ascii("%PDF-")),
  // .docx is a zip archive.
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]),
  "text/plain": (b) => !b.includes(0),
};
export const contentMatchesType = (buf, mimetype) => !!SIGNATURES[mimetype]?.(buf);
const TYPE_MISMATCH = "The file's content doesn't match its type.";

const readHead = (file, bytes = 16) => {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(bytes);
    return buf.subarray(0, fs.readSync(fd, buf, 0, bytes, 0));
  } finally {
    fs.closeSync(fd);
  }
};

const MAX_ISSUE_FILE_MB = 5;
const MAX_AVATAR_FILE_MB = 2;
const MAX_POSTER_FILE_MB = 3;

// Disk storage that also copies each file to R2 when it is configured (see
// services/fileStore.js) — a container's disk doesn't survive a restart.
const storageFor = (dir, types) => {
  const disk = multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => cb(null, `${randomUUID()}${types[file.mimetype]}`),
  });
  return {
    _handleFile(req, file, cb) {
      disk._handleFile(req, file, (err, info) => {
        if (err) return cb(err);
        let ok = false;
        try {
          ok = contentMatchesType(readHead(info.path), file.mimetype);
        } catch {
          // unreadable → rejected below
        }
        if (!ok) {
          fs.unlink(info.path, () => {});
          return cb(new Error(TYPE_MISMATCH));
        }
        putUpload(info.path, file.mimetype).then(
          () => cb(null, info),
          (error) => {
            fs.unlink(info.path, () => {});
            cb(error);
          }
        );
      });
    },
    _removeFile(req, file, cb) {
      deleteUpload(file.path);
      cb(null);
    },
  };
};

const filterFor = (types, message) => (req, file, cb) => {
  if (types[file.mimetype]) cb(null, true);
  else cb(new Error(message), false);
};

export const issueUpload = multer({
  storage: storageFor(ISSUE_UPLOAD_DIR, ISSUE_TYPES),
  fileFilter: filterFor(ISSUE_TYPES, "Only PDF, JPG, PNG, GIF or WebP files are allowed."),
  limits: {
    fileSize: MAX_ISSUE_FILE_MB * 1024 * 1024,
    files: 3,
  },
});

export const avatarUpload = multer({
  storage: storageFor(AVATAR_UPLOAD_DIR, IMAGE_TYPES),
  fileFilter: filterFor(IMAGE_TYPES, "Profile picture must be a JPG, PNG, GIF or WebP image."),
  limits: {
    fileSize: MAX_AVATAR_FILE_MB * 1024 * 1024,
    files: 1,
  },
});

// Admin event posters (one image per request).
export const listingPosterUpload = multer({
  storage: storageFor(LISTING_UPLOAD_DIR, POSTER_TYPES),
  fileFilter: filterFor(POSTER_TYPES, "Poster must be a JPG, PNG or WebP image."),
  limits: {
    fileSize: MAX_POSTER_FILE_MB * 1024 * 1024,
    files: 1,
  },
});

export const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const isPoster = req.baseUrl.endsWith("/admin");
    if (err.code === "LIMIT_FILE_SIZE") {
      const maxMb = req.baseUrl.endsWith("/user")
        ? MAX_AVATAR_FILE_MB
        : isPoster
          ? MAX_POSTER_FILE_MB
          : MAX_ISSUE_FILE_MB;
      return res.status(400).json({ success: false, message: `File too large (max ${maxMb}MB per file)` });
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return res.status(400).json({ success: false, message: `Too many files (max ${isPoster ? 1 : 3})` });
    }
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
  next();
};

// A CV (student) or a job/scholarship document (admin): read into memory,
// turned into text by the AI service, and never written to disk.
export const DOCUMENT_TYPES = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "text/plain": ".txt",
};
const MAX_DOCUMENT_FILE_MB = 5;

export const documentUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: filterFor(DOCUMENT_TYPES, "Upload a PDF, Word (.docx) or text file."),
  limits: { fileSize: MAX_DOCUMENT_FILE_MB * 1024 * 1024, files: 1 },
});

export const handleDocumentUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ success: false, message: `File too large (max ${MAX_DOCUMENT_FILE_MB}MB)` });
  }
  if (err) return res.status(400).json({ success: false, message: err.message });
  if (req.file && !contentMatchesType(req.file.buffer.subarray(0, 4096), req.file.mimetype)) {
    return res.status(400).json({ success: false, message: TYPE_MISMATCH });
  }
  next();
};
