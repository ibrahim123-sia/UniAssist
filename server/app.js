import express from "express";
import cors from "cors";
import helmet from "helmet";
import { UPLOAD_ROOT } from "./middlewares/upload.js";
import userRouter from "./routes/userRoutes.js";
import chatRouter from "./routes/chatRoutes.js";
import messageRouter from "./routes/messageRoutes.js";
import guestChatRoutes from "./routes/guestChatRoutes.js";
import issueRouter from "./routes/issueRoutes.js";
import departmentRouter from "./routes/departmentRoutes.js";
import notificationRouter from "./routes/notificationRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import listingRouter from "./routes/listingRoutes.js";
import questionRouter from "./routes/questionRoutes.js";
import careerRouter from "./routes/careerRoutes.js";
import applicationRouter from "./routes/applicationRoutes.js";
import assistantRouter from "./routes/assistantRoutes.js";
import { serveUploadFromRemote, isPrivateUploadPath } from "./services/fileStore.js";
import { protect } from "./middlewares/auth.js";
import { serveIssueAttachment } from "./controllers/issueController.js";

// The Express app (middleware + routes) without any side effects: no
// listening, no database connection, no schedulers. server.js does those;
// the tests mount this app on an in-memory database. Environment-dependent
// settings (CORS, TRUST_PROXY) are read when the app is created.
export function createApp() {
  const app = express();

  // Behind a reverse proxy (TRUST_PROXY=1) req.ip must come from
  // X-Forwarded-For, or every visitor shares the proxy's IP in rate limits.
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

  // Browsers may call the API only from the web app's own address(es):
  // CLIENT_URL and CORS_ALLOW_ORIGINS (both comma-separated). Outside production
  // any port on localhost / 127.0.0.1 / a private LAN IP is allowed too (Vite
  // moving to 5174 when 5173 is taken, Expo web, a phone on the Wi-Fi).
  // Requests without an Origin (the mobile app, curl, server-to-server) are
  // not affected: CORS only restricts browsers.
  const allowedOrigins = new Set(
    `${process.env.CLIENT_URL || ""},${process.env.CORS_ALLOW_ORIGINS || ""}`
      .split(",")
      .map((o) => o.trim().replace(/\/+$/, ""))
      .filter(Boolean)
  );
  const DEV_ORIGIN =
    /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;
  const isDev = process.env.NODE_ENV !== "production";
  app.use(
    cors({
      origin: (origin, callback) =>
        callback(null, !origin || allowedOrigins.has(origin) || (isDev && DEV_ORIGIN.test(origin))),
    })
  );

  // Security headers: nosniff, no framing (clickjacking), HSTS, no referrer,
  // no "X-Powered-By: Express". Resources may be loaded cross-origin, since
  // the web app (another origin) shows avatars and event posters from
  // /uploads. No CSP: this server returns JSON and files, not HTML pages.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
      referrerPolicy: { policy: "no-referrer" },
    })
  );

  // API replies are per-user, so no HTTP cache may keep them: a stored ETag
  // makes React Native's OkHttp add If-None-Match, the server answers 304 with
  // an empty body, and axios hands that to the app as an error - every screen
  // that was loaded once (chats, listings, issues) then looked empty until a
  // reinstall. Disabling the validator and marking /api no-store keeps every
  // call a real 200.
  app.set("etag", false);
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    next();
  });

  // Small default body limit. The voice routes (base64 audio) skip it here and
  // apply their own larger parser in messageRoutes.js.
  const AUDIO_ROUTES = new Set(["/api/message/voice", "/api/message/transcribe"]);
  const defaultJson = express.json({ limit: "100kb" });
  app.use((req, res, next) => (AUDIO_ROUTES.has(req.path) ? next() : defaultJson(req, res, next)));
  app.use(express.urlencoded({ limit: "100kb", extended: true }));

  // Uploaded files: random UUID names with an extension derived from an
  // allow-listed MIME type (PDF / images only), served with nosniff. A file
  // that isn't on this disk (fresh container) is read from R2 when configured.
  // Complaint attachments (uploads/issues/) need a signed-in user allowed to
  // see the issue; avatars and event posters stay public.
  app.get(`/${UPLOAD_ROOT}/issues/:file`, protect, serveIssueAttachment);
  app.use(
    `/${UPLOAD_ROOT}`,
    (req, res, next) =>
      isPrivateUploadPath(req.path) ? res.status(404).json({ success: false, message: "Not found" }) : next(),
    express.static(UPLOAD_ROOT),
    serveUploadFromRemote
  );

  // Routes
  app.get("/", (req, res) => res.send("UniAssist Server is Live"));
  app.use("/api/user", userRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/message", messageRouter);
  app.use("/api/guest", guestChatRoutes);
  app.use("/api/issue", issueRouter);
  app.use("/api/department", departmentRouter);
  app.use("/api/notification", notificationRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/listings", listingRouter);
  app.use("/api/question", questionRouter);
  app.use("/api/career", careerRouter);
  app.use("/api/applications", applicationRouter);
  app.use("/api/assistant", assistantRouter);

  app.use((req, res) => {
    res.status(404).json({ success: false, message: "Not found" });
  });

  // Last-resort handler: malformed JSON, oversized bodies and anything a
  // controller didn't catch get a JSON error instead of an HTML stack trace.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error("Unhandled error:", err);
    const message =
      err.type === "entity.too.large" ? "Request body too large"
      : status === 400 ? "Bad request"
      : status < 500 ? err.message
      : "Server error";
    res.status(status).json({ success: false, message });
  });

  return app;
}

export default createApp;
