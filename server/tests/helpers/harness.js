// Test harness: an isolated app per test file (node --test runs every file in
// its own process).
//   - in-memory MongoDB (mongodb-memory-server), never the real database,
//   - test-only environment (server/.env is never loaded: app.js doesn't
//     import dotenv),
//   - outgoing email captured by a fake nodemailer transport,
//   - global fetch replaced by a mock (Python AI service, Turnstile, R2...),
//   - a throwaway working directory, so uploads/ never touches the repo.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { fetchMock } from "./fetchMock.js";
import { mailbox, fakeTransport } from "./mailbox.js";

export const TEST_ENV = {
  NODE_ENV: "test",
  DISABLE_SCHEDULERS: "true",
  DISABLE_LISTING_SYNC: "true",
  JWT_SECRET: "test-jwt-secret-0123456789abcdef",
  INTERNAL_SECRET: "test-internal-secret-0123456789",
  SETTINGS_SECRET: "test-settings-secret",
  // Fallback email account → "configured"; every send goes to the fake transport.
  EMAIL_USER: "uniassist.test@example.com",
  EMAIL_PASS: "not-a-real-password",
  PYTHON_BACKEND_URL: "http://python.test",
  CLIENT_URL: "http://app.test",
  // req.ip comes from X-Forwarded-For, so every test request can use its own
  // IP and the in-memory rate limiters never carry over between tests.
  TRUST_PROXY: "1",
  TURNSTILE_SECRET_KEY: "",
  GUEST_DAILY_LIMIT: "300",
  ISSUE_SLA_HOURS: "48",
  APP_URL: "http://app.test",
};

// Keys that must never leak in from the developer's shell.
const SCRUB = [
  "MONGODB_URI", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_ENDPOINT",
  "CORS_ALLOW_ORIGINS", "CAREERJET_API_KEY", "JOOBLE_API_KEY", "PORT",
];

/**
 * Start everything for one test file. `env` overrides TEST_ENV (e.g. a small
 * GUEST_DAILY_LIMIT). Returns { app, createApp, mongoose, fetchMock, mailbox }.
 */
export async function startApp({ env = {} } = {}) {
  for (const key of SCRUB) delete process.env[key];
  Object.assign(process.env, TEST_ENV, env);

  // Start mongod while still in server/: mongodb-memory-server looks for its
  // downloaded binary relative to the working directory.
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  const mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  process.env.MONGODB_URI = mongod.getUri("uniassist_test");

  const originalCwd = process.cwd();
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "uniassist-test-"));
  process.chdir(workDir);

  fetchMock.install();
  const nodemailer = (await import("nodemailer")).default;
  nodemailer.createTransport = () => fakeTransport;

  const mongoose = (await import("mongoose")).default;
  await mongoose.connect(process.env.MONGODB_URI);
  const { createApp } = await import("../../app.js");
  // Build the indexes now (unique email etc.) instead of racing the tests.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const app = createApp();

  after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
    fetchMock.uninstall();
    process.chdir(originalCwd);
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  return { app, createApp, mongoose, fetchMock, mailbox, workDir };
}

// Drop every document (keeps indexes).
export async function clearDatabase() {
  const mongoose = (await import("mongoose")).default;
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

// Poll until `fn` returns a truthy value (fire-and-forget notifications).
export async function waitFor(fn, { timeout = 3000, interval = 20 } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - started > timeout) throw new Error("waitFor: condition not met in time");
    await new Promise((r) => setTimeout(r, interval));
  }
}
