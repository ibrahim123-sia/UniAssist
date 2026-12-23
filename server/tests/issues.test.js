// Complaint lifecycle: create (with attachments), visibility per student /
// department, status updates, staff replies, assignment, edit conflicts,
// feedback, the private attachment route, and SLA escalation.
import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startApp, waitFor } from "./helpers/harness.js";
import { api, login, createDepartment, createIssue, createChat, createUser } from "./helpers/factories.js";
import Issue from "../models/Issue.js";
import Notification from "../models/Notification.js";
import Department from "../models/Department.js";
import { runSlaCheck, STALE_DAYS } from "../services/scheduler.js";

const { app, mailbox } = await startApp();
const http = api(app);

const PDF = Buffer.from("%PDF-1.4\n% test attachment\n%%EOF\n");
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const HOUR = 3600 * 1000;

let deptA, deptB, student, otherStudent, staffA, staffA2, staffB, admin;
before(async () => {
  deptA = await createDepartment({ name: "Student Finance" });
  deptB = await createDepartment({ name: "Examinations" });
  student = await login("student");
  otherStudent = await login("student");
  staffA = await login("staff", { department: deptA._id, staffTitle: "Finance Officer" });
  staffA2 = await login("staff", { department: deptA._id });
  staffB = await login("staff", { department: deptB._id });
  admin = await login("admin");
});
beforeEach(() => mailbox.clear());

const fileIssue = (who, fields = {}, files = []) => {
  let req = http.post("/api/issue", { token: who.token });
  const all = { title: "Fee voucher is wrong", description: "Shows last semester's amount.", departmentId: String(deptA._id), ...fields };
  for (const [k, v] of Object.entries(all)) req = req.field(k, v);
  for (const f of files) req = req.attach("attachments", f.buffer, { filename: f.name, contentType: f.type });
  return req;
};

describe("create + visibility", () => {
  test("student files an issue with attachments; department staff are notified", async () => {
    const res = await fileIssue(student, { category: "  FEES " }, [
      { buffer: PDF, name: "voucher.pdf", type: "application/pdf" },
      { buffer: PNG, name: "screenshot.html.png", type: "image/png" },
    ]);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const { issue } = res.body;
    assert.equal(issue.status, "Pending");
    assert.equal(issue.category, "fees");
    assert.equal(issue.attachments.length, 2);
    for (const a of issue.attachments) {
      assert.match(a.filename, /^[0-9a-f-]{36}\.(pdf|png)$/, "server-chosen name + allow-listed extension");
      assert.equal(a.url, `/uploads/issues/${a.filename}`);
      assert.ok(fs.existsSync(path.join(process.cwd(), "uploads", "issues", a.filename)));
    }
    assert.equal(issue.attachments[1].originalName, "screenshot.html.png");

    await waitFor(() => Notification.countDocuments({ issueId: issue._id, type: "issue_created" }).then((n) => n === 2));
    const notified = (await Notification.find({ issueId: issue._id })).map((n) => String(n.userId)).sort();
    assert.deepEqual(notified, [String(staffA.user._id), String(staffA2.user._id)].sort());
    await waitFor(() => mailbox.to(staffA.user.email).length === 1);
    assert.equal(mailbox.to(staffB.user.email).length, 0);
  });

  test("rejects disallowed file types, missing fields and bad departments", async () => {
    const html = await fileIssue(student, {}, [{ buffer: Buffer.from("<script>"), name: "x.html", type: "text/html" }]);
    assert.equal(html.status, 400);
    assert.equal((await fileIssue(student, { title: "" })).status, 400);
    assert.equal((await fileIssue(student, { departmentId: "nope" })).status, 400);
    const inactive = await createDepartment({ isActive: false });
    assert.equal((await fileIssue(student, { departmentId: String(inactive._id) })).status, 400);
    const tooMany = await fileIssue(student, {}, Array.from({ length: 4 }, (_, i) => ({ buffer: PDF, name: `${i}.pdf`, type: "application/pdf" })));
    assert.equal(tooMany.status, 400);
    assert.equal(await Issue.countDocuments({ studentId: student.user._id, title: "" }), 0);
    // Nothing from the rejected uploads is left behind.
    const left = fs.readdirSync(path.join(process.cwd(), "uploads", "issues"));
    assert.equal(left.length, await Issue.find({}).then((all) => all.reduce((n, i) => n + i.attachments.length, 0)));
  });

  test("students see only their own issues", async () => {
    const mine = await createIssue(student.user, deptA, { title: "Mine" });
    const theirs = await createIssue(otherStudent.user, deptA, { title: "Theirs" });
    const list = await http.get("/api/issue/my", { token: student.token });
    assert.equal(list.status, 200);
    const ids = list.body.issues.map((i) => i._id);
    assert.ok(ids.includes(String(mine._id)));
    assert.ok(!ids.includes(String(theirs._id)));
    assert.equal((await http.get(`/api/issue/${theirs._id}`, { token: student.token })).status, 403);
    assert.equal((await http.get(`/api/issue/${mine._id}`, { token: student.token })).status, 200);
    assert.equal((await http.get("/api/issue/not-an-id", { token: student.token })).status, 404);
    assert.equal((await http.post(`/api/issue/${theirs._id}/reply`, { token: student.token }).send({ message: "hi" })).status, 403);
  });

  test("staff see their department's issues only", async () => {
    const issue = await createIssue(student.user, deptA, { title: "Dept A only" });
    const a = await http.get("/api/issue/department", { token: staffA.token });
    assert.ok(a.body.issues.some((i) => i._id === String(issue._id)));
    const b = await http.get("/api/issue/department", { token: staffB.token });
    assert.ok(!b.body.issues.some((i) => i._id === String(issue._id)));
    assert.equal((await http.get(`/api/issue/department/${issue._id}`, { token: staffB.token })).status, 403);
    assert.equal((await http.get(`/api/issue/department/${issue._id}`, { token: staffA.token })).status, 200);
  });
});

