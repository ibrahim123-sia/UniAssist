// Student chat (Python /ask mocked): answers + sanitised sources, unanswered
// capture, moderation, outages; guest chat daily cap + Turnstile.
import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startApp } from "./helpers/harness.js";
import { json } from "./helpers/fetchMock.js";
import { api, login, createChat } from "./helpers/factories.js";
import Chat from "../models/Chat.js";
import UnansweredQuestion from "../models/UnansweredQuestion.js";

const GUEST_DAILY_LIMIT = 6;
const { app, fetchMock } = await startApp({ env: { GUEST_DAILY_LIMIT: String(GUEST_DAILY_LIMIT) } });
const http = api(app);

const PYTHON = "http://python.test";
const askCalls = () => fetchMock.calls.filter((c) => c.url === `${PYTHON}/ask`);
const onAsk = (respond) => fetchMock.on("POST", (c) => c.url === `${PYTHON}/ask`, respond);

let student, staff;
before(async () => {
  student = await login("student");
  staff = await login("staff");
});
beforeEach(() => fetchMock.reset());

const send = (who, chat, prompt) => http.post("/api/message/text", { token: who.token }).send({ chatId: String(chat._id), prompt });

describe("student chat", () => {
  test("answered reply: sources are sanitised, persisted, and the request carries the internal secret", async () => {
    const chat = await createChat(student.user, {
      messages: [
        { role: "user", content: "Earlier question", timestamp: 1 },
        { role: "assistant", content: "Earlier answer", timestamp: 2 },
      ],
    });
    onAsk(() =>
      json({
        answer: "The library opens at 8 am.",
        answered: true,
        sources: [
          { title: "  Library timings ", url: " https://www.jinnah.edu/library " },
          { title: "", url: "javascript:alert(1)" }, // no usable title or url → dropped
          "not-an-object",
          { title: "Student handbook.pdf", url: "file:///etc/passwd" }, // url → null
          { title: "x".repeat(300), url: "https://example.edu/long" },
          { title: "Fourth valid source", url: "https://example.edu/4" }, // over the cap of 3
        ],
      })
    );

    const res = await send(student, chat, "  When does the library open?  ");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.reply.content, "The library opens at 8 am.");
    assert.equal(res.body.answered, true);
    assert.equal(res.body.escalated, false);
    const expected = [
      { title: "Library timings", url: "https://www.jinnah.edu/library" },
      { title: "Student handbook.pdf", url: null },
      { title: "x".repeat(200), url: "https://example.edu/long" },
    ];
    assert.deepEqual(res.body.reply.sources, expected);

    const saved = await Chat.findById(chat._id).lean();
    assert.equal(saved.messages.length, 4);
    assert.deepEqual(saved.messages[3].sources, expected);
    assert.equal(saved.messages[2].content, "When does the library open?");

    const [call] = askCalls();
    assert.equal(call.headers["x-internal-secret"], process.env.INTERNAL_SECRET);
    assert.equal(call.json.question, "When does the library open?");
    assert.equal(call.json.user_id, String(student.user._id));
    assert.equal(call.json.chat_id, String(chat._id));
    assert.deepEqual(call.json.history, [
      { role: "user", content: "Earlier question" },
      { role: "assistant", content: "Earlier answer" },
    ]);
  });

  test("first question names a fresh chat; replies without sources store none", async () => {
    const chat = await createChat(student.user);
    onAsk(() => json({ answer: "Yes.", sources: "garbage" })); // older Python: no `answered`
    const res = await send(student, chat, "Is there a canteen on the main campus building today?");
    assert.equal(res.status, 200);
    assert.equal(res.body.answered, true);
    assert.equal(res.body.chatName, "Is there a canteen on...");
    assert.equal(res.body.reply.sources, undefined);
    const saved = await Chat.findById(chat._id).lean();
    assert.equal(saved.messages[1].sources, undefined);
  });

  test("unanswered → files an UnansweredQuestion (deduplicated) and drops sources", async () => {
    const chat = await createChat(student.user);
    onAsk(() => json({ answer: "I don't have information about that.", answered: false, sources: [{ title: "x", url: "https://x.y" }] }));
    const res = await send(student, chat, "What is the dress code for the convocation?");
    assert.equal(res.status, 200);
    assert.equal(res.body.answered, false);
    assert.equal(res.body.escalated, true);
    assert.ok(res.body.questionId);
    assert.equal(res.body.reply.sources, undefined);

    const q = await UnansweredQuestion.findById(res.body.questionId);
    assert.equal(q.source, "auto");
    assert.equal(String(q.askedBy), String(student.user._id));
    assert.equal(String(q.chatId), String(chat._id));
    assert.equal(q.question, "What is the dress code for the convocation?");
    assert.equal(q.botAnswer, "I don't have information about that.");

    const again = await send(student, chat, "what is the DRESS CODE for the convocation??");
    assert.equal(again.body.questionId, res.body.questionId, "same open question reused");
    assert.equal(await UnansweredQuestion.countDocuments({ askedBy: student.user._id }), 1);

    const saved = await Chat.findById(chat._id).lean();
    assert.equal(String(saved.messages[1].questionId), res.body.questionId);
    assert.equal(saved.messages[1].answered, false);
  });

  test("small talk that the bot can't answer is not captured", async () => {
    const chat = await createChat(student.user);
    onAsk(() => json({ answer: "Hello!", answered: false }));
    const res = await send(staff, await createChat(staff.user), "hello");
    assert.equal(res.body.escalated, false);
    const res2 = await send(student, chat, "Thank you!");
    assert.equal(res2.body.escalated, false);
    assert.equal(await UnansweredQuestion.countDocuments({ question: /hello|thank/i }), 0);
  });

  test("moderation-flagged message: Python's reply is shown, nothing is captured", async () => {
    const chat = await createChat(student.user);
    onAsk(() => json({ answer: "Please keep the conversation respectful.", answered: false, flagged: true }));
    const before = await UnansweredQuestion.countDocuments();
    const res = await send(student, chat, "some abusive question about the exam schedule");
    assert.equal(res.status, 200);
    assert.equal(res.body.reply.content, "Please keep the conversation respectful.");
    assert.equal(res.body.escalated, false);
    assert.equal(res.body.questionId, null);
    assert.equal(await UnansweredQuestion.countDocuments(), before);
  });

  test("Python down → friendly fallback, not captured as a knowledge gap", async () => {
    const chat = await createChat(student.user);
    // No handler registered: the fetch mock fails like a refused connection.
    const before = await UnansweredQuestion.countDocuments();
    const res = await send(student, chat, "Where is the admissions office located?");
    assert.equal(res.status, 200);
    assert.equal(res.body.answered, false);
    assert.match(res.body.reply.content, /unable to connect/i);
    assert.equal(await UnansweredQuestion.countDocuments(), before);

    onAsk(() => json({ detail: "boom" }, 500));
    const res500 = await send(student, chat, "Where is the admissions office located?");
    assert.match(res500.body.reply.content, /unable to connect/i);
  });

  test("a complaint-like message suggests registering a complaint instead of capturing it", async () => {
    const chat = await createChat(student.user);
    onAsk(() => json({ answer: "I don't know.", answered: false }));
    const before = await UnansweredQuestion.countDocuments();
    const res = await send(student, chat, "My student portal is not working since Monday");
    assert.equal(res.status, 200);
    assert.equal(res.body.suggestComplaint, true);
    assert.match(res.body.reply.content, /Register a complaint/);
    assert.equal(await UnansweredQuestion.countDocuments(), before);
  });

  test("validation: someone else's chat → 404, empty / oversized prompt → 400", async () => {
    const theirs = await createChat(staff.user);
    onAsk(() => json({ answer: "x" }));
    assert.equal((await send(student, theirs, "Hi there friend")).status, 404);
    assert.equal((await http.post("/api/message/text", { token: student.token }).send({ chatId: "nope", prompt: "hi" })).status, 404);
    const mine = await createChat(student.user);
    assert.equal((await send(student, mine, "   ")).status, 400);
    assert.equal((await send(student, mine, "a".repeat(4001))).status, 400);
    assert.equal(askCalls().length, 0);
  });

  test("chat CRUD is scoped to the owner", async () => {
    const created = await http.post("/api/chat/create", { token: student.token }).send({ name: "Exams" });
    assert.equal(created.status, 200);
    const id = created.body.chat._id;
    assert.equal((await http.get(`/api/chat/${id}`, { token: student.token })).status, 200);
    assert.equal((await http.get(`/api/chat/${id}`, { token: staff.token })).status, 404);
    assert.equal((await http.delete("/api/chat/delete", { token: staff.token }).send({ chatId: id })).status, 404);
    assert.ok(await Chat.exists({ _id: id }));
  });
});

