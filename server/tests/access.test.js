// Role-based access per router, the INTERNAL_SECRET-protected internal
// endpoints, and the CORS allow-list (dev vs production).
import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { startApp } from "./helpers/harness.js";
import { api, login, createDepartment, createUser, createIssue } from "./helpers/factories.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import Issue from "../models/Issue.js";

const { app, createApp } = await startApp();
const http = api(app);

let student, staff, admin, dept;
before(async () => {
  dept = await createDepartment();
  student = await login("student");
  staff = await login("staff", { department: dept._id });
  admin = await login("admin");
});

describe("RBAC", () => {
  // [method, url, body?] → expected status per role (no token is always 401).
  const MATRIX = [
    ["get", "/api/admin/users", null, { student: 403, staff: 403, admin: 200 }],
    ["get", "/api/admin/logs/audit", null, { student: 403, staff: 403, admin: 200 }],
    ["get", "/api/admin/questions", null, { student: 403, staff: 403, admin: 200 }],
    ["get", "/api/admin/settings/email", null, { student: 403, staff: 403, admin: 200 }],
    ["get", "/api/admin/listings", null, { student: 403, staff: 403, admin: 200 }],
    ["get", "/api/department", null, { student: 200, staff: 200, admin: 200 }],
    ["get", "/api/issue/department", null, { student: 403, staff: 200, admin: 403 }],
    ["get", "/api/issue/department/stats", null, { student: 403, staff: 200, admin: 403 }],
    ["get", "/api/issue/department/staff", null, { student: 403, staff: 200, admin: 403 }],
    ["get", "/api/issue/department-suggestion?text=fee", null, { student: 200, staff: 403, admin: 403 }],
    ["get", "/api/issue/my", null, { student: 200, staff: 200, admin: 200 }],
    ["post", "/api/question/feedback", { rating: "meh" }, { student: 400, staff: 403, admin: 403 }],
    ["get", "/api/notification", null, { student: 200, staff: 200, admin: 200 }],
    ["get", "/api/chat/all", null, { student: 200, staff: 200, admin: 200 }],
    ["get", "/api/listings", null, { student: 200, staff: 200, admin: 200 }],
    ["get", "/api/applications", null, { student: 200, staff: 403, admin: 403 }],
  ];

  for (const [method, url, body, expected] of MATRIX) {
    test(`${method.toUpperCase()} ${url}`, async () => {
      const anon = await http[method](url).send(body ?? undefined);
      assert.equal(anon.status, 401, "no token");
      for (const role of ["student", "staff", "admin"]) {
        const { token } = { student, staff, admin }[role];
        const res = await http[method](url, { token }).send(body ?? undefined);
        assert.equal(res.status, expected[role], `${role}: ${JSON.stringify(res.body).slice(0, 200)}`);
      }
    });
  }

  test("only admins create / edit / delete departments", async () => {
    for (const { token } of [student, staff]) {
      assert.equal((await http.post("/api/department", { token }).send({ code: "NEW", name: "New" })).status, 403);
      assert.equal((await http.patch(`/api/department/${dept._id}`, { token }).send({ name: "x" })).status, 403);
      assert.equal((await http.delete(`/api/department/${dept._id}`, { token })).status, 403);
    }
    const res = await http.post("/api/department", { token: admin.token }).send({ code: "itd", name: "IT Desk", slaHours: 24 });
    assert.equal(res.status, 201);
    assert.equal(res.body.department.code, "ITD");
    assert.equal((await http.post("/api/department", { token: admin.token }).send({ code: "ITD", name: "Again" })).status, 409);
  });

  test("staff without a department get 400, not someone else's issues", async () => {
    const loose = await login("staff");
    assert.equal((await http.get("/api/issue/department", { token: loose.token })).status, 400);
  });

  test("admins can block users; the block takes effect immediately", async () => {
    const victim = await login("student");
    const res = await http.patch(`/api/admin/users/${victim.user._id}/block`, { token: admin.token }).send({ isBlocked: true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const after = await http.get("/api/user/get", { token: victim.token });
    assert.equal(after.status, 403);
  });

  test("unknown API routes → JSON 404", async () => {
    const res = await http.get("/api/does-not-exist");
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
  });
});

describe("internal endpoints (INTERNAL_SECRET)", () => {
  const secret = () => process.env.INTERNAL_SECRET;

  test("flag-user: missing / wrong secret → 403", async () => {
    const body = { userId: String(student.user._id), message: "bad words" };
    assert.equal((await http.post("/api/admin/internal/flag-user").send(body)).status, 403);
    const wrong = await http.post("/api/admin/internal/flag-user").set("X-Internal-Secret", "nope").send(body);
    assert.equal(wrong.status, 403);
    // A user's JWT is not a substitute for the secret.
    const jwtOnly = await http.post("/api/admin/internal/flag-user", { token: admin.token }).send(body);
    assert.equal(jwtOnly.status, 403);
    assert.equal((await User.findById(student.user._id)).flags.length, 0);
  });

  test("flag-user with the secret records the flag and notifies admins", async () => {
    const target = await createUser();
    const res = await http
      .post("/api/admin/internal/flag-user")
      .set("X-Internal-Secret", secret())
      .send({ userId: String(target._id), message: "x".repeat(800), matches: ["badword"], chatId: "not-an-id" });
    assert.equal(res.status, 200);
    assert.equal(res.body.flagCount, 1);
    const saved = await User.findById(target._id);
    assert.equal(saved.flags[0].message.length, 500);
    assert.deepEqual(saved.flags[0].matches, ["badword"]);
    assert.equal(saved.flags[0].chatId, null);
    assert.equal(await Notification.countDocuments({ userId: admin.user._id, type: "user_flagged" }), 1);
  });

  test("flag-user rejects guest / malformed ids", async () => {
    const res = await http
      .post("/api/admin/internal/flag-user")
      .set("X-Internal-Secret", secret())
      .send({ userId: "guest:1234", message: "bad" });
    assert.equal(res.status, 400);
  });

  test("the old verify-admin bridge is gone (Python no longer checks tokens)", async () => {
    const res = await http.get("/api/admin/internal/verify-admin", { token: admin.token }).set("X-Internal-Secret", secret());
    assert.notEqual(res.status, 200);
  });

  test("run-jobs: 403 without the secret; with it runs the SLA check", async () => {
    assert.equal((await http.post("/api/admin/internal/run-jobs")).status, 403);
    const owner = await createUser();
    const issue = await createIssue(owner, dept);
    await Issue.collection.updateOne({ _id: issue._id }, { $set: { createdAt: new Date(Date.now() - 72 * 3600 * 1000) } });
    const res = await http.post("/api/admin/internal/run-jobs").set("X-Internal-Secret", secret());
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.escalated, 1);
    assert.equal(res.body.synced, false); // DISABLE_LISTING_SYNC=true
    assert.equal((await Issue.findById(issue._id)).escalated, true);
  });
});

describe("CORS", () => {
  // Builds an app with the given environment (CORS is read at creation).
  function appWith(env) {
    const saved = {};
    for (const [k, v] of Object.entries(env)) {
      saved[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      return api(createApp());
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  }
  const acao = (res) => res.headers["access-control-allow-origin"];

  test("development: CLIENT_URL, localhost on any port and LAN IPs are allowed", async () => {
    const dev = appWith({ NODE_ENV: "development", CLIENT_URL: "https://app.example.com/", CORS_ALLOW_ORIGINS: undefined });
    for (const origin of ["https://app.example.com", "http://localhost:5174", "http://127.0.0.1:3001", "http://192.168.1.20:8081", "http://10.0.0.5"]) {
      const res = await dev.get("/").set("Origin", origin);
      assert.equal(acao(res), origin, origin);
    }
    for (const origin of ["https://evil.example", "http://localhost.evil.com", "http://172.16.0.1:3000", "null"]) {
      const res = await dev.get("/").set("Origin", origin);
      assert.equal(acao(res), undefined, origin);
    }
  });

  test("production: only CLIENT_URL / CORS_ALLOW_ORIGINS", async () => {
    const prod = appWith({
      NODE_ENV: "production",
      CLIENT_URL: "https://app.example.com",
      CORS_ALLOW_ORIGINS: " https://admin.example.com/ ,https://www.example.com",
    });
    for (const origin of ["https://app.example.com", "https://admin.example.com", "https://www.example.com"]) {
      assert.equal(acao(await prod.get("/").set("Origin", origin)), origin, origin);
    }
    for (const origin of ["http://localhost:5173", "http://192.168.1.20:8081", "https://app.example.com.evil.io", "http://app.example.com"]) {
      assert.equal(acao(await prod.get("/").set("Origin", origin)), undefined, origin);
    }
    // No Origin (mobile app, curl, server-to-server) is not restricted.
    const noOrigin = await prod.get("/");
    assert.equal(noOrigin.status, 200);
  });

  test("preflight from an allowed origin succeeds; a denied one gets no CORS headers", async () => {
    const prod = appWith({ NODE_ENV: "production", CLIENT_URL: "https://app.example.com", CORS_ALLOW_ORIGINS: undefined });
    const ok = await prod
      .options("/api/user/login")
      .set("Origin", "https://app.example.com")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type,authorization");
    assert.equal(ok.status, 204);
    assert.equal(acao(ok), "https://app.example.com");
    const denied = await prod.options("/api/user/login").set("Origin", "https://evil.example").set("Access-Control-Request-Method", "POST");
    assert.equal(acao(denied), undefined);
  });

  test("every response carries X-Content-Type-Options: nosniff", async () => {
    const res = await http.get("/");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
  });

  test("security headers: no framing, HSTS, no referrer, no X-Powered-By; uploads usable cross-origin", async () => {
    const res = await http.get("/api/listings");
    assert.equal(res.headers["x-frame-options"], "SAMEORIGIN");
    assert.match(res.headers["strict-transport-security"], /max-age=\d+/);
    assert.equal(res.headers["referrer-policy"], "no-referrer");
    assert.equal(res.headers["cross-origin-resource-policy"], "cross-origin");
    assert.equal(res.headers["x-powered-by"], undefined);
  });
});