describe("staff workflow", () => {
  test("status update: assigns the actor, stops the SLA clock, notifies the student", async () => {
    const issue = await createIssue(student.user, deptA);
    const res = await http.patch(`/api/issue/department/${issue._id}/status`, { token: staffA.token }).send({ status: "In Progress" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.issue.status, "In Progress");
    assert.equal(res.body.issue.assignedTo._id, String(staffA.user._id));
    const saved = await Issue.findById(issue._id);
    assert.ok(saved.firstStaffResponseAt);
    assert.equal(String(saved.firstResponderId), String(staffA.user._id));
    assert.equal(saved.lastEvent.type, "status");
    assert.equal(saved.lastEvent.note, "Pending → In Progress");

    await waitFor(() => Notification.exists({ userId: student.user._id, issueId: issue._id, type: "issue_status_changed" }));
    await waitFor(() => mailbox.to(student.user.email).length === 1);
    assert.match(mailbox.to(student.user.email)[0].subject, /In Progress/);
    // Colleagues hear about it too, in the app only (no email).
    await waitFor(() => Notification.exists({ userId: staffA2.user._id, issueId: issue._id }));
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(!mailbox.to(staffA2.user.email).some((m) => /marked .* as In Progress/.test(m.subject)));
  });

  test("status validation: unknown status, Rejected without a reason, other department", async () => {
    const issue = await createIssue(student.user, deptA);
    const url = `/api/issue/department/${issue._id}/status`;
    assert.equal((await http.patch(url, { token: staffA.token }).send({ status: "Done" })).status, 400);
    assert.equal((await http.patch(url, { token: staffA.token }).send({ status: "Rejected" })).status, 400);
    assert.equal((await http.patch(url, { token: staffB.token }).send({ status: "Resolved" })).status, 403);
    assert.equal((await http.patch(url, { token: student.token }).send({ status: "Resolved" })).status, 403);
    const rejected = await http.patch(url, { token: staffA.token }).send({ status: "Rejected", reason: " Duplicate of #12 " });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.issue.rejectionReason, "Duplicate of #12");
  });

  test("staff reply + status change in one request; student can reply back", async () => {
    const issue = await createIssue(student.user, deptA);
    const res = await http
      .post(`/api/issue/department/${issue._id}/sfo-reply`, { token: staffA.token })
      .send({ message: "  Fixed, please check.  ", status: "Resolved" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.issue.status, "Resolved");
    assert.equal(res.body.issue.replies.length, 1);
    assert.equal(res.body.issue.replies[0].message, "Fixed, please check.");
    assert.equal(res.body.issue.replies[0].authorRole, "staff");
    await waitFor(() => mailbox.to(student.user.email).length === 1);
    assert.match(mailbox.to(student.user.email)[0].subject, /Resolved/);

    assert.equal((await http.post(`/api/issue/department/${issue._id}/sfo-reply`, { token: staffA.token }).send({ message: " " })).status, 400);

    const back = await http.post(`/api/issue/${issue._id}/reply`, { token: student.token }).send({ message: "Thanks!" });
    assert.equal(back.status, 200);
    assert.equal(back.body.issue.replies.at(-1).authorRole, "student");
  });

  test("assignment: same-department staff only, the assignee is notified", async () => {
    const issue = await createIssue(student.user, deptA);
    const url = `/api/issue/department/${issue._id}/assign`;
    const other = await http.patch(url, { token: staffA.token }).send({ assigneeId: String(staffB.user._id) });
    assert.equal(other.status, 400);
    const notStaff = await http.patch(url, { token: staffA.token }).send({ assigneeId: String(student.user._id) });
    assert.equal(notStaff.status, 400);

    const res = await http.patch(url, { token: staffA.token }).send({ assigneeId: String(staffA2.user._id) });
    assert.equal(res.status, 200);
    assert.equal(res.body.issue.assignedTo._id, String(staffA2.user._id));
    await waitFor(() => Notification.exists({ userId: staffA2.user._id, issueId: issue._id, type: "issue_assigned" }));

    const unassign = await http.patch(url, { token: staffA.token }).send({ assigneeId: null });
    assert.equal(unassign.status, 200);
    assert.equal(unassign.body.issue.assignedTo, null);
    // The previous assignee is told in the app only, not by email.
    await waitFor(async () => (await Notification.countDocuments({ userId: staffA2.user._id, issueId: issue._id, type: "issue_assigned" })) === 2);
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(!mailbox.to(staffA2.user.email).some((m) => /reassigned/.test(m.subject)));
  });

  test("edit conflict: a stale expectedUpdatedAt → 409 VERSION_CONFLICT naming who changed it", async () => {
    const issue = await createIssue(student.user, deptA);
    const seen = issue.updatedAt.toISOString();
    await new Promise((r) => setTimeout(r, 5));
    const first = await http
      .patch(`/api/issue/department/${issue._id}/status`, { token: staffA.token })
      .send({ status: "In Progress", expectedUpdatedAt: seen });
    assert.equal(first.status, 200);

    const second = await http
      .post(`/api/issue/department/${issue._id}/sfo-reply`, { token: staffA2.token })
      .send({ message: "I'll take it", status: "Resolved", expectedUpdatedAt: seen });
    assert.equal(second.status, 409);
    assert.equal(second.body.code, "VERSION_CONFLICT");
    assert.match(second.body.message, new RegExp(staffA.user.name));
    assert.equal(second.body.issue.status, "In Progress");
    const saved = await Issue.findById(issue._id);
    assert.equal(saved.replies.length, 0, "the stale write was not applied");

    const garbage = await http
      .patch(`/api/issue/department/${issue._id}/assign`, { token: staffA.token })
      .send({ assigneeId: null, expectedUpdatedAt: "not-a-date" });
    assert.equal(garbage.status, 409);

    const fresh = await http
      .post(`/api/issue/department/${issue._id}/sfo-reply`, { token: staffA2.token })
      .send({ message: "ok", expectedUpdatedAt: saved.updatedAt.toISOString() });
    assert.equal(fresh.status, 200);
  });

  test("concurrent saves of the same issue: optimistic concurrency rejects the loser", async () => {
    const issue = await createIssue(student.user, deptA);
    const a = await Issue.findById(issue._id);
    const b = await Issue.findById(issue._id);
    a.status = "Resolved";
    await a.save();
    b.status = "Rejected";
    await assert.rejects(b.save(), (e) => e.name === "VersionError");
  });
});

describe("feedback (one rating per resolved issue)", () => {
  test("only the owner, only once, only after Resolved/Closed", async () => {
    const issue = await createIssue(student.user, deptA, { assignedTo: staffA.user._id });
    const url = `/api/issue/${issue._id}/feedback`;
    assert.equal((await http.post(url, { token: student.token }).send({ rating: 5 })).status, 400, "still Pending");

    await Issue.updateOne({ _id: issue._id }, { $set: { status: "Resolved" } });
    assert.equal((await http.post(url, { token: student.token }).send({ rating: 6 })).status, 400);
    assert.equal((await http.post(url, { token: student.token }).send({ rating: 4.5 })).status, 400);
    assert.equal((await http.post(url, { token: otherStudent.token }).send({ rating: 1 })).status, 403);
    assert.equal((await http.post(url, { token: staffA.token }).send({ rating: 1 })).status, 403);

    const ok = await http.post(url, { token: student.token }).send({ rating: 4, comment: " Quick fix " });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.issue.feedback.rating, 4);
    assert.equal(ok.body.issue.feedback.comment, "Quick fix");
    await waitFor(() => Notification.exists({ userId: staffA.user._id, issueId: issue._id, type: "issue_feedback" }));

    const again = await http.post(url, { token: student.token }).send({ rating: 1 });
    assert.equal(again.status, 409);
    assert.equal((await Issue.findById(issue._id)).feedback.rating, 4);
  });
});

