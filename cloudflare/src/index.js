import { Container, getContainer } from "@cloudflare/containers";

// UniAssist backend on Cloudflare: one Worker in front of two containers.
//
//   /uploads/issues/*  → ApiServer (private complaint attachments: it checks
//                        the signed-in user before sending the file)
//   /uploads/*         → R2 bucket (public files: avatars, event posters)
//   /ai/*              → AiService container (python/, FastAPI) with /ai
//                        stripped — only for the API server: requests must
//                        carry the INTERNAL_SECRET header
//   everything         → ApiServer container (server/, Express)
//
// The containers sleep when idle; the Cron Trigger below runs the API
// server's background jobs (SLA escalation) on schedule.

// Worker vars/secrets → container env. Unset or empty values are left out so
// the apps fall back to their own defaults.
const pick = (env, names) =>
  Object.fromEntries(
    names.filter((n) => env[n] !== undefined && env[n] !== "").map((n) => [n, String(env[n])])
  );

// JWT_SECRET is deliberately not shared: only the API server signs and checks
// sign-in tokens; the AI service trusts the API server's INTERNAL_SECRET.
const SHARED = [
  "INTERNAL_SECRET",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
];

const trimSlash = (url) => String(url || "").replace(/\/+$/, "");

export class ApiServer extends Container {
  defaultPort = 3000;
  // Short, because the daily cron wakes it and memory is billed for every
  // minute it is awake. 2 min per daily run keeps the cron inside the
  // Workers Paid memory allowance (25 GiB-hours/month account-wide).
  sleepAfter = "2m";

  constructor(ctx, env) {
    super(ctx, env);
    // Read when the container starts: changed secrets apply on its next start.
    this.envVars = {
      ...pick(env, [
        ...SHARED,
        "JWT_SECRET",
        "MONGODB_URI",
        "CLIENT_URL",
        "CORS_ALLOW_ORIGINS",
        "APP_URL",
        "EMAIL_USER",
        "EMAIL_PASS",
        "SETTINGS_SECRET",
        "ISSUE_SLA_HOURS",
        "GUEST_DAILY_LIMIT",
        "TURNSTILE_SECRET_KEY",
      ]),
      NODE_ENV: "production",
      PORT: "3000",
      // The Worker sets X-Forwarded-For to the visitor's IP (see below).
      TRUST_PROXY: "1",
      // The timers stop while the container sleeps; the Cron Trigger runs them.
      DISABLE_SCHEDULERS: "true",
      PYTHON_BACKEND_URL: `${trimSlash(env.PUBLIC_URL)}/ai`,
    };
  }
}

export class AiService extends Container {
  defaultPort = 8000;
  // 4 GiB awake is the main cost: the plan includes 25 GiB-hours/month, i.e.
  // only ~6.25 h of AI uptime. 2 min after the last request keeps a light
  // demo inside that allowance; raise it for a smoother (and billable) UX.
  sleepAfter = "2m";
  // Host "localhost", path "/health" (a bare "health" would be the host).
  pingEndpoint = "localhost/health";

  // Before it listens, the service imports torch, sentence-transformers and
  // ChromaDB and restores the knowledge base from R2. On half a vCPU that can
  // outlast the library's 20 s start-up wait, which would fail the first
  // request after a wake-up, so allow up to 2 minutes.
  async fetch(request) {
    // The same check containerFetch() makes before its own (20 s) start.
    if (!this.ctx.container.running || (await this.getState()).status !== "healthy") {
      await this.startAndWaitForPorts({
        cancellationOptions: { portReadyTimeoutMS: 120_000, abort: request.signal },
      });
    }
    return super.fetch(request);
  }

  // A website import runs in the background with no requests coming in, so
  // sleepAfter alone would stop the container half-way through. While
  // /health reports busy, skip the stop; the library checks again after
  // another sleepAfter.
  async onActivityExpired() {
    if (this.ctx.container.running) {
      try {
        // Bounded: a hung service must not keep the container up forever.
        const res = await this.containerFetch(
          new Request("http://localhost/health", { signal: AbortSignal.timeout(10_000) })
        );
        if (res.ok && (await res.json()).busy) return;
      } catch {
        // Unreachable or not JSON: treat as idle.
      }
    }
    await super.onActivityExpired();
  }

