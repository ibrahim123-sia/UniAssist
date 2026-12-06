import mongoose from "mongoose";
import Listing from "../models/Listing.js";
import User from "../models/User.js";
import { personalize, hasCareerProfile } from "../services/personalize.js";
import { buildMsPlan, profileCompleteness, profileSkills } from "../services/listingInsights.js";
import { careerAssist } from "../services/pythonClient.js";
import { searchLiveJobs, liveProviders } from "../services/liveJobs.js";

// Student-side extras on top of the jobs / scholarships / events feeds:
// saving, recommendations, the MS-abroad plan, AI help to apply, calendar
// files and the live search on outside job sites.

const PUBLIC_PROJECTION = { createdBy: 0, extractedBy: 0, __v: 0, submittedBy: 0, source: 0 };
const MAX_SAVED = 200;

const startOfToday = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

// Same rule as the feeds: a student sees jobs/scholarships for their
// program or for everyone.
const programClause = (user) =>
  user?.role === "student" && user.program
    ? { $or: [{ programs: { $exists: false } }, { programs: { $size: 0 } }, { programs: user.program }] }
    : {};

const openClause = (kind) =>
  kind === "event"
    ? { $or: [{ eventEndDate: { $gte: startOfToday() } }, { eventEndDate: null, eventDate: { $gte: startOfToday() } }] }
    : { $or: [{ deadline: null }, { deadline: { $gte: startOfToday() } }] };

const findVisible = (user, id) =>
  mongoose.isValidObjectId(id)
    ? Listing.findOne({ _id: id, status: "published", ...programClause(user) })
    : null;

const studentOnly = (req, res) => {
  if (req.user?.role === "student") return true;
  res.status(403).json({ success: false, message: "This is for students" });
  return false;
};

// POST /api/listings/:id/save
export const saveListing = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const listing = await findVisible(req.user, req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    if ((req.user.savedListings || []).length >= MAX_SAVED) {
      return res.status(400).json({ success: false, message: `You can save up to ${MAX_SAVED} items` });
    }
    await User.updateOne(
      { _id: req.user._id, "savedListings.listing": { $ne: listing._id } },
      { $push: { savedListings: { listing: listing._id, savedAt: new Date() } } }
    );
    res.json({ success: true, saved: true });
  } catch (error) {
    console.error("saveListing error:", error);
    res.status(500).json({ success: false, message: "Failed to save" });
  }
};

// DELETE /api/listings/:id/save
export const unsaveListing = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    if (!mongoose.isValidObjectId(req.params.id)) return res.json({ success: true, saved: false });
    await User.updateOne({ _id: req.user._id }, { $pull: { savedListings: { listing: req.params.id } } });
    res.json({ success: true, saved: false });
  } catch (error) {
    console.error("unsaveListing error:", error);
    res.status(500).json({ success: false, message: "Failed to remove" });
  }
};

// GET /api/listings/recommended?kind=job|scholarship|event&limit=4
// Best matches still open. Without a career profile → { needsProfile: true }.
export const recommendedListings = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const completeness = profileCompleteness(req.user.careerProfile || {});
    if (!hasCareerProfile(req.user)) {
      return res.json({ success: true, needsProfile: true, completeness, listings: [] });
    }
    const kinds = ["job", "scholarship", "event"].includes(req.query.kind) ? [req.query.kind] : ["job", "scholarship", "event"];
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 4, 1), 12);
    const candidates = (
      await Promise.all(
        kinds.map((kind) =>
          Listing.find({ status: "published", kind, ...(kind === "event" ? {} : programClause(req.user)), $and: [openClause(kind)] })
            .select(PUBLIC_PROJECTION)
            .sort({ publishedAt: -1 })
            .limit(150)
        )
      )
    ).flat();
    const scored = (await personalize(req.user, candidates))
      .filter((l) => (l.match?.score ?? 0) >= 40 && (l.scholarshipType !== "ms_abroad" || thinkingOfMs(req.user)))
      .sort((a, b) => b.match.score - a.match.score);
    // With all kinds asked for, take the best of each kind in turn so one
    // kind (often scholarships) can't fill every slot.
    let picked = scored.slice(0, limit);
    if (kinds.length > 1) {
      const byKind = Object.fromEntries(kinds.map((k) => [k, scored.filter((l) => l.kind === k)]));
      picked = [];
      for (let round = 0; picked.length < limit && round < limit; round++) {
        for (const k of kinds) {
          if (picked.length < limit && byKind[k][round]) picked.push(byKind[k][round]);
        }
      }
      picked.sort((a, b) => b.match.score - a.match.score);
    }
    res.json({ success: true, needsProfile: false, completeness, listings: picked });
  } catch (error) {
    console.error("recommendedListings error:", error);
    res.status(500).json({ success: false, message: "Failed to load recommendations" });
  }
};

