// Registration (MAJU email rule + OTP), login, lockout, JWT protection and
// the password reset / change flows. Email is captured by the fake transport.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startApp, waitFor } from "./helpers/harness.js";
import { api, createUser, tokenFor, studentEmail, PASSWORD } from "./helpers/factories.js";
import User from "../models/User.js";
import LoginEvent from "../models/LoginEvent.js";

const { app, mailbox } = await startApp();
const http = api(app);

beforeEach(() => mailbox.clear());

describe("registration", () => {
  test("rejects emails that are not MAJU student addresses", async () => {
    const bad = [
      "someone@gmail.com",
      "fa24bscs0123@maju.edu", // wrong domain
      "fa24bsxx0123@maju.edu.pk", // unknown programme
      "su24bscs0123@maju.edu.pk", // unknown session
      "fa24bscs123@maju.edu.pk", // 3-digit roll number
      "fa19bscs0123@maju.edu.pk", // before the first intake year
      `fa${(new Date().getFullYear() % 100) + 2}bscs0123@maju.edu.pk`, // too far in the future
    ];
    for (const email of bad) {
      const res = await http.post("/api/user/register").send({ name: "Ali Khan", email, password: PASSWORD });
      assert.equal(res.status, 400, email);
      assert.equal(res.body.success, false);
    }
    assert.equal(await User.countDocuments(), 0);
    assert.equal(mailbox.messages.length, 0);
  });

  test("validates name and password before anything else", async () => {
    const email = studentEmail();
    let res = await http.post("/api/user/register").send({ name: "A", email, password: PASSWORD });
    assert.equal(res.status, 400);
    res = await http.post("/api/user/register").send({ name: "Ali Khan", email, password: "123" });
    assert.equal(res.status, 400);
    res = await http.post("/api/user/register").send({ name: "Ali Khan", email: ["x"], password: PASSWORD });
    assert.equal(res.status, 400);
  });

  test("valid MAJU email → OTP email, then verify-otp logs the student in", async () => {
    const email = studentEmail().toUpperCase(); // case-insensitive
    const res = await http.post("/api/user/register").send({ name: "  Ali Khan ", email, password: PASSWORD });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.program, "BS Computer Science");
    const lower = email.toLowerCase();
    const user = await User.findOne({ email: lower }).select("+otp");
    assert.ok(user, "pending user saved");
    assert.equal(user.isVerified, false);
    assert.equal(user.name, "Ali Khan");
    assert.equal(user.rollNumber, lower.slice(8, 12));

    const otp = mailbox.lastOtp(lower);
    assert.match(otp, /^\d{6}$/);
    assert.notEqual(user.otp, otp, "OTP stored hashed, not in clear");

    // Not verified yet → can't log in.
    const early = await http.post("/api/user/login").send({ email: lower, password: PASSWORD });
    assert.equal(early.status, 403);
    assert.equal(early.body.needsVerification, true);

    const wrong = await http.post("/api/user/verify-otp").send({ email: lower, otp: otp === "000000" ? "111111" : "000000" });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.attemptsRemaining, 4);

    const ok = await http.post("/api/user/verify-otp").send({ email: lower, otp: `${otp.slice(0, 3)} ${otp.slice(3)}` });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.ok(ok.body.token);
    assert.equal(ok.body.user.role, "student");

    const me = await http.get("/api/user/get", { token: ok.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, lower);
  });

  test("a live pending registration can't be overwritten; a verified one answers 409", async () => {
    const email = studentEmail();
    assert.equal((await http.post("/api/user/register").send({ name: "Real Student", email, password: PASSWORD })).status, 200);
    const again = await http.post("/api/user/register").send({ name: "Attacker", email, password: "attacker-pw" });
    assert.equal(again.status, 429);
    assert.equal((await User.findOne({ email })).name, "Real Student");

    await User.updateOne({ email }, { $set: { isVerified: true } });
    const verified = await http.post("/api/user/register").send({ name: "Attacker", email, password: "attacker-pw" });
    assert.equal(verified.status, 409);
  });

  test("OTP is burned after 5 wrong guesses", async () => {
    const email = studentEmail();
    await http.post("/api/user/register").send({ name: "Ali Khan", email, password: PASSWORD });
    const otp = mailbox.lastOtp(email);
    const wrong = otp === "123456" ? "654321" : "123456";
    for (let i = 0; i < 4; i++) {
      assert.equal((await http.post("/api/user/verify-otp").send({ email, otp: wrong })).status, 400);
    }
    assert.equal((await http.post("/api/user/verify-otp").send({ email, otp: wrong })).status, 429);
    // Even the right code no longer works.
    const res = await http.post("/api/user/verify-otp").send({ email, otp });
    assert.equal(res.status, 429);
    assert.equal(res.body.requiresNewOtp, true);
  });

  test("SMTP failure undoes the pending registration", async () => {
    const email = studentEmail();
    mailbox.failNext = 1;
    const res = await http.post("/api/user/register").send({ name: "Ali Khan", email, password: PASSWORD });
    assert.equal(res.status, 500);
    assert.equal(await User.countDocuments({ email }), 0);
  });
});

