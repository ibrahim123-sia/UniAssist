// The chatbot knows the signed-in student: "who am I", "my issues" and "my
// applications" are answered from their own record, not the knowledge base.
import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startApp } from "./helpers/harness.js";
import { api, login, createDepartment, createIssue, createChat } from "./helpers/factories.js";
import { json } from "./helpers/fetchMock.js";
import Application from "../models/Application.js";
import UnansweredQuestion from "../models/UnansweredQuestion.js";
import { isAboutStudent, studentProfileText } from "../services/studentContext.js";

const { app, fetchMock } = await startApp();
const http = api(app);

let student, dept;
before(async () => {
  dept = await createDepartment({ name: "IT Department", code: "IT" });
  student = await login("student", {
    name: "Hira Baig",
    program: "BS Computer Science",
    rollNumber: "0168",
    careerProfile: { semester: 7, cgpa: 3.42, skills: ["Python", "React"] },
  });
  await createIssue(student.user, dept, { title: "Can't open Google Classroom", status: "In Progress" });
  await Application.create({
    userId: student.user._id,
    listingId: student.user._id, // any id: the snapshot is what's shown
    snapshot: { kind: "job", title: "Software Engineer", organization: "Educative" },
    status: "applied",
  });
});
beforeEach(() => fetchMock.reset());

// Python's moderation check, always clean in these tests.
const clean = () => fetchMock.on("POST", "/moderation/check", () => json({ flagged: false, matches: [] }));

const send = async (prompt) => {
  const chat = await createChat(student.user);
  return http.post("/api/message/text", { token: student.token }).send({ chatId: String(chat._id), prompt });
};

describe("questions about the student", () => {
  test("the detector: about the student vs. about the university", () => {
    for (const q of ["who am i?", "who i am?", "Main kaun hoon", "meri applications ka status", "my issues", "what is my CGPA", "my job applications"]) {
      assert.equal(isAboutStudent(q), true, q);
    }
    for (const q of ["What is the fee structure?", "Show me jobs that match my profile", "who is the VC of MAJU?"]) {
      assert.equal(isAboutStudent(q), false, q);
    }
  });

  test("'who am i' sends the student's record to Python and isn't escalated", async () => {
    clean();
    fetchMock.on("POST", "/ask", () => json({ answer: "You're Hira Baig, a BS Computer Science student.", answered: true }));
    const res = await send("who am i?");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.match(res.body.reply.content, /Hira Baig/);
    assert.equal(res.body.answered, true);

    const [ask] = fetchMock.callsTo((c) => c.path === "/ask");
    assert.equal(ask.json.about_student, true);
    for (const fact of ["Name: Hira Baig", "Program: BS Computer Science", "Roll number: 0168", "CGPA (out of 4): 3.42",
      "Can't open Google Classroom", "status In Progress", "Software Engineer", "status applied"]) {
      assert.ok(ask.json.profile.includes(fact), `profile has ${fact}`);
    }
    assert.equal(await UnansweredQuestion.countDocuments({ askedBy: student.user._id }), 0);
  });

  test("AI service down: a plain summary of the record is the reply", async () => {
    clean();
    fetchMock.on("POST", "/ask", () => json({ detail: "LLM unavailable" }, 503));
    const res = await send("meri applications ka status kya hai");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.match(res.body.reply.content, /You're Hira Baig/);
    assert.match(res.body.reply.content, /Software Engineer \(applied\)/);
    assert.match(res.body.reply.content, /Can't open Google Classroom/);
  });

  test("other questions carry only the basics (name, program, semester)", async () => {
    fetchMock.on("POST", "/ask", () => json({ answer: "Tuition is PKR 10,000 per credit hour.", answered: true }));
    await send("What is the fee for my program per credit hour at MAJU?");
    const [ask] = fetchMock.callsTo((c) => c.path === "/ask");
    assert.equal(ask.json.about_student, undefined);
    assert.match(ask.json.profile, /Program: BS Computer Science/);
    assert.doesNotMatch(ask.json.profile, /Google Classroom|Software Engineer|CGPA/);
  });
});

test("a very long record is cut to the AI service's 8000-character limit", () => {
  const user = { role: "student", name: "Hira Baig", careerProfile: { skills: Array.from({ length: 2000 }, (_, i) => `skill${i}`) } };
  const text = studentProfileText(user, { issues: [], applications: [], saved: [] });
  assert.equal(text.length, 8000);
  assert.match(text, /^ACCOUNT\n/);
});
