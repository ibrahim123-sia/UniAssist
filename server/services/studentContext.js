import Issue from "../models/Issue.js";
import Application from "../models/Application.js";
import Listing from "../models/Listing.js";
import { detectListingQuery } from "./listingChat.js";

// What the chatbot knows about the signed-in student: their account, career
// profile, applications and issues. Questions about themselves ("who am I",
// "meri applications ka status") are answered from this instead of the
// university knowledge base; every other question gets a short version, so
// "fees for my program" knows the program.

const MAX_ISSUES = 10;
const MAX_APPLICATIONS = 10;
const MAX_SAVED = 10;
// The AI service rejects a longer profile (MAX_PROFILE_CHARS in python/api.py).
const MAX_PROFILE_CHARS = 8000;

// Questions that are clearly about the student's own account or records
// (English + Roman Urdu).
const SELF_RE = new RegExp(
  [
    String.raw`\bwho\s+am\s+i\b`,
    String.raw`^\W*who\s+i\s+am\W*$`,
    String.raw`\babout\s+me\b`,
    String.raw`\b(?:know|tell)\b.*\babout\s+(?:me|myself)\b`,
    String.raw`\bmy\s+(?:\w+\s+)?applications?\b`,
    String.raw`\bmy\s+(?:name|email|e-mail|profile|details|info|information|roll\s*(?:no|number|#)?|cgpa|gpa|skills?|interests?|cv|resume|account|issues?|complaints?|requests?|tickets?|career\s+profile|saved(?:\s+\w+)?|bookmarks?|reminders?)\b`,
    String.raw`\b(?:what|which)\b.*\bi\s+(?:have\s+)?saved\b`,
    String.raw`\b(?:main|mein|mai|me)\s+(?:kaun|kon)\s+(?:hoon|hun|hu|hon)\b`,
    String.raw`\bmujhe\s+(?:jante|jaante|janta|jaanta)\b`,
    String.raw`\bmer[aeiy]\s+(?:naam|name|email|roll|cgpa|gpa|profile|details|maloomat|info|skills?|account|applications?|issues?|complaints?|requests?|saved|bare|baare)\b`,
  ].join("|"),
  "i"
);

// "My program / semester / batch" alone ("what is my program?") is about the
// student; with a university topic ("fee for my program") it's a knowledge
// base question that only needs the program from the profile.
const WEAK_SELF_RE = /\b(?:my|mera|meri|mere)\s+(?:program(?:me)?|degree|semester|session|batch|department)\b/i;
const UNIVERSITY_TOPIC_RE =
  /\b(?:fees?|fee\s+structure|tuition|credit|courses?|subjects?|syllabus|outline|timetable|time\s*table|schedule|exams?|result|admission|scholarships?|deadline|faculty|teachers?|hod|hostel|transport|library|semester\s+break|holidays?|convocation|kab|when|where|kahan)\b/i;

// Asking about their own applications or saved listings, even when a
// job/scholarship word is in the sentence ("my saved jobs" is not a search).
const APPLICATION_RE = /\bapplications?\b|\bapplied\b|\bsaved\b|\bbookmark/i;

/** Is this a question about the student themself (not the university)? */
export function isAboutStudent(text) {
  const s = String(text || "");
  if (!s.trim() || s.length > 300) return false;
  const self = SELF_RE.test(s) || (WEAK_SELF_RE.test(s) && !UNIVERSITY_TOPIC_RE.test(s));
  if (!self) return false;
  // "Jobs that match my profile" is a job search, answered with listings.
  if (detectListingQuery(s) && !APPLICATION_RE.test(s)) return false;
  return true;
}

// Dates as "17 Dec 2026" (Pakistan time); a deadline is a calendar date in UTC.
const PK = "Asia/Karachi";
const fmt = (d, opts) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...opts }).format(new Date(d)) : null);
const day = (d) => fmt(d, { timeZone: PK });
const dayTime = (d) => fmt(d, { timeZone: PK, hour: "numeric", minute: "2-digit", hour12: true });
const utcDay = (d) => fmt(d, { timeZone: "UTC" });
const list = (arr) => (arr?.length ? arr.join(", ") : null);
const line = (label, value) => (value === null || value === undefined || value === "" ? null : `${label}: ${value}`);

/** The student's issues, applications and saved listings, newest first. */
export async function loadStudentRecords(user) {
  const savedIds = [...(user.savedListings || [])]
    .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))
    .slice(0, MAX_SAVED)
    .map((s) => s.listing);
  const [issues, applications, saved] = await Promise.all([
    Issue.find({ studentId: user._id })
      .sort({ updatedAt: -1 })
      .limit(MAX_ISSUES)
      .populate("department", "name code")
      .select("title status category department replies rejectionReason createdAt updatedAt")
      .lean(),
    Application.find({ userId: user._id })
      .sort({ updatedAt: -1 })
      .limit(MAX_APPLICATIONS)
      .select("snapshot status appliedAt interviewAt updatedAt")
      .lean(),
    savedIds.length
      ? Listing.find({ _id: { $in: savedIds }, status: "published" })
          .select("kind title organization deadline eventDate")
          .lean()
      : [],
  ]);
  return { issues, applications, saved };
}

