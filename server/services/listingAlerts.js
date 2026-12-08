// Student alerts for jobs, scholarships and events:
//   - deadline reminders for what a student saved (3 days before a deadline,
//     1 day before an event),
//   - "new matches for you" when listings published since the last check
//     score well against the student's career profile.

import Listing from "../models/Listing.js";
import Application from "../models/Application.js";
import User from "../models/User.js";
import { notify } from "./notify.js";
import { personalize, hasCareerProfile } from "./personalize.js";
import { thinkingOfMs } from "../controllers/opportunityController.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEADLINE_DAYS = 3;
const EVENT_DAYS = 1;
const MATCH_THRESHOLD = 70;
const MAX_MATCH_STUDENTS = 1000;

const pageFor = (kind) => ({ job: "/jobs", scholarship: "/scholarships", event: "/events" })[kind] || "/jobs";
const dayLabel = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const emailsOn = () => process.env.LISTING_REMINDER_EMAILS !== "false";

// → number of reminders sent
export async function runDeadlineReminders(now = new Date()) {
  const users = await User.find({ role: "student", isBlocked: { $ne: true }, "savedListings.0": { $exists: true } }).select(
    "name email savedListings"
  );
  let sent = 0;
  for (const user of users) {
    const ids = user.savedListings.map((s) => s.listing);
    const listings = await Listing.find({ _id: { $in: ids }, status: "published" }).select("kind title organization deadline eventDate");
    const byId = new Map(listings.map((l) => [String(l._id), l]));
    for (const saved of user.savedListings) {
      const l = byId.get(String(saved.listing));
      if (!l) continue;
      const isEvent = l.kind === "event";
      const when = isEvent ? l.eventDate : l.deadline;
      if (!when) continue;
      const msLeft = when.getTime() + (isEvent ? 0 : DAY_MS - 1) - now.getTime();
      const windowMs = (isEvent ? EVENT_DAYS : DEADLINE_DAYS) * DAY_MS;
      if (msLeft < 0 || msLeft > windowMs) continue;
      // One reminder per saved item per date (a moved deadline re-arms it).
      if (saved.remindedAt && saved.remindedAt.getTime() > when.getTime() - windowMs - DAY_MS) continue;
      const message = isEvent
        ? `Reminder: "${l.title}" is on ${dayLabel(when)}.`
        : `Reminder: "${l.title}"${l.organization ? ` (${l.organization})` : ""} closes on ${dayLabel(when)}. Don't miss it.`;
      await notify(user, {
        type: "listing_deadline",
        message,
        link: `${pageFor(l.kind)}?id=${l._id}`,
        emailSubject: isEvent ? `Tomorrow: ${l.title}` : `Deadline soon: ${l.title}`,
        emailHeading: isEvent ? "An event you saved is coming up" : "A deadline you saved is coming up",
        emailBody: message,
        sendEmail: emailsOn(),
      });
      // Matched by listing, not array index: the student may un-save while we run.
      await User.updateOne(
        { _id: user._id, "savedListings.listing": saved.listing },
        { $set: { "savedListings.$.remindedAt": now } }
      );
      sent++;
    }
  }
  return sent;
}

// → number of students notified
export async function runMatchAlerts(now = new Date()) {
  const since = new Date(now.getTime() - 7 * DAY_MS);
  const fresh = await Listing.find({ status: "published", publishedAt: { $gte: since } })
    .select({ createdBy: 0, extractedBy: 0, __v: 0, submittedBy: 0 })
    .limit(200);
  if (!fresh.length) return 0;

  const students = await User.find({ role: "student", isBlocked: { $ne: true }, careerProfile: { $exists: true } }).limit(MAX_MATCH_STUDENTS);
  let notified = 0;
  for (const student of students) {
    if (!hasCareerProfile(student)) continue;
    const checkedAt = student.matchAlertsCheckedAt || student.careerProfile?.updatedAt || since;
    const visible = fresh.filter(
      (l) =>
        l.publishedAt > checkedAt &&
        (l.kind === "event" || !l.programs?.length || l.programs.includes(student.program)) &&
        (l.scholarshipType !== "ms_abroad" || thinkingOfMs(student)) &&
        (l.kind === "event" ? (l.eventDate || 0) >= now - DAY_MS : !l.deadline || l.deadline >= now - DAY_MS)
    );
    if (visible.length) {
      const scored = (await personalize(student, visible))
        .filter((l) => (l.match?.score ?? 0) >= MATCH_THRESHOLD)
        .sort((a, b) => b.match.score - a.match.score);
      if (scored.length) {
        const top = scored.slice(0, 3);
        const names = top.map((l) => `"${l.title}"`).join(", ");
        const message =
          scored.length === 1
            ? `New for you (${top[0].match.score}% match): ${names}.`
            : `${scored.length} new opportunities match your profile, e.g. ${names}.`;
        await notify(student, {
          type: "listing_match",
          message,
          link: `${pageFor(top[0].kind)}?id=${top[0]._id}`,
          sendEmail: false,
        });
        notified++;
      }
    }
    await User.updateOne({ _id: student._id }, { $set: { matchAlertsCheckedAt: now } });
  }
  return notified;
}

// Application tracker reminders: "follow up?" when followUpAt arrives, and
// the day before an interview (with a nudge to practise). → number sent
export async function runApplicationReminders(now = new Date()) {
  let sent = 0;
  const due = await Application.find({
    $or: [
      // Skip ones already reminded for this date, so old rows can't fill the limit.
      { followUpAt: { $ne: null, $lte: now }, status: "applied", $expr: { $ne: ["$remindedFollowUpFor", "$followUpAt"] } },
      { interviewAt: { $ne: null, $gt: now, $lte: new Date(now.getTime() + DAY_MS) }, status: { $in: ["applied", "interview"] }, $expr: { $ne: ["$remindedInterviewFor", "$interviewAt"] } },
    ],
  }).limit(500);
  for (const app of due) {
    const user = await User.findById(app.userId).select("name email role isBlocked");
    if (!user || user.isBlocked) continue;
    const what = `"${app.snapshot?.title || "your application"}"${app.snapshot?.organization ? ` (${app.snapshot.organization})` : ""}`;
    const page = app.snapshot?.kind === "scholarship" ? "/scholarships" : "/jobs";
    if (app.interviewAt && app.interviewAt > now && app.interviewAt - now <= DAY_MS && String(app.remindedInterviewFor) !== String(app.interviewAt)) {
      const message = `Interview tomorrow for ${what}. Practise with the Career Assistant's mock interview before you go.`;
      await notify(user, {
        type: "application_reminder",
        message,
        link: `${page}?id=${app.listingId}&assistant=interview`,
        emailSubject: `Interview tomorrow: ${app.snapshot?.title || ""}`,
        emailHeading: "Your interview is tomorrow",
        emailBody: message,
        sendEmail: emailsOn(),
      });
      app.remindedInterviewFor = app.interviewAt;
      sent++;
    }
    if (app.status === "applied" && app.followUpAt && app.followUpAt <= now && String(app.remindedFollowUpFor) !== String(app.followUpAt)) {
      await notify(user, {
        type: "application_reminder",
        message: `Heard back about ${what}? Update its status in My Applications, or send a short follow-up email.`,
        link: "/applications",
        sendEmail: false,
      });
      app.remindedFollowUpFor = app.followUpAt;
      sent++;
    }
    await app.save();
  }
  return sent;
}
