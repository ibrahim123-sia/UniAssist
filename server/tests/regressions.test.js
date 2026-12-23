// Regression tests for the bugs found in the 2026-12-08 end-to-end audit
// (UniAssist_Audit_Report.pdf). Each test is named after its finding id.
import { test, describe, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startApp, waitFor } from "./helpers/harness.js";
import { api, login, createDepartment, createIssue, createChat } from "./helpers/factories.js";
import { json } from "./helpers/fetchMock.js";
import Issue from "../models/Issue.js";
import User from "../models/User.js";
import Listing from "../models/Listing.js";
import ListingSource from "../models/ListingSource.js";
import Notification from "../models/Notification.js";
import UnansweredQuestion from "../models/UnansweredQuestion.js";
import AuditLog from "../models/AuditLog.js";
import { runDeadlineReminders } from "../services/listingAlerts.js";
import { answerListingQuery, detectListingQuery } from "../services/listingChat.js";
import { isPrivateUploadPath } from "../services/fileStore.js";

const { app, fetchMock } = await startApp();
const http = api(app);
const DAY = 24 * 3600 * 1000;
const HOUR = 3600 * 1000;

let dept, student, staff, admin;
before(async () => {
  dept = await createDepartment({ name: "Student Finance" });
  student = await login("student");
  staff = await login("staff", { department: dept._id });
  admin = await login("admin");
});
beforeEach(() => fetchMock.reset());

const listing = (fields) =>
  Listing.create({
    kind: "job",
    status: "published",
    publishedAt: new Date(),
    sourceUrl: `https://jobs.example.com/${Math.random().toString(36).slice(2)}`,
    ...fields,
  });