const studentLines = (user) => {
  const p = user.careerProfile || {};
  return [
    line("Name", user.name),
    line("Email", user.email),
    line("Role", "Student"),
    line("Program", user.program),
    line("Roll number", user.rollNumber),
    line("Session", user.session ? String(user.session).toUpperCase() : null),
    line("Admission year", user.admissionYear),
    line("Semester", p.semester),
  ].filter(Boolean);
};

/**
 * The text block sent to the AI service. `records` (from loadStudentRecords)
 * adds the career profile, issues and applications; without it only the
 * basics go (for questions that aren't about the student).
 */
export function studentProfileText(user, records = null) {
  if (!user || user.role !== "student") return null;
  const lines = studentLines(user);
  if (!records) return lines.join("\n");

  const p = user.careerProfile || {};
  const career = [
    line("CGPA (out of 4)", p.cgpa),
    line("Skills", list([...new Set([...(p.skills || []), ...(p.cvSkills || [])])])),
    line("Interests", list(p.interests)),
    line("Preferred cities", list(p.preferredCities)),
    line("Looking for", list(p.jobTypes)),
    line("Work experience (years)", p.workExperienceYears),
    line("English test", p.englishTest ? `${p.englishTest}${p.englishScore != null ? ` ${p.englishScore}` : ""}` : null),
    line("CV uploaded", p.cvFileName ? "yes" : null),
    p.planningMsAbroad
      ? line("Planning a Master's abroad", [p.msField, list(p.targetCountries)].filter(Boolean).join(" in ") || "yes")
      : null,
  ].filter(Boolean);

  const issues = records.issues.map((i) => {
    const lastStaff = [...(i.replies || [])].reverse().find((r) => r.authorRole && r.authorRole !== "student");
    return [
      `- "${i.title}"`,
      i.department?.name ? `to ${i.department.name}` : null,
      `status ${i.status}`,
      `sent ${day(i.createdAt)}`,
      `updated ${day(i.updatedAt)}`,
      `${(i.replies || []).length} replies`,
      i.status === "Rejected" && i.rejectionReason ? `reason: ${i.rejectionReason}` : null,
      lastStaff ? `latest staff reply: "${String(lastStaff.message).slice(0, 160)}"` : null,
    ].filter(Boolean).join(", ");
  });

  const applications = records.applications.map((a) =>
    [
      `- ${a.snapshot?.title || "A listing"}`,
      a.snapshot?.organization ? `at ${a.snapshot.organization}` : null,
      a.snapshot?.kind ? `(${a.snapshot.kind})` : null,
      `status ${a.status}`,
      a.appliedAt ? `applied ${day(a.appliedAt)}` : null,
      a.interviewAt ? `interview ${dayTime(a.interviewAt)}` : null,
      a.snapshot?.deadline ? `deadline ${utcDay(a.snapshot.deadline)}` : null,
    ].filter(Boolean).join(", ")
  );

  const saved = (records.saved || []).map((l) =>
    [
      `- ${l.title}`,
      l.organization ? `(${l.organization})` : null,
      `[${l.kind}]`,
      l.kind === "event" && l.eventDate ? `on ${utcDay(l.eventDate)}` : l.deadline ? `deadline ${utcDay(l.deadline)}` : null,
    ].filter(Boolean).join(" ")
  );

  return [
    "ACCOUNT",
    ...lines,
    "",
    "CAREER PROFILE",
    ...(career.length ? career : ["Not filled in yet."]),
    "",
    `ISSUES SENT TO UNIVERSITY DEPARTMENTS (latest ${MAX_ISSUES})`,
    ...(issues.length ? issues : ["None."]),
    "",
    `TRACKED JOB / SCHOLARSHIP APPLICATIONS (latest ${MAX_APPLICATIONS})`,
    ...(applications.length ? applications : ["None."]),
    "",
    `SAVED JOBS / SCHOLARSHIPS / EVENTS (reminders on, latest ${MAX_SAVED})`,
    ...(saved.length ? saved : ["None."]),
    "",
    `Today: ${day(new Date())}`,
  ].join("\n").slice(0, MAX_PROFILE_CHARS);
}

/** A plain summary used when the AI service can't answer. */
export function studentSummaryReply(user, records) {
  const open = records.issues.filter((i) => !["Resolved", "Closed", "Rejected"].includes(i.status));
  const parts = [
    `You're ${user.name}${user.program ? `, a ${user.program} student` : ""}${user.rollNumber ? ` (roll number ${user.rollNumber})` : ""}.`,
    `Your account email is ${user.email}.`,
    records.issues.length
      ? `You've sent ${records.issues.length} issue${records.issues.length === 1 ? "" : "s"} to the university; ${open.length} still open${open.length ? `: ${open.map((i) => `"${i.title}" (${i.status})`).join(", ")}` : ""}.`
      : "You haven't sent any issues to the university yet.",
    records.applications.length
      ? `You're tracking ${records.applications.length} application${records.applications.length === 1 ? "" : "s"}: ${records.applications
          .slice(0, 5)
          .map((a) => `${a.snapshot?.title || "a listing"} (${a.status})`)
          .join(", ")}.`
      : "You aren't tracking any job or scholarship applications yet.",
    "Your full details are on your Profile, Career profile, My issues and My applications pages.",
  ];
  return parts.join(" ");
}
