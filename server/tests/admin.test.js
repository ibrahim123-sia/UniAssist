// Admin "Unanswered questions" flow (answer → notify asker, add to the KB via
// Python with the internal secret) and the /api/admin/kb/* proxy.
import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startApp, waitFor } from "./helpers/harness.js";
import { json } from "./helpers/fetchMock.js";
import { api, login, createDepartment, createChat } from "./helpers/factories.js";
import Chat from "../models/Chat.js";
import UnansweredQuestion from "../models/UnansweredQuestion.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";

const { app, fetchMock, mailbox } = await startApp();
const http = api(app);
const PYTHON = "http://python.test";

let student, staff, admin;
before(async () => {
  student = await login("student");
  staff = await login("staff", { department: (await createDepartment())._id });
  admin = await login("admin");
});
beforeEach(() => {
  fetchMock.reset();
  mailbox.clear();
});

// A student's thumbs-down on the bot's reply sends the question to the
// admins. -> { status, body: { questionId, question } }
const ask = async (text, who = student) => {
  const chat = await createChat(who.user, {
    messages: [{ role: "user", content: text, timestamp: Date.now() }, { role: "assistant", content: "I don't have that information.", timestamp: Date.now() }],
  });
  const res = await http.post("/api/question/feedback", { token: who.token }).send({ chatId: String(chat._id), index: 1, rating: "down" });
  const q = res.body.questionId ? await UnansweredQuestion.findById(res.body.questionId).lean() : null;
  return { status: res.status, chat, body: { ...res.body, question: q && { ...q, _id: String(q._id) } } };
};