describe("login + lockout", () => {
  test("correct password → token; wrong password → 401, same reply as an unknown email", async () => {
    const user = await createUser();
    const ok = await http.post("/api/user/login").send({ email: user.email.toUpperCase(), password: PASSWORD });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    assert.equal(ok.body.user.password, undefined);

    const bad = await http.post("/api/user/login").send({ email: user.email, password: "nope-nope" });
    assert.equal(bad.status, 401);
    // No attempts-left count: it would only appear for real accounts.
    assert.equal(bad.body.attemptsRemaining, undefined);

    const unknown = await http.post("/api/user/login").send({ email: "ghost@maju.test.edu", password: PASSWORD });
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.body, bad.body, "same reply for an unknown email");

    // Login events are written fire-and-forget.
    const events = await waitFor(async () => {
      const found = await LoginEvent.find({ email: user.email });
      return found.length === 2 && found;
    });
    assert.deepEqual(events.map((e) => e.success).sort(), [false, true]);
  });

  test("5 wrong passwords lock the account (even for the right password)", async () => {
    const user = await createUser();
    for (let i = 1; i <= 4; i++) {
      const res = await http.post("/api/user/login").send({ email: user.email, password: "wrong-pass" });
      assert.equal(res.status, 401, `attempt ${i}`);
    }
    const locking = await http.post("/api/user/login").send({ email: user.email, password: "wrong-pass" });
    assert.equal(locking.status, 429);
    const locked = await http.post("/api/user/login").send({ email: user.email, password: PASSWORD });
    assert.equal(locked.status, 429);
    assert.match(locked.body.message, /locked/i);

    // Once the lock expires the right password works and resets the counter.
    await User.updateOne({ _id: user._id }, { $set: { accountLockedUntil: new Date(Date.now() - 1000) } });
    const after = await http.post("/api/user/login").send({ email: user.email, password: PASSWORD });
    assert.equal(after.status, 200);
  });

  test("a stranger's wrong guesses don't lock the owner out of their usual network", async () => {
    const user = await createUser();
    const home = "10.20.30.40";
    assert.equal((await http.post("/api/user/login", { ip: home }).send({ email: user.email, password: PASSWORD })).status, 200);

    for (let i = 0; i < 5; i++) {
      await http.post("/api/user/login").send({ email: user.email, password: "attacker-guess" });
    }
    // Locked for everyone else, even with the right password...
    const elsewhere = await http.post("/api/user/login").send({ email: user.email, password: PASSWORD });
    assert.equal(elsewhere.status, 429);
    // ...but not from the network the owner signed in from.
    const owner = await http.post("/api/user/login", { ip: home }).send({ email: user.email, password: PASSWORD });
    assert.equal(owner.status, 200, JSON.stringify(owner.body));
  });

  test("blocked user can't log in", async () => {
    const user = await createUser({ isBlocked: true });
    const res = await http.post("/api/user/login").send({ email: user.email, password: PASSWORD });
    assert.equal(res.status, 403);
    assert.equal(res.body.blocked, true);
  });

  test("login rate limiter: 10 attempts per IP+account per 15 minutes", async () => {
    const user = await createUser();
    const ip = "10.250.250.250";
    for (let i = 0; i < 10; i++) {
      const res = await http.post("/api/user/login", { ip }).send({ email: user.email, password: PASSWORD });
      assert.equal(res.status, 200);
    }
    const limited = await http.post("/api/user/login", { ip }).send({ email: user.email, password: PASSWORD });
    assert.equal(limited.status, 429);
    // Another IP is unaffected.
    assert.equal((await http.post("/api/user/login").send({ email: user.email, password: PASSWORD })).status, 200);
  });

  test("malformed bodies → 400", async () => {
    assert.equal((await http.post("/api/user/login").send({ email: { $gt: "" }, password: PASSWORD })).status, 400);
    assert.equal((await http.post("/api/user/login").send({ email: "not-an-email", password: PASSWORD })).status, 400);
    const badJson = await http.post("/api/user/login").set("Content-Type", "application/json").send("{bad json");
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.success, false);
  });
});