// MS-abroad scholarships are pushed (recommendations, alerts) only to
// students planning a Master's or in their final year.
export const thinkingOfMs = (user) => Boolean(user?.careerProfile?.planningMsAbroad || (user?.careerProfile?.semester ?? 0) >= 7);

const MASTERS_RE = /master|\bms\b|\bmsc\b|\bmphil\b|postgraduate/i;

// GET /api/listings/ms-plan — the MS-abroad plan: open/recurring Master's
// scholarships with their next window, eligibility and steps.
export const msPlan = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const scholarships = await Listing.find({
      status: "published",
      kind: "scholarship",
      ...programClause(req.user),
      $and: [{ $or: [{ deadline: null }, { deadline: { $gte: startOfToday() } }, { cycleCloses: { $ne: null } }] }],
    })
      .select(PUBLIC_PROJECTION)
      .limit(300)
      .lean();
    const masters = scholarships.filter((l) =>
      l.scholarshipType ? l.scholarshipType === "ms_abroad" : MASTERS_RE.test(`${l.degreeLevel || ""} ${l.title || ""}`)
    );
    const p = req.user.careerProfile || {};
    res.json({
      success: true,
      planning: Boolean(p.planningMsAbroad),
      semester: p.semester ?? null,
      completeness: profileCompleteness(p),
      items: buildMsPlan(req.user, await personalize(req.user, masters)),
    });
  } catch (error) {
    console.error("msPlan error:", error);
    res.status(500).json({ success: false, message: "Failed to build your plan" });
  }
};

const ASSIST_TASKS = {
  job: ["cover_letter", "cv_tips", "checklist"],
  scholarship: ["sop", "cv_tips", "checklist"],
  event: [],
};

// POST /api/listings/:id/assist { task, language }
export const assistListing = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const { task, language } = req.body || {};
    const listing = await findVisible(req.user, req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    if (!ASSIST_TASKS[listing.kind]?.includes(task)) {
      return res.status(400).json({ success: false, message: `task must be one of: ${ASSIST_TASKS[listing.kind].join(", ") || "none"}` });
    }
    const me = await User.findById(req.user._id).select("+careerProfile.cvText");
    const p = me.careerProfile || {};
    const profile = {
      name: me.name,
      program: me.program,
      semester: p.semester,
      cgpa: p.cgpa,
      skills: profileSkills(p).join(", "),
      interests: (p.interests || []).join(", "),
      englishTest: p.englishTest ? `${p.englishTest} ${p.englishScore ?? "(planned)"}` : null,
      workExperienceYears: p.workExperienceYears,
      msField: p.msField,
      cvExcerpt: p.cvText ? p.cvText.slice(0, 3000) : null,
    };
    const l = listing.toObject();
    const text = await careerAssist({
      task,
      language: language === "roman_urdu" ? "roman_urdu" : "english",
      profile,
      listing: {
        kind: l.kind,
        title: l.title,
        organization: l.organization,
        location: l.location,
        deadline: l.deadline ? l.deadline.toISOString().slice(0, 10) : null,
        employmentType: l.employmentType,
        degreeLevel: l.degreeLevel,
        fundingType: l.fundingType,
        country: l.country,
        skills: (l.skills || []).join(", "),
        description: l.description,
        requirements: l.requirements,
        eligibility: l.eligibility,
      },
    });
    res.json({ success: true, task, text });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    console.error("assistListing error:", error);
    res.status(500).json({ success: false, message: "Failed to get help for this listing" });
  }
};