describe("unanswered questions", () => {
  test("a thumbs-down → admins notified; the same question again reuses it", async () => {
    const res = await ask("Can I take a summer course at another university?");
    assert.equal(res.status, 200);
    assert.equal(res.body.feedback, "down");
    assert.equal(res.body.question.source, "disliked");
    assert.equal(res.body.question.botAnswer, "I don't have that information.");
    await waitFor(() => Notification.exists({ userId: admin.user._id, type: "question_new" }));

    const again = await ask("can i take a SUMMER course at another university");
    assert.equal(again.status, 200);
    assert.equal(again.body.question._id, res.body.question._id);
  });

  test("an auto-captured question is promoted when the student dislikes the reply", async () => {
    const auto = await UnansweredQuestion.create({
      question: "Is the transport service free?",
      normalizedQuestion: "is the transport service free",
      source: "auto",
      askedBy: student.user._id,
    });
    const res = await ask("Is the transport service free?");
    assert.equal(res.status, 200);
    assert.equal(res.body.question._id, String(auto._id));
    assert.equal((await UnansweredQuestion.findById(auto._id)).source, "disliked");
  });

  test("answer with addToKB: KB call carries the internal secret, asker is notified + emailed", async () => {
    const { body, chat } = await ask("When are the convocation gowns distributed?");
    const id = body.question._id;
    fetchMock.on("POST", (c) => c.url === `${PYTHON}/kb/qa`, () => json({ success: true, id: "qa_abc123" }));

    const res = await http
      .patch(`/api/admin/questions/${id}/answer`, { token: admin.token })
      .send({ answer: "  One week before the ceremony, from the admin block.  ", addToKB: true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.kbError, undefined);
    assert.equal(res.body.question.status, "answered");
    assert.equal(res.body.question.adminAnswer, "One week before the ceremony, from the admin block.");
    assert.equal(res.body.question.addedToKB, true);
    assert.equal(res.body.question.kbChunkId, "qa_abc123");
    assert.equal(res.body.question.answeredBy.email, admin.user.email);

    const [kb] = fetchMock.callsTo((c) => c.path === "/kb/qa");
    assert.equal(kb.method, "POST");
    assert.equal(kb.headers["x-internal-secret"], process.env.INTERNAL_SECRET);
    assert.deepEqual(kb.json, {
      question: "When are the convocation gowns distributed?",
      answer: "One week before the ceremony, from the admin block.",
      sourceLabel: "Admin answer",
    });

    await waitFor(() => Notification.exists({ userId: student.user._id, type: "question_answered" }));
    await waitFor(() => mailbox.to(student.user.email).length === 1);
    assert.match(mailbox.to(student.user.email)[0].html, /One week before the ceremony/);

    // The answer is added to the student's chat, under the disliked reply.
    await waitFor(async () => (await Chat.findById(chat._id)).messages.some((m) => m.fromAdmin === "answer"));
    const delivered = (await Chat.findById(chat._id)).messages.find((m) => m.fromAdmin === "answer");
    assert.match(delivered.content, /One week before the ceremony/);

    // Audit log for the admin write.
    await waitFor(() => AuditLog.exists({ actor: admin.user._id, targetId: id }));
  });

  test("editing an answer replaces the KB chunk (delete old qa_ → add new) and re-notifies", async () => {
    const { body } = await ask("Is there a dress code on campus?");
    const id = body.question._id;
    let n = 0;
    fetchMock.on("POST", (c) => c.path === "/kb/qa", () => json({ success: true, id: `qa_v${++n}` }));
    fetchMock.on("DELETE", (c) => c.path.startsWith("/kb/qa/"), () => json({ deleted: true }));

    await http.patch(`/api/admin/questions/${id}/answer`, { token: admin.token }).send({ answer: "Smart casual.", addToKB: true });
    await waitFor(() => mailbox.to(student.user.email).length === 1);

    const edit = await http.patch(`/api/admin/questions/${id}/answer`, { token: admin.token }).send({ answer: "Smart casual; no shorts.", addToKB: true });
    assert.equal(edit.status, 200);
    assert.equal(edit.body.question.kbChunkId, "qa_v2");
    const del = fetchMock.callsTo((c) => c.method === "DELETE");
    assert.equal(del.length, 1);
    assert.equal(del[0].path, "/kb/qa/qa_v1");
    assert.equal(del[0].headers["x-internal-secret"], process.env.INTERNAL_SECRET);
    await waitFor(() => mailbox.to(student.user.email).length === 2);
    assert.match(mailbox.to(student.user.email)[1].subject, /updated/);

    // Same text again: no new chunk, no new notification.
    const same = await http.patch(`/api/admin/questions/${id}/answer`, { token: admin.token }).send({ answer: "Smart casual; no shorts.", addToKB: true });
    assert.equal(same.status, 200);
    assert.equal(fetchMock.callsTo((c) => c.path === "/kb/qa").length, 2);
  });

  test("KB unavailable: the answer is still saved, with kbError", async () => {
    const { body } = await ask("Do you offer evening classes?");
    fetchMock.on("POST", (c) => c.path === "/kb/qa", () => json({ detail: "Chroma is down" }, 500));
    const res = await http.patch(`/api/admin/questions/${body.question._id}/answer`, { token: admin.token }).send({ answer: "No.", addToKB: true });
    assert.equal(res.status, 200);
    assert.match(res.body.kbError, /Chroma is down/);
    assert.equal(res.body.question.status, "answered");
    assert.equal(res.body.question.addedToKB, false);
  });

  test("answer without addToKB never calls the AI service", async () => {
    const { body } = await ask("Is parking available for students?");
    const res = await http.patch(`/api/admin/questions/${body.question._id}/answer`, { token: admin.token }).send({ answer: "Yes, lot B." });
    assert.equal(res.status, 200);
    assert.equal(res.body.question.addedToKB, false);
    assert.equal(fetchMock.calls.length, 0);
  });

  test("validation and access", async () => {
    const { body } = await ask("Can alumni use the library?", await login("student"));
    const url = `/api/admin/questions/${body.question._id}/answer`;
    assert.equal((await http.patch(url, { token: admin.token }).send({ answer: " " })).status, 400);
    assert.equal((await http.patch(url, { token: admin.token }).send({ answer: "x".repeat(4001) })).status, 400);
    assert.equal((await http.patch(url, { token: admin.token }).send({ answer: "Yes", addToKB: "yes" })).status, 400);
    assert.equal((await http.patch("/api/admin/questions/not-an-id/answer", { token: admin.token }).send({ answer: "Yes" })).status, 404);
    assert.equal((await http.patch(url, { token: student.token }).send({ answer: "Yes" })).status, 403);
    assert.equal((await http.patch(url, { token: staff.token }).send({ answer: "Yes" })).status, 403);
    assert.equal((await UnansweredQuestion.findById(body.question._id)).status, "open");
  });

  test("dismiss + group answer flip only open questions", async () => {
    const asker = await login("student");
    const a = (await ask("Question group member A about fees?", asker)).body.question._id;
    const b = (await ask("Question group member B about fees?", asker)).body.question._id;
    const c = (await ask("Question group member C about fees?", asker)).body.question._id;
    const dismissed = await http.patch(`/api/admin/questions/${c}/dismiss`, { token: admin.token });
    assert.equal(dismissed.body.question.status, "dismissed");

    fetchMock.on("POST", (x) => x.path === "/kb/qa", () => json({ success: true, id: "qa_group" }));
    const res = await http
      .patch("/api/admin/questions/answer-group", { token: admin.token })
      .send({ ids: [a, b, c], answer: "See the fee page.", addToKB: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.answered, 2, "the dismissed one is skipped");
    await waitFor(() => mailbox.to(asker.user.email).length === 2);
    assert.equal(fetchMock.callsTo((x) => x.path === "/kb/qa").length, 1, "one KB chunk for the group");
    assert.equal(fetchMock.calls[0].json.question, "Question group member A about fees?");
    for (const id of [a, b]) assert.equal((await UnansweredQuestion.findById(id)).kbChunkId, "qa_group");

    const bad = await http.patch("/api/admin/questions/answer-group", { token: admin.token }).send({ ids: ["x"], answer: "a" });
    assert.equal(bad.status, 400);
  });
});

describe("thumbs up / down on chatbot replies", () => {
  // A chat with one question and the bot's reply (index 1).
  const chatWithReply = (who, question, reply) =>
    createChat(who.user, {
      messages: [
        { role: "user", content: question, timestamp: Date.now() },
        { role: "assistant", content: reply, timestamp: Date.now() },
      ],
    });
  const rate = (who, chat, index, rating) =>
    http.post("/api/question/feedback", { token: who.token }).send({ chatId: String(chat._id), index, rating });

  test("thumbs up is stored on the reply and files nothing", async () => {
    const chat = await chatWithReply(student, "Where is the library?", "Ground floor, block A.");
    const res = await rate(student, chat, 1, "up");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.feedback, "up");
    assert.equal(res.body.questionId, null);
    const saved = await Chat.findById(chat._id).lean();
    assert.equal(saved.messages[1].feedback, "up");
    assert.equal(await UnansweredQuestion.countDocuments({ chatId: chat._id }), 0);
  });

  test("thumbs down sends the question and the bot's answer to the admins; it is final", async () => {
    const who = await login("student");
    const chat = await chatWithReply(who, "What is the fee for BS Physics?", "PKR 5,000 per semester.");
    const res = await rate(who, chat, 1, "down");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.feedback, "down");
    const q = await UnansweredQuestion.findById(res.body.questionId).lean();
    assert.equal(q.source, "disliked");
    assert.equal(q.question, "What is the fee for BS Physics?");
    assert.equal(q.botAnswer, "PKR 5,000 per semester.");
    assert.equal(String(q.chatId), String(chat._id));
    await waitFor(() => Notification.exists({ userId: admin.user._id, type: "question_new" }));

    const saved = await Chat.findById(chat._id).lean();
    assert.equal(saved.messages[1].feedback, "down");
    assert.equal(String(saved.messages[1].questionId), res.body.questionId);

    // Again, or switching to up, changes nothing.
    const again = await rate(who, chat, 1, "up");
    assert.equal(again.body.feedback, "down");
    assert.equal(await UnansweredQuestion.countDocuments({ askedBy: who.user._id }), 1);
  });

  test("the admin's answer is delivered into the chat; the notification opens that chat", async () => {
    const who = await login("student");
    const chat = await chatWithReply(who, "Can I defer my admission?", "I'm not sure.");
    const { body } = await rate(who, chat, 1, "down");

    const res = await http
      .patch(`/api/admin/questions/${body.questionId}/answer`, { token: admin.token })
      .send({ answer: "Yes, for one semester. Apply at the admissions office." });
    assert.equal(res.status, 200, JSON.stringify(res.body));

    await waitFor(async () => (await Chat.findById(chat._id).lean()).messages.length === 3);
    const delivered = (await Chat.findById(chat._id).lean()).messages[2];
    assert.equal(delivered.role, "assistant");
    assert.equal(delivered.fromAdmin, "answer");
    assert.equal(delivered.content, "Yes, for one semester. Apply at the admissions office.");
    assert.equal(String(delivered.questionId), body.questionId);
    const note = await waitFor(() => Notification.findOne({ userId: who.user._id, type: "question_answered" }).lean());
    assert.equal(note.link, `/chat?chat=${chat._id}`);

    // Editing the answer adds an update to the same chat.
    await http
      .patch(`/api/admin/questions/${body.questionId}/answer`, { token: admin.token })
      .send({ answer: "Yes, for up to two semesters." });
    await waitFor(async () => (await Chat.findById(chat._id).lean()).messages.length === 4);
    const update = (await Chat.findById(chat._id).lean()).messages[3];
    assert.equal(update.fromAdmin, "update");

    // The admin's message itself can't be rated.
    const bad = await rate(who, chat, 2, "down");
    assert.equal(bad.status, 400);
  });

  test("validation and ownership", async () => {
    const chat = await chatWithReply(student, "Bus timings?", "7 AM and 1 PM.");
    assert.equal((await rate(student, chat, 1, "meh")).status, 400);
    assert.equal((await rate(student, chat, 0, "up")).status, 400, "the student's own message");
    assert.equal((await rate(student, chat, 9, "up")).status, 404);
    const other = await login("student");
    assert.equal((await rate(other, chat, 1, "up")).status, 404, "someone else's chat");
    assert.equal((await rate(admin, chat, 1, "up")).status, 403, "students only");
  });
});