describe("listings", () => {
  test("B-01: a reminder run racing an un-save leaves no broken saved entry", async () => {
    const soon = new Date(Date.now() + DAY);
    const [a, b] = await Promise.all([listing({ title: "Closes soon A", deadline: soon }), listing({ title: "Closes soon B", deadline: soon })]);
    const { user, token } = await login("student");
    await User.updateOne({ _id: user._id }, { $set: { savedListings: [{ listing: a._id }, { listing: b._id }] } });

    // The student un-saves A while the job is between loading and writing.
    const create = Notification.create.bind(Notification);
    let once = false;
    Notification.create = async (...args) => {
      if (!once) {
        once = true;
        await User.updateOne({ _id: user._id }, { $pull: { savedListings: { listing: a._id } } });
      }
      return create(...args);
    };
    try {
      await runDeadlineReminders();
    } finally {
      Notification.create = create;
    }

    const saved = (await User.findById(user._id).lean()).savedListings;
    assert.equal(saved.length, 1);
    assert.equal(String(saved[0].listing), String(b._id), "no entry without a listing");
    const profile = await http.patch("/api/user/profile", { token }).send({ name: "Still Works" });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
  });

  test("B-02: overlapping syncs of one feed don't duplicate its postings", async () => {
    fetchMock.on("GET", /greenhouse/, () =>
      json({
        jobs: [
          { id: 101, title: "Software Engineer", absolute_url: "https://boards.example.com/101", location: { name: "Karachi, Pakistan" }, content: "" },
          { id: 102, title: "Data Analyst", absolute_url: "https://boards.example.com/102", location: { name: "Lahore, Pakistan" }, content: "" },
        ],
      })
    );
    const src = await ListingSource.create({ provider: "greenhouse", slug: "acme", name: "Acme", kind: "job", pakistanOnly: false });
    const sync = () => http.post(`/api/admin/listing-sources/${src._id}/sync`, { token: admin.token });
    const results = await Promise.all([sync(), sync(), http.post("/api/admin/listing-sources/sync", { token: admin.token })]);
    for (const r of results) assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await Listing.countDocuments({ "source.sourceId": src._id }), 2);
  });

  test("disconnecting a feed takes its listings off the student pages; reconnecting brings them back", async () => {
    fetchMock.on("GET", /greenhouse.*\/boards\/conn\//, () =>
      json({ jobs: [{ id: 201, title: "Backend Intern", absolute_url: "https://boards.example.com/201", location: { name: "Karachi, Pakistan" }, content: "" }] })
    );
    const src = await ListingSource.create({ provider: "greenhouse", slug: "conn", name: "Conn", kind: "job", autoPublish: true });
    await http.post(`/api/admin/listing-sources/${src._id}/sync`, { token: admin.token });
    const visible = async () =>
      (await http.get("/api/listings?kind=job&search=Backend%20Intern", { token: student.token })).body.listings?.length || 0;
    assert.equal(await visible(), 1);

    const off = await http.patch(`/api/admin/listing-sources/${src._id}`, { token: admin.token }).send({ enabled: false });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(off.body.hidden, 1);
    assert.equal(off.body.source.counts.hidden, 1);
    assert.equal(await visible(), 0, "a disconnected source's jobs are hidden");

    const on = await http.patch(`/api/admin/listing-sources/${src._id}`, { token: admin.token }).send({ enabled: true });
    assert.equal(on.body.restored, 1);
    assert.equal(await visible(), 1, "reconnecting restores them");
    const l = await Listing.findOne({ "source.sourceId": src._id }).lean();
    assert.equal(l.status, "published");
    assert.equal(l.source.pausedFrom, null);
  });

  test("a posting whose page is gone (404) isn't listed; an existing one is closed", async () => {
    fetchMock.on("GET", /greenhouse.*\/boards\/gone\//, () =>
      json({
        jobs: [
          { id: 301, title: "Live Role", absolute_url: "https://boards.example.com/301", location: { name: "Karachi, Pakistan" }, content: "" },
          { id: 302, title: "Removed Role", absolute_url: "https://boards.example.com/302", location: { name: "Karachi, Pakistan" }, content: "" },
        ],
      })
    );
    fetchMock.on("GET", /boards\.example\.com\/301/, () => new Response("<h1>Live Role</h1>", { status: 200 }));
    fetchMock.on("GET", /boards\.example\.com\/302/, () => new Response("Not found", { status: 404 }));
    const src = await ListingSource.create({ provider: "greenhouse", slug: "gone", name: "Gone Co", kind: "job", pakistanOnly: false });
    const res = await http.post(`/api/admin/listing-sources/${src._id}/sync`, { token: admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const titles = (await Listing.find({ "source.sourceId": src._id }).lean()).map((l) => l.title);
    assert.deepEqual(titles, ["Live Role"]);
  });

  test("an Erasmus programme whose website is dead links to the EU catalogue", async () => {
    const item = (id, title, link) =>
      `<item><title>${title}</title><atom:id>https://www.eacea.ec.europa.eu/node/${id}</atom:id><link>${link}</link><category domain="Studies">Computing</category></item>`;
    fetchMock.on("GET", /eacea\.ec\.europa\.eu\/node\/253\/rss_en/, () =>
      new Response(`<rss><channel>${item(1, "Alive Programme", "https://alive.example.eu/")}${item(2, "Dead Programme", "https://dead.example.eu/")}${item(3, "Erasmus Mundus Master in Nanoscience", "https://alive.example.eu/nano")}</channel></rss>`, { status: 200 })
    );
    fetchMock.on("GET", /alive\.example\.eu/, () => new Response("ok", { status: 200 }));
    // dead.example.eu has no handler: the request fails like an unreachable site.
    const src = await ListingSource.create({ provider: "erasmus", slug: "erasmus-test", name: "Erasmus", kind: "scholarship", pakistanOnly: false, keywords: [] });
    const res = await http.post(`/api/admin/listing-sources/${src._id}/sync`, { token: admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const byTitle = Object.fromEntries((await Listing.find({ "source.sourceId": src._id }).lean()).map((l) => [l.title, l]));
    assert.equal(byTitle["Erasmus Mundus: Alive Programme"].sourceUrl, "https://alive.example.eu/");
    assert.match(byTitle["Erasmus Mundus: Dead Programme"].sourceUrl, /erasmus-mundus-catalogue_en#dead-programme$/);
    assert.equal(byTitle["Erasmus Mundus: Dead Programme"].applyUrl, byTitle["Erasmus Mundus: Dead Programme"].sourceUrl);
    // A name that already starts with "Erasmus Mundus" isn't prefixed twice.
    assert.ok(byTitle["Erasmus Mundus Master in Nanoscience"]);
  });

  test("an iCal feed adds upcoming events", async () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT", "UID:ev-1", "SUMMARY:Robotics Expo", "DTSTART:20991201T090000Z", "DTEND:20991201T170000Z",
      "LOCATION:MAJU Main Hall", "URL:https://events.example.com/expo", "END:VEVENT",
      "BEGIN:VEVENT", "UID:ev-old", "SUMMARY:Old Talk", "DTSTART:20200101T090000Z", "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    fetchMock.on("GET", /events\.example\.com\/cal\.ics/, () => new Response(ics, { status: 200, headers: { "content-type": "text/calendar" } }));
    const res = await http
      .post("/api/admin/listing-sources", { token: admin.token })
      .send({ provider: "ical", url: "https://events.example.com/cal.ics", name: "MAJU events" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.source.kind, "event");
    const events = await Listing.find({ "source.sourceId": res.body.source._id }).lean();
    assert.equal(events.length, 1, "past events are skipped");
    assert.equal(events[0].kind, "event");
    assert.equal(events[0].location, "MAJU Main Hall");
    assert.equal(new Date(events[0].eventDate).toISOString(), "2099-12-01T09:00:00.000Z");
  });

  test("B-05: open-ended listings come after the soonest deadlines", async () => {
    const tag = `Sort${Date.now()}`;
    await listing({ title: `${tag} open-ended`, kind: "scholarship", scholarshipType: "bs_funding", deadline: null });
    await listing({ title: `${tag} in 30 days`, kind: "scholarship", scholarshipType: "bs_funding", deadline: new Date(Date.now() + 30 * DAY) });
    await listing({ title: `${tag} in 2 days`, kind: "scholarship", scholarshipType: "bs_funding", deadline: new Date(Date.now() + 2 * DAY) });
    const res = await http.get(`/api/listings?kind=scholarship&scholarshipType=bs_funding&search=${tag}`, { token: student.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(
      res.body.listings.map((l) => l.title),
      [`${tag} in 2 days`, `${tag} in 30 days`, `${tag} open-ended`]
    );

    // The chatbot's job answer: a dated job is not crowded out by open-ended ones.
    for (let i = 0; i < 6; i++) await listing({ title: `Open-ended job ${i}`, deadline: null });
    await listing({ title: "Job closing in 2 days", deadline: new Date(Date.now() + 2 * DAY) });
    const q = detectListingQuery("show me jobs");
    assert.ok(q, "detected as a listing question");
    const { listings } = await answerListingQuery(student.user, q);
    const titles = listings.map((l) => l.title);
    assert.ok(titles.includes("Job closing in 2 days"), titles.join(", "));
    const lastDated = Math.max(...listings.map((l, i) => (l.deadline ? i : -1)));
    const firstOpen = listings.findIndex((l) => !l.deadline);
    assert.ok(firstOpen === -1 || firstOpen > lastDated, "dated jobs first");
  });

  test("B-06: an event time without a zone is Pakistan time", async () => {
    const res = await http.post("/api/admin/listings", { token: admin.token }).send({
      kind: "event",
      title: "Career fair",
      sourceUrl: "https://events.example.com/fair",
      eventDate: "2026-12-20T10:00",
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(new Date(res.body.listing.eventDate).toISOString(), "2026-12-20T05:00:00.000Z");
  });

  test("DATA-01: deleting a listing removes it from saved lists", async () => {
    const l = await listing({ title: "Soon deleted" });
    const { user, token } = await login("student");
    assert.equal((await http.post(`/api/listings/${l._id}/save`, { token })).status, 200);
    assert.equal((await http.delete(`/api/admin/listings/${l._id}`, { token: admin.token })).status, 200);
    assert.equal((await User.findById(user._id).lean()).savedListings.length, 0);
  });
});

describe("issues", () => {
  test("B-03: resolution time stays put when the student rates later", async () => {
    const s = await login("student");
    const issue = await createIssue(s.user, dept);
    const created = new Date(Date.now() - 20 * DAY);
    await Issue.collection.updateOne({ _id: issue._id }, { $set: { createdAt: created, updatedAt: created } });
    const resolve = await http.patch(`/api/issue/department/${issue._id}/status`, { token: staff.token }).send({ status: "Resolved" });
    assert.equal(resolve.status, 200, JSON.stringify(resolve.body));
    const resolvedAt = new Date(created.getTime() + 2 * HOUR);
    await Issue.collection.updateOne({ _id: issue._id }, { $set: { resolvedAt } });

    assert.equal((await http.post(`/api/issue/${issue._id}/feedback`, { token: s.token }).send({ rating: 5 })).status, 200);
    const fresh = await Issue.findById(issue._id);
    assert.equal(fresh.resolvedAt.getTime(), resolvedAt.getTime(), "rating doesn't move resolvedAt");
  });

  test("B-03: resolvedAt is set on Resolved/Closed and cleared on reopen", async () => {
    const issue = await createIssue(student.user, dept);
    const set = (status) => http.patch(`/api/issue/department/${issue._id}/status`, { token: staff.token }).send({ status });
    await set("Resolved");
    assert.ok((await Issue.findById(issue._id)).resolvedAt);
    await set("In Progress");
    assert.equal((await Issue.findById(issue._id)).resolvedAt, null);
  });

  test("B-04: deactivating a staff member returns their open issues to the queue", async () => {
    const leaving = await login("staff", { department: dept._id });
    const open = await createIssue(student.user, dept, { status: "In Progress", assignedTo: leaving.user._id });
    const done = await createIssue(student.user, dept, { status: "Resolved", assignedTo: leaving.user._id });
    assert.equal((await http.delete(`/api/admin/staff/${leaving.user._id}`, { token: admin.token })).status, 200);
    assert.equal((await Issue.findById(open._id)).assignedTo, null);
    assert.equal(String((await Issue.findById(done._id)).assignedTo), String(leaving.user._id), "history kept");
  });

  test("F-01: the rejection reason reaches the student's in-app notification", async () => {
    const s = await login("student");
    const issue = await createIssue(s.user, dept);
    const res = await http
      .patch(`/api/issue/department/${issue._id}/status`, { token: staff.token })
      .send({ status: "Rejected", reason: "Duplicate of complaint #12" });
    assert.equal(res.status, 200);
    const note = await waitFor(() => Notification.findOne({ userId: s.user._id, issueId: issue._id }));
    assert.match(note.message, /Duplicate of complaint #12/);
  });

  test("F-07: no student replies on a closed issue", async () => {
    const issue = await createIssue(student.user, dept, { status: "Closed" });
    const res = await http.post(`/api/issue/${issue._id}/reply`, { token: student.token }).send({ message: "Hello?" });
    assert.equal(res.status, 400);
    assert.equal((await Issue.findById(issue._id)).replies.length, 0);
  });
});

describe("chat + questions", () => {
  test("B-07: a double-submitted thumbs-down files the question once", async () => {
    const s = await login("student");
    const chat = await createChat(s.user, {
      messages: [{ role: "user", content: "When is the convocation this year?", timestamp: Date.now() }, { role: "assistant", content: "Not sure.", timestamp: Date.now() }],
    });
    const down = () => http.post("/api/question/feedback", { token: s.token }).send({ chatId: String(chat._id), index: 1, rating: "down" });
    const [a, b] = await Promise.all([down(), down()]);
    assert.deepEqual([a.status, b.status], [200, 200]);
    assert.equal(await UnansweredQuestion.countDocuments({ askedBy: s.user._id }), 1);
  });

  test("B-09: chat deleted while the bot answers → 404, not 500", async () => {
    const chat = await createChat(student.user);
    fetchMock.on("POST", "/ask", async () => {
      await chat.constructor.deleteOne({ _id: chat._id });
      return json({ answer: "Library opens at 8.", answered: true, flagged: false, sources: [] });
    });
    const res = await http.post("/api/message/text", { token: student.token }).send({ chatId: String(chat._id), prompt: "Library timings?" });
    assert.equal(res.status, 404, JSON.stringify(res.body));
  });

  test("F-06: a question group lists its representative first", async () => {
    const asker = await login("student");
    const dislike = async (q) => {
      const chat = await createChat(asker.user, { messages: [{ role: "user", content: q, timestamp: Date.now() }, { role: "assistant", content: "Not sure.", timestamp: Date.now() }] });
      const r = await http.post("/api/question/feedback", { token: asker.token }).send({ chatId: String(chat._id), index: 1, rating: "down" });
      return { _id: r.body.questionId };
    };
    const older = await dislike("What is the fee structure for BSCS?");
    await dislike("fees??");
    fetchMock.on("POST", "/questions/cluster", (c) =>
      json({ clusters: [{ ids: c.json.items.map((i) => i.id), representativeId: String(older._id) }] })
    );
    const res = await http.get("/api/admin/questions/groups", { token: admin.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const group = res.body.groups.find((g) => g.ids.map(String).includes(String(older._id)));
    assert.equal(String(group.ids[0]), String(older._id));
  });
});

describe("admin + security", () => {
  test("S-09 / B-08: creating staff returns no password hash; same-name requests both succeed", async () => {
    const make = () => http.post("/api/admin/staff", { token: admin.token }).send({ name: "Ayesha Khan", departmentId: String(dept._id) });
    const [a, b] = await Promise.all([make(), make()]);
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.equal(b.status, 201, JSON.stringify(b.body));
    assert.notEqual(a.body.user.email, b.body.user.email);
    assert.equal(a.body.user.password, undefined);
    assert.ok(a.body.credentials.password, "the one-time plain password is still shown");
  });

  test("F-05: audit log names what was changed", async () => {
    const res = await http.post("/api/admin/staff", { token: admin.token }).send({ name: "Audit Target", departmentId: String(dept._id) });
    assert.equal(res.status, 201);
    const entry = await waitFor(() => AuditLog.findOne({ targetId: String(res.body.user._id) }));
    assert.equal(entry.targetType, "staff");
  });

  test("S-04: change-password is rate limited", async () => {
    const { token } = await login("student");
    let last;
    for (let i = 0; i < 6; i++) {
      last = await http.post("/api/user/change-password", { token }).send({ currentPassword: "wrong-guess", newPassword: "new-pass-1" });
    }
    assert.equal(last.status, 429);
  });

  test("S-05: a colon in an upload path never reaches the public file handler", () => {
    assert.equal(isPrivateUploadPath("/issues::$INDEX_ALLOCATION/a.png"), true);
    assert.equal(isPrivateUploadPath("/avatars/a.png"), false);
  });

  test("S-06: an upload whose bytes don't match its declared type is refused", async () => {
    const res = await http
      .post("/api/issue", { token: student.token })
      .field("title", "Fake image")
      .field("description", "Has an HTML file named as a PNG.")
      .field("departmentId", String(dept._id))
      .attach("attachments", Buffer.from("<html><script>alert(1)</script>"), { filename: "x.png", contentType: "image/png" });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /doesn't match/);
  });
});