describe("guest chat", () => {
  // Answered guest questions so far (all count against GUEST_DAILY_LIMIT).
  let used = 0;
  const guest = (body) => http.post("/api/guest/chat").send(body);
  const turnstileCalls = () => fetchMock.calls.filter((c) => c.host === "challenges.cloudflare.com");
  const onTurnstile = (respond) => fetchMock.on("POST", (c) => c.host === "challenges.cloudflare.com", respond);

  beforeEach(() => {
    process.env.TURNSTILE_SECRET_KEY = "";
  });

  test("answers anonymously: no user_id to Python, sources sanitised, session history kept", async () => {
    onAsk(() => json({ answer: "Fees are on the website.", answered: true, sources: [{ title: "Fees", url: "https://jinnah.edu/fees" }, { url: "ftp://x" }] }));
    const res = await guest({ message: "How much is the BSCS fee?" });
    used++;
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.reply.sources, [{ title: "Fees", url: "https://jinnah.edu/fees" }]);
    const sessionId = res.body.sessionId;
    assert.match(sessionId, /^[0-9a-f-]{36}$/);
    const [call] = askCalls();
    assert.equal(call.json.user_id, undefined, "guests are never sent as a user");
    assert.equal(call.json.chat_id, `guest:${sessionId}`);
    assert.equal(call.headers["x-internal-secret"], process.env.INTERNAL_SECRET);

    const history = await http.get(`/api/guest/history?sessionId=${sessionId}`);
    assert.equal(history.status, 200);
    assert.equal(history.body.messages.length, 2);
    // A forged session id just starts a new session.
    const forged = await guest({ message: "Where is the campus located?", sessionId: "attacker-chosen" });
    used++;
    assert.notEqual(forged.body.sessionId, "attacker-chosen");
  });

  test("unanswered guest questions are captured anonymously", async () => {
    onAsk(() => json({ answer: "Not sure.", answered: false }));
    const res = await guest({ message: "Is there a hostel for international students?" });
    used++;
    assert.equal(res.status, 200);
    assert.equal(res.body.answered, false);
    assert.equal(res.body.reply.questionId, undefined, "guests get no question id");
    const q = await UnansweredQuestion.findOne({ question: "Is there a hostel for international students?" });
    assert.equal(q.isGuest, true);
    assert.equal(q.askedBy, null);
    assert.equal(q.chatId, null);
  });

  test("Turnstile on: missing / bad token → 403 captchaRequired; Python is not called", async () => {
    process.env.TURNSTILE_SECRET_KEY = "turnstile-test-secret";
    onAsk(() => json({ answer: "x", answered: true }));
    const missing = await guest({ message: "Hello there, what programs do you offer?" });
    assert.equal(missing.status, 403);
    assert.equal(missing.body.captchaRequired, true);
    assert.equal(turnstileCalls().length, 0, "an empty token isn't even sent to Cloudflare");

    onTurnstile(() => json({ success: false, "error-codes": ["invalid-input-response"] }));
    const bad = await guest({ message: "Hello there, what programs do you offer?", turnstileToken: "bad-token" });
    assert.equal(bad.status, 403);
    assert.equal(turnstileCalls().length, 1);
    assert.equal(askCalls().length, 0);
  });

  test("Turnstile on: Cloudflare unreachable or our secret rejected → 503 (fails closed)", async () => {
    process.env.TURNSTILE_SECRET_KEY = "turnstile-test-secret";
    onAsk(() => json({ answer: "x", answered: true }));
    const down = await guest({ message: "What programs do you offer?", turnstileToken: "tok" });
    assert.equal(down.status, 503);
    onTurnstile(() => json({ success: false, "error-codes": ["invalid-input-secret"] }));
    const misconfigured = await guest({ message: "What programs do you offer?", turnstileToken: "tok" });
    assert.equal(misconfigured.status, 503);
    assert.equal(askCalls().length, 0);
  });

  test("Turnstile on: a verified session is checked once, then trusted", async () => {
    process.env.TURNSTILE_SECRET_KEY = "turnstile-test-secret";
    onAsk(() => json({ answer: "We offer BSCS, BSAI, BSSE.", answered: true }));
    onTurnstile(() => json({ success: true }));
    const first = await guest({ message: "What programs do you offer?", turnstileToken: "good-token" });
    used++;
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const [verify] = turnstileCalls();
    const form = new URLSearchParams(verify.body);
    assert.equal(form.get("secret"), "turnstile-test-secret");
    assert.equal(form.get("response"), "good-token");
    assert.ok(form.get("remoteip"));

    const second = await guest({ message: "And what about the fee?", sessionId: first.body.sessionId });
    used++;
    assert.equal(second.status, 200);
    assert.equal(second.body.sessionId, first.body.sessionId);
    assert.equal(turnstileCalls().length, 1, "not re-verified");

    // A new session (no id) needs a fresh check.
    const fresh = await guest({ message: "Where is the campus?" });
    assert.equal(fresh.status, 403);
  });

  test(`daily cap: after ${GUEST_DAILY_LIMIT} answered questions every guest gets 429 until tomorrow`, async () => {
    onAsk(() => json({ answer: "ok", answered: true }));
    while (used < GUEST_DAILY_LIMIT) {
      const res = await guest({ message: `Question number ${used} about admissions` });
      assert.equal(res.status, 200, `question ${used + 1} of ${GUEST_DAILY_LIMIT}`);
      used++;
    }
    const callsBefore = askCalls().length;
    const capped = await guest({ message: "One more question about admissions" });
    assert.equal(capped.status, 429);
    assert.equal(capped.body.dailyLimitReached, true);
    assert.equal(askCalls().length, callsBefore, "no LLM call once the budget is used up");
    // Logged-in students are not affected by the guest cap.
    const chat = await createChat(student.user);
    assert.equal((await send(student, chat, "Is the library open on Sunday?")).status, 200);
  });

  test("validation: empty / oversized message → 400; history needs a known session", async () => {
    assert.equal((await guest({ message: "" })).status, 400);
    assert.equal((await guest({ message: "a".repeat(2001) })).status, 400);
    assert.equal((await http.get("/api/guest/history")).status, 400);
    assert.equal((await http.get("/api/guest/history?sessionId=unknown")).status, 404);
  });

  test("per-session rate limit: 10 messages a minute", async () => {
    const ip = "10.200.200.200";
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await http.post("/api/guest/chat", { ip }).send({ message: "", sessionId: "s1" })).status);
    }
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(400));
    assert.equal(statuses[10], 429);
  });
});