describe("JWT protection", () => {
  test("no token / garbage / wrong secret / expired → 401", async () => {
    const user = await createUser();
    assert.equal((await http.get("/api/user/get")).status, 401);
    assert.equal((await http.get("/api/user/get", { token: "garbage" })).status, 401);
    const jwt = (await import("jsonwebtoken")).default;
    const forged = jwt.sign({ id: String(user._id) }, "another-secret");
    assert.equal((await http.get("/api/user/get", { token: forged })).status, 401);
    const expired = tokenFor(user, { expiresIn: -10 });
    assert.equal((await http.get("/api/user/get", { token: expired })).status, 401);
  });

  test("token of a deleted user → 401; blocked user → 403", async () => {
    const gone = await createUser();
    const goneToken = tokenFor(gone);
    await User.deleteOne({ _id: gone._id });
    assert.equal((await http.get("/api/user/get", { token: goneToken })).status, 401);

    const blocked = await createUser();
    const token = tokenFor(blocked);
    assert.equal((await http.get("/api/user/get", { token })).status, 200);
    await User.updateOne({ _id: blocked._id }, { $set: { isBlocked: true } });
    const res = await http.get("/api/user/get", { token });
    assert.equal(res.status, 403);
    assert.equal(res.body.blocked, true);
  });
});

describe("password reset + change", () => {
  test("forgot-password doesn't reveal unknown accounts", async () => {
    const res = await http.post("/api/user/forgot-password").send({ email: "nobody@maju.test.edu" });
    assert.equal(res.status, 200);
    assert.equal(mailbox.messages.length, 0);
  });

  test("reset OTP flow sets the new password and kills older tokens", async () => {
    const user = await createUser({ role: "staff" }); // any account, not only MAJU students
    const oldToken = tokenFor(user);
    const res = await http.post("/api/user/forgot-password").send({ email: user.email });
    assert.equal(res.status, 200);
    const otp = mailbox.lastOtp(user.email);
    assert.ok(otp);

    // Cooldown: a second request within 60 s sends nothing, but answers like
    // an unknown email would (a 429 would confirm the account exists).
    const sent = mailbox.messages.length;
    const again = await http.post("/api/user/forgot-password").send({ email: user.email });
    assert.equal(again.status, 200);
    assert.equal(mailbox.messages.length, sent);

    const wrong = await http.post("/api/user/reset-password").send({ email: user.email, otp: "000001", newPassword: "brand-new-pw" });
    assert.equal(wrong.status, 400);

    // Let a second pass so the old token is clearly older than passwordChangedAt.
    await new Promise((r) => setTimeout(r, 1100));
    const ok = await http.post("/api/user/reset-password").send({ email: user.email, otp, newPassword: "brand-new-pw" });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));

    assert.equal((await http.post("/api/user/login").send({ email: user.email, password: PASSWORD })).status, 401);
    assert.equal((await http.post("/api/user/login").send({ email: user.email, password: "brand-new-pw" })).status, 200);
    // OTP is single use.
    const reuse = await http.post("/api/user/reset-password").send({ email: user.email, otp, newPassword: "another-pw" });
    assert.equal(reuse.status, 400);
    // Tokens issued before the reset no longer work.
    assert.equal((await http.get("/api/user/get", { token: oldToken })).status, 401);
  });

  test("change-password needs the current password and returns a fresh token", async () => {
    const user = await createUser();
    const token = tokenFor(user);
    const wrong = await http.post("/api/user/change-password", { token }).send({ currentPassword: "nope", newPassword: "new-pass-1" });
    assert.equal(wrong.status, 401);
    const same = await http.post("/api/user/change-password", { token }).send({ currentPassword: PASSWORD, newPassword: PASSWORD });
    assert.equal(same.status, 400);
    const ok = await http.post("/api/user/change-password", { token }).send({ currentPassword: PASSWORD, newPassword: "new-pass-1" });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    assert.equal((await http.post("/api/user/login").send({ email: user.email, password: "new-pass-1" })).status, 200);
  });
});