describe("KB proxy /api/admin/kb/*", () => {
  test("non-admins are refused before anything reaches Python", async () => {
    assert.equal((await http.get("/api/admin/kb/chunks")).status, 401);
    assert.equal((await http.get("/api/admin/kb/chunks", { token: student.token })).status, 403);
    assert.equal((await http.get("/api/admin/kb/chunks", { token: staff.token })).status, 403);
    assert.equal((await http.post("/api/admin/kb/ingest-url", { token: staff.token }).send({ url: "https://x.y" })).status, 403);
    assert.equal(fetchMock.calls.length, 0);
  });

  test("GET forwards the query string, internal secret and admin id, never the admin token", async () => {
    fetchMock.on("GET", "/chunks", () => json({ items: [{ id: "c1" }], total: 1 }));
    const res = await http.get("/api/admin/kb/chunks?limit=5&q=fee%20structure", { token: admin.token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { items: [{ id: "c1" }], total: 1 });
    const [call] = fetchMock.calls;
    assert.equal(call.url, `${PYTHON}/chunks?limit=5&q=fee%20structure`);
    assert.equal(call.headers["x-internal-secret"], process.env.INTERNAL_SECRET);
    assert.equal(call.headers["x-admin-id"], String(admin.user._id));
    assert.equal(call.headers.authorization, undefined);
    assert.equal(call.body, null);
  });

  test("POST/PATCH send the JSON body; ids are URL-encoded; status codes pass through", async () => {
    fetchMock.on("POST", "/kb/ingest-url", (c) => json({ jobId: "j1", echo: c.json }, 202));
    const post = await http.post("/api/admin/kb/ingest-url", { token: admin.token }).send({ url: "https://jinnah.edu/fees" });
    assert.equal(post.status, 202);
    assert.deepEqual(post.body.echo, { url: "https://jinnah.edu/fees" });
    assert.equal(fetchMock.calls[0].headers["content-type"], "application/json");

    fetchMock.on("PATCH", () => true, (c) => json({ detail: "Chunk not found" }, 404));
    const patch = await http.patch("/api/admin/kb/chunks/a%2Fb%3Fc", { token: admin.token }).send({ text: "new" });
    assert.equal(patch.status, 404);
    assert.deepEqual(patch.body, { detail: "Chunk not found" });
    const patchCall = fetchMock.calls.at(-1);
    assert.equal(new URL(patchCall.url).pathname, "/chunks/a%2Fb%3Fc");

    fetchMock.on("DELETE", (c) => c.path === "/kb/sources", () => json({ deleted: 3 }));
    const del = await http.delete("/api/admin/kb/sources?source=https%3A%2F%2Fx.y", { token: admin.token });
    assert.equal(del.status, 200);
    assert.equal(fetchMock.calls.at(-1).search, "?source=https%3A%2F%2Fx.y");
    // Successful admin writes are audited.
    await waitFor(() => AuditLog.exists({ actor: admin.user._id, method: "DELETE", path: /kb\/sources/ }));
  });

  test("Python 401/403 → 502 (secret mismatch), unreachable → 502, HTML → text/plain", async () => {
    fetchMock.on("GET", "/kb/jobs", () => json({ detail: "Forbidden" }, 403));
    const forbidden = await http.get("/api/admin/kb/jobs", { token: admin.token });
    assert.equal(forbidden.status, 502);
    assert.match(forbidden.body.message, /INTERNAL_SECRET/);

    const down = await http.get("/api/admin/kb/sources", { token: admin.token }); // no handler
    assert.equal(down.status, 502);

    fetchMock.on("GET", (c) => c.path.startsWith("/kb/jobs/"), () =>
      new Response("<script>alert(1)</script>", { status: 500, headers: { "content-type": "text/html" } })
    );
    const html = await http.get("/api/admin/kb/jobs/job-1", { token: admin.token });
    assert.equal(html.status, 500);
    assert.match(html.headers["content-type"], /^text\/plain/);
    assert.equal(html.text, "<script>alert(1)</script>");
  });

  test("document upload: multipart is streamed through; anything else → 400", async () => {
    const notMultipart = await http.post("/api/admin/kb/documents", { token: admin.token }).send({ file: "x" });
    assert.equal(notMultipart.status, 400);

    fetchMock.on("POST", "/documents", () => json({ success: true, chunks: 4 }, 201));
    const res = await http
      .post("/api/admin/kb/documents", { token: admin.token })
      .field("category", "fees")
      .attach("file", Buffer.from("Fee structure 2026: BSCS 150,000 PKR"), { filename: "fees.txt", contentType: "text/plain" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const call = fetchMock.calls.at(-1);
    assert.match(call.headers["content-type"], /^multipart\/form-data; boundary=/);
    const raw = call.body.toString("utf8");
    assert.match(raw, /filename="fees.txt"/);
    assert.match(raw, /BSCS 150,000 PKR/);
    assert.match(raw, /name="category"/);
  });
});