describe("complaint from a chat", () => {
  test("creates a chatbot issue with the transcript; a second one from the same chat → 409", async () => {
    const chat = await createChat(student.user, {
      messages: [
        { role: "user", content: "My fee voucher shows the wrong amount", timestamp: Date.now() },
        { role: "assistant", content: "Please contact the finance office.", timestamp: Date.now() },
      ],
    });
    const body = { chatId: String(chat._id), departmentId: String(deptA._id), details: "Still wrong after 2 weeks" };
    const res = await http.post("/api/issue/from-chat", { token: student.token }).send(body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.issue.source, "chatbot");
    assert.equal(res.body.issue.title, "My fee voucher shows the wrong amount");
    assert.match(res.body.issue.description, /Chat transcript[\s\S]*Student: My fee voucher[\s\S]*Assistant: Please contact/);
    assert.equal((await http.post("/api/issue/from-chat", { token: student.token }).send(body)).status, 409);
    // Someone else's chat is not found.
    const other = await http.post("/api/issue/from-chat", { token: otherStudent.token }).send(body);
    assert.equal(other.status, 404);
  });
});

describe("private attachments (/uploads/issues/:file)", () => {
  let filename, url;
  before(async () => {
    const res = await fileIssue(student, { title: "With a private file" }, [{ buffer: PDF, name: "private.pdf", type: "application/pdf" }]);
    assert.equal(res.status, 201);
    filename = res.body.issue.attachments[0].filename;
    url = `/uploads/issues/${filename}`;
  });

  test("owner, staff of the department and admins can open it (never cached)", async () => {
    for (const who of [student, staffA, staffA2, admin]) {
      const res = await http.get(url, { token: who.token }).buffer(true).parse((r, cb) => {
        const chunks = [];
        r.on("data", (c) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
      assert.equal(res.status, 200);
      assert.ok(Buffer.compare(res.body, PDF) === 0, "file content");
      assert.match(res.headers["content-type"], /application\/pdf/);
      assert.equal(res.headers["cache-control"], "private, no-store");
    }
  });

  test("no token → 401; other student / other department staff → 403", async () => {
    assert.equal((await http.get(url)).status, 401);
    assert.equal((await http.get(url, { token: otherStudent.token })).status, 403);
    assert.equal((await http.get(url, { token: staffB.token })).status, 403);
    const loose = await login("staff"); // staff with no department
    assert.equal((await http.get(url, { token: loose.token })).status, 403);
  });

  test("path tricks never reach the public static handler", async () => {
    const tricks = [
      `/uploads/%69ssues/${filename}`,
      `/uploads/avatars/../issues/${filename}`,
      `/uploads/avatars/%2e%2e/issues/${filename}`,
      `/uploads//issues/${filename}`,
      `/uploads/issues%2f${filename}`,
      `/uploads/issues%2F${filename}`,
      `/uploads/./issues/${filename}`,
      `/uploads/ISSUES/${filename}`,
      `/uploads/Issues/${filename}`,
      `/uploads/issues\\${filename}`,
      `/uploads/%2569ssues/${filename}`,
      `/uploads/%E0%A4%A/${filename}`,
    ];
    for (const trick of tricks) {
      const res = await http.get(trick);
      assert.ok([401, 404].includes(res.status), `${trick} → ${res.status}`);
      assert.notEqual(res.headers["content-type"], "application/pdf", trick);
    }
    // Even signed in, a non-owner gets nothing through the tricks.
    for (const trick of tricks) {
      const res = await http.get(trick, { token: otherStudent.token });
      assert.ok([403, 404].includes(res.status), `${trick} (signed in) → ${res.status}`);
    }
  });

  test("names outside the stored-name pattern and unknown files → 404", async () => {
    for (const name of ["..%2f..%2fpackage.json", "x.html", "missing-file.pdf", `${filename}.exe`]) {
      assert.equal((await http.get(`/uploads/issues/${name}`, { token: admin.token })).status, 404, name);
    }
  });

  test("public uploads (avatars) are still served statically", async () => {
    fs.writeFileSync(path.join(process.cwd(), "uploads", "avatars", "public-test.png"), PNG);
    const res = await http.get("/uploads/avatars/public-test.png");
    assert.equal(res.status, 200);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
  });
});

describe("SLA escalation (runSlaCheck with a fake clock)", () => {
  let dept, head, member, slaAdmin;
  before(async () => {
    dept = await createDepartment({ name: "SLA Dept" });
    member = await createUser({ role: "staff", department: dept._id });
    head = await createUser({ role: "staff", department: dept._id });
  });
  beforeEach(async () => {
    // Other files' issues must not interfere: only this department's issues
    // are pending past their SLA in these tests.
    await Issue.updateMany({ department: { $ne: dept._id } }, { $set: { status: "Closed" } });
    await Issue.deleteMany({ department: dept._id });
    await Notification.deleteMany({ type: "issue_escalated" });
    await Department.updateOne({ _id: dept._id }, { $set: { head: null, slaHours: null } });
    slaAdmin ??= admin.user;
  });

  test("escalates a Pending issue past the default 48 h once, notifying staff and admins", async () => {
    const issue = await createIssue(student.user, dept, { title: "Overdue complaint" });
    const created = issue.createdAt.getTime();

    assert.equal(await runSlaCheck(new Date(created + 47 * HOUR)), 0, "not overdue yet");
    const now = new Date(created + 49 * HOUR);
    assert.equal(await runSlaCheck(now), 1);

    const saved = await Issue.findById(issue._id);
    assert.equal(saved.escalated, true);
    assert.equal(saved.escalatedAt.getTime(), now.getTime());
    assert.equal(saved.updatedAt.getTime(), issue.updatedAt.getTime(), "escalation doesn't bump updatedAt");

    const recipients = (await Notification.find({ issueId: issue._id, type: "issue_escalated" })).map((n) => String(n.userId)).sort();
    assert.deepEqual(recipients, [String(member._id), String(head._id), String(slaAdmin._id)].sort());
    assert.ok(mailbox.to(member.email).some((m) => /overdue/i.test(m.subject)));

    assert.equal(await runSlaCheck(new Date(created + 72 * HOUR)), 0, "idempotent");
    assert.equal(await Notification.countDocuments({ issueId: issue._id, type: "issue_escalated" }), 3);
  });

  test("skips issues with a staff response, non-Pending issues and stale backlogs", async () => {
    const answered = await createIssue(student.user, dept, { firstStaffResponseAt: new Date() });
    const legacyReply = await createIssue(student.user, dept, {
      replies: [{ authorId: member._id, authorName: "M", authorRole: "staff", message: "on it" }],
    });
    const inProgress = await createIssue(student.user, dept, { status: "In Progress" });
    const created = answered.createdAt.getTime();
    assert.equal(await runSlaCheck(new Date(created + 49 * HOUR)), 0);
    assert.equal(await runSlaCheck(new Date(created + (STALE_DAYS + 1) * 24 * HOUR)), 0);
    for (const i of [answered, legacyReply, inProgress]) assert.equal((await Issue.findById(i._id)).escalated, false);
  });

  test("department SLA hours and head override the defaults", async () => {
    await Department.updateOne({ _id: dept._id }, { $set: { slaHours: 2, head: head._id } });
    const issue = await createIssue(student.user, dept);
    const created = issue.createdAt.getTime();
    assert.equal(await runSlaCheck(new Date(created + 1 * HOUR)), 0);
    assert.equal(await runSlaCheck(new Date(created + 3 * HOUR)), 1);
    const recipients = (await Notification.find({ issueId: issue._id })).map((n) => String(n.userId));
    assert.ok(recipients.includes(String(head._id)));
    assert.ok(!recipients.includes(String(member._id)), "only the head, not every staff member");
  });

  test("a blocked head falls back to all active staff; the per-run cap is honoured", async () => {
    const blockedHead = await createUser({ role: "staff", department: dept._id, isBlocked: true });
    await Department.updateOne({ _id: dept._id }, { $set: { head: blockedHead._id } });
    const issues = [await createIssue(student.user, dept), await createIssue(student.user, dept), await createIssue(student.user, dept)];
    const now = new Date(issues[2].createdAt.getTime() + 49 * HOUR);
    assert.equal(await runSlaCheck(now, { limit: 2 }), 2);
    assert.equal(await runSlaCheck(now, { limit: 2 }), 1);
    const recipients = new Set((await Notification.find({ issueId: issues[0]._id })).map((n) => String(n.userId)));
    assert.ok(recipients.has(String(member._id)) && recipients.has(String(head._id)));
    assert.ok(!recipients.has(String(blockedHead._id)));
  });
});