  constructor(ctx, env) {
    super(ctx, env);
    this.envVars = {
      ...pick(env, [
        ...SHARED,
        "GROQ_API_KEY",
        "GROQ_API_KEY_2",
        "GROQ_API_KEY_3",
        "GROQ_MODEL",
        "GEMINI_API_KEY",
        "GEMINI_MODEL",
        "CLOUD_LLM_ORDER",
        "WHISPER_MODEL",
        // Workers AI (python/cloudflare_ai.py): CLOUDFLARE_AI_TOKEN is a secret.
        "CLOUDFLARE_AI_TOKEN",
        "CLOUDFLARE_AI_MODEL",
        "CLOUDFLARE_DAILY_NEURON_BUDGET",
        "CLOUDFLARE_MAX_TOKENS",
      ]),
      // Same Cloudflare account as R2 unless set separately.
      ...pick({ CLOUDFLARE_ACCOUNT_ID: env.CLOUDFLARE_ACCOUNT_ID || env.R2_ACCOUNT_ID }, ["CLOUDFLARE_ACCOUNT_ID"]),
      USE_LOCAL_LLM: "false",
      NODE_INTERNAL_URL: trimSlash(env.PUBLIC_URL),
    };
  }
}

// The visitor's IP for the server's rate limits. Overwritten, not appended,
// so a client can't spoof it.
function withClientIp(request, pathname = "") {
  const headers = new Headers(request.headers);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) headers.set("X-Forwarded-For", ip);
  else headers.delete("X-Forwarded-For");
  // API replies are per-user, so a conditional request must never be answered
  // with 304: React Native's OkHttp caches a response, sends If-None-Match on
  // the next call, and axios reports the empty 304 as a failure (screens that
  // had loaded once then appeared empty). Always ask the server for the body.
  if (pathname.startsWith("/api/")) {
    headers.delete("if-none-match");
    headers.delete("if-modified-since");
  }
  return headers;
}

// Pair of the above on the way out: a cached per-user reply would be served to
// the next caller, and a stored ETag would restart the 304 loop.
function withNoStore(response, pathname) {
  if (!pathname.startsWith("/api/")) return response;
  const out = new Response(response.body, response);
  out.headers.set("Cache-Control", "no-store");
  out.headers.delete("ETag");
  out.headers.delete("Last-Modified");
  return out;
}

// Complaint attachments are private: never served from R2 here, the API
// server checks who is asking (and sends them with no-store).
const isPrivateUpload = (key) => /^uploads\/+issues(\/|$)/i.test(key);

async function serveUpload(request, env, url) {
  // No R2 binding yet (storage not enabled on the account): let the API
  // server answer, as it does for private attachments.
  if (!env.UPLOADS) return null;
  let key;
  try {
    key = decodeURIComponent(url.pathname.slice(1)); // "uploads/listings/<file>"
  } catch {
    return null;
  }
  if (key.includes("..") || isPrivateUpload(key)) return null;
  const object = request.method === "HEAD" ? await env.UPLOADS.head(key) : await env.UPLOADS.get(key);
  if (!object) return null;
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=86400");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(request.method === "HEAD" ? null : object.body, { headers });
}

// Constant-time comparison of the x-internal-secret header.
const encoder = new TextEncoder();
function hasInternalSecret(request, env) {
  const sent = request.headers.get("x-internal-secret");
  if (!sent || !env.INTERNAL_SECRET) return false;
  const a = encoder.encode(sent);
  const b = encoder.encode(env.INTERNAL_SECRET);
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/uploads/")) {
      const file = await serveUpload(request, env, url);
      if (file) return file;
      // Private, or not in R2: let the API server answer (access check, 404,
      // or a file on its disk).
    }

    if (url.pathname === "/ai" || url.pathname.startsWith("/ai/")) {
      // Not a public route: browsers reach the AI service only through the
      // API server (e.g. /api/admin/kb/*).
      if (!hasInternalSecret(request, env)) {
        return Response.json({ success: false, message: "Not found" }, { status: 404 });
      }
      url.pathname = url.pathname.slice(3) || "/";
      const forwarded = new Request(url, new Request(request, { headers: withClientIp(request, url.pathname) }));
      return getContainer(env.AI_SERVICE).fetch(forwarded);
    }

    const response = await getContainer(env.API_SERVER).fetch(
      new Request(request, { headers: withClientIp(request, url.pathname) })
    );
    return withNoStore(response, url.pathname);
  },

  // Cron Trigger: background jobs that used to run on in-process timers.
  async scheduled(event, env, ctx) {
    const run = getContainer(env.API_SERVER)
      .fetch(
        new Request("http://api-server/api/admin/internal/run-jobs", {
          method: "POST",
          headers: { "x-internal-secret": env.INTERNAL_SECRET },
        })
      )
      .then(async (res) => console.log(`run-jobs: ${res.status} ${await res.text()}`));
    ctx.waitUntil(run);
  },
};