// --- calendar (.ics) ---------------------------------------------------------

const icsEscape = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDay = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
const icsStamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const hasClock = (d) => d.getUTCHours() || d.getUTCMinutes();
const nextDay = (d) => new Date(d.getTime() + 24 * 60 * 60 * 1000);
// RFC 5545: lines over 75 octets are folded.
const fold = (line) => line.match(/.{1,73}/g).join("\r\n ");

// GET /api/listings/:id/calendar.ics — an event, or a job/scholarship deadline.
export const listingCalendar = async (req, res) => {
  try {
    const listing = await findVisible(req.user, req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    const isEvent = listing.kind === "event";
    const start = isEvent ? listing.eventDate : listing.deadline;
    if (!start) return res.status(400).json({ success: false, message: "This listing has no date to add" });
    let when;
    if (isEvent && hasClock(start)) {
      const end = listing.eventEndDate && listing.eventEndDate > start ? listing.eventEndDate : new Date(start.getTime() + 2 * 3600 * 1000);
      when = [`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`];
    } else {
      const lastDay = isEvent && listing.eventEndDate && listing.eventEndDate > start ? listing.eventEndDate : start;
      when = [`DTSTART;VALUE=DATE:${icsDay(start)}`, `DTEND;VALUE=DATE:${icsDay(nextDay(lastDay))}`];
    }
    const summary = isEvent ? listing.title : `Deadline: ${listing.title}${listing.organization ? ` (${listing.organization})` : ""}`;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//UniAssist//MAJU//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${listing._id}@uniassist`,
      `DTSTAMP:${icsStamp(new Date())}`,
      ...when,
      `SUMMARY:${icsEscape(summary)}`,
      listing.location ? `LOCATION:${icsEscape(listing.location)}` : null,
      `DESCRIPTION:${icsEscape(`${(listing.description || "").slice(0, 600)}\n\n${listing.applyUrl || listing.sourceUrl || ""}`)}`,
      listing.applyUrl ? `URL:${listing.applyUrl}` : null,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(summary)}`,
      `TRIGGER:-P${isEvent ? 1 : 3}D`,
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].filter(Boolean);
    const safeName = listing.title.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "uniassist";
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}.ics"`);
    res.send(lines.map(fold).join("\r\n") + "\r\n");
  } catch (error) {
    console.error("listingCalendar error:", error);
    res.status(500).json({ success: false, message: "Failed to make the calendar file" });
  }
};

// GET /api/listings/live?q=&location=&page= — outside job sites (Careerjet,
// Jooble); results are shown as-is and not stored.
export const liveJobSearch = async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 100);
    const location = String(req.query.location || "").trim().slice(0, 60);
    const page = Math.min(Math.max(parseInt(req.query.page) || 1, 1), 10);
    if (!liveProviders().length) return res.json({ success: true, enabled: false, jobs: [] });
    const result = await searchLiveJobs({ q, location, page, userIp: req.ip, userAgent: req.get("user-agent") });
    res.json({ success: true, ...result, errors: undefined, partial: result.errors.length > 0 });
  } catch (error) {
    console.error("liveJobSearch error:", error);
    res.status(502).json({ success: false, message: "The job sites didn't respond. Please try again." });
  }
};

// GET /api/listings/live/status — is live search configured?
export const liveJobStatus = (req, res) => res.json({ success: true, enabled: liveProviders().length > 0, providers: liveProviders() });