describe("voice transcription language", () => {
  const audioUrl = `data:audio/webm;base64,${Buffer.alloc(4096, 1).toString("base64")}`;
  const onTranscribe = () =>
    fetchMock.on("POST", (c) => c.url === `${PYTHON}/transcribe`, () => json({ text: "fee kitni hai", language: "ur", duration: 2 }));
  const sent = () => fetchMock.calls.find((c) => c.url === `${PYTHON}/transcribe`).body;

  test("the language the student picked goes to Whisper", async () => {
    onTranscribe();
    const res = await http.post("/api/message/transcribe", { token: student.token }).send({ audioUrl, language: "ur" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.transcription, "fee kitni hai");
    assert.equal(sent().get("language"), "ur");
    assert.equal(sent().get("context"), null);
  });

  test("on auto, the student's recent messages in that chat go along as context", async () => {
    const chat = await createChat(student.user, {
      messages: [
        { role: "user", content: "admission ke liye kya chahiye", timestamp: 1 },
        { role: "assistant", content: "Matric aur Intermediate ke documents.", timestamp: 2 },
      ],
    });
    onTranscribe();
    const res = await http.post("/api/message/transcribe", { token: student.token }).send({ audioUrl, language: "auto", chatId: String(chat._id) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(sent().get("language"), null);
    assert.equal(sent().get("context"), "admission ke liye kya chahiye");
  });

  test("someone else's chat gives no context", async () => {
    const other = await login("student");
    const chat = await createChat(other.user, { messages: [{ role: "user", content: "meri fee kitni hai", timestamp: 1 }] });
    onTranscribe();
    const res = await http.post("/api/message/transcribe", { token: student.token }).send({ audioUrl, chatId: String(chat._id) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(sent().get("context"), null);
  });
});
