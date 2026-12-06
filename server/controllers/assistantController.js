import mongoose from "mongoose";
import Listing from "../models/Listing.js";
import User from "../models/User.js";
import Application from "../models/Application.js";
import { personalize } from "../services/personalize.js";
import { profileSkills } from "../services/listingInsights.js";
import { careerAgent } from "../services/pythonClient.js";

// POST /api/assistant — the Career Assistant on the jobs / scholarships /
// events pages. Builds the student's context (profile, best listings for
// that tab, the listing they're looking at and its tracker status), asks the
// AI service, and returns its reply with suggested actions. Actions are only
// buttons: the client runs one when the student presses it.

const TABS = ["job", "scholarship", "event"];
const MODES = ["chat", "prepare", "interview", "review"];
const SCHOLARSHIP_TYPES = ["ms_abroad", "bs_funding"];
const ROMAN_URDU_RE = /\b(kya|hai|hain|mujhe|batao|chahiye|kaise|kese|kab|kahan|kaun|kitni|kitna|mein|ka|ki|ke|aur|nahi|haan|karo|krna|krdo)\b/i;

const startOfToday = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

const programClause = (user) =>
  user.program ? { $or: [{ programs: { $size: 0 } }, { programs: { $exists: false } }, { programs: user.program }] } : {};

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export const askAssistant = async (req, res) => {
  try {
    if (req.user?.role !== "student") return res.status(403).json({ success: false, message: "The Career Assistant is for students" });
    const b = req.body || {};
    const tab = TABS.includes(b.tab) ? b.tab : "job";
    const mode = MODES.includes(b.mode) ? b.mode : "chat";
    const messages = Array.isArray(b.messages)
      ? b.messages
          .filter((m) => m && typeof m.content === "string" && m.content.trim())
          .slice(-20)
          .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content.slice(0, 4000) }))
      : [];
    if (!messages.length || messages[messages.length - 1].role !== "user") {
      return res.status(400).json({ success: false, message: "Send a message" });
    }

    // Best open listings for this tab, personalised.
    const filter = { status: "published", kind: tab };
    const and = [];
    if (tab === "event") {
      and.push({ $or: [{ eventEndDate: { $gte: startOfToday() } }, { eventEndDate: null, eventDate: { $gte: startOfToday() } }] });
    } else {
      and.push({ $or: [{ deadline: null }, { deadline: { $gte: startOfToday() } }] });
      and.push(programClause(req.user));
      if (tab === "scholarship" && SCHOLARSHIP_TYPES.includes(b.scholarshipType)) filter.scholarshipType = b.scholarshipType;
    }
    const candidates = await Listing.find({ ...filter, $and: and })
      .select({ createdBy: 0, extractedBy: 0, __v: 0, submittedBy: 0, source: 0 })
      .sort({ publishedAt: -1 })
      .limit(120);
    const scored = (await personalize(req.user, candidates)).sort((a, b2) => (b2.match?.score ?? 0) - (a.match?.score ?? 0));
    const top = scored.slice(0, 10);

    // The listing the student has open, if any (always included).
    let selected = null;
    if (b.listingId && mongoose.isValidObjectId(b.listingId)) {
      const doc = await Listing.findOne({ _id: b.listingId, status: "published", ...programClause(req.user) }).select({ createdBy: 0, extractedBy: 0, __v: 0, submittedBy: 0, source: 0 });
      if (doc) {
        const [p] = await personalize(req.user, [doc]);
        selected = p;
        if (!top.some((l) => String(l._id) === String(p._id))) top.unshift(p);
      }
    }
    const listings = top.slice(0, 11).map((l) => ({
      id: String(l._id),
      kind: l.kind,
      title: l.title,
      organization: l.organization,
      location: l.location,
      deadline: day(l.deadline) || day(l.eventDate),
      scholarshipType: l.scholarshipType,
      matchScore: l.match?.score,
      why: l.match?.reasons?.slice(0, 2),
      missing: l.match?.missing?.slice(0, 3),
      applicationStatus: l.application?.status,
    }));

    const me = await User.findById(req.user._id).select("+careerProfile.cvText");
    const p = me.careerProfile || {};
    const apps = await Application.find({ userId: me._id }).select("status snapshot.title").limit(30).lean();
    const profile = {
      name: me.name,
      program: me.program,
      semester: p.semester,
      cgpa: p.cgpa,
      skills: profileSkills(p).join(", "),
      interests: (p.interests || []).join(", "),
      preferredCities: (p.preferredCities || []).join(", "),
      lookingFor: (p.jobTypes || []).join(", "),
      englishTest: p.englishTest ? `${p.englishTest} ${p.englishScore ?? "(planned)"}` : "not taken",
      workExperienceYears: p.workExperienceYears,
      planningMsAbroad: p.planningMsAbroad ? `yes, ${p.msField || "field not set"} in ${(p.targetCountries || []).join(", ") || "any country"}` : "no",
      applicationsSoFar: apps.map((a) => `${a.snapshot?.title} (${a.status})`).join("; ") || "none",
      cvExcerpt: p.cvText ? p.cvText.slice(0, 1500) : null,
    };
    const selectedView = selected && {
      id: String(selected._id),
      kind: selected.kind,
      title: selected.title,
      organization: selected.organization,
      location: selected.location,
      deadline: day(selected.deadline),
      eventDate: day(selected.eventDate),
      employmentType: selected.employmentType,
      scholarshipType: selected.scholarshipType,
      degreeLevel: selected.degreeLevel,
      country: selected.country,
      skills: (selected.skills || []).join(", "),
      matchScore: selected.match?.score,
      why: selected.match?.reasons,
      missing: selected.match?.missing,
      applicationStatus: selected.application?.status,
      description: (selected.description || "").slice(0, 2500),
      requirements: (selected.requirements || "").slice(0, 1500),
      eligibility: (selected.eligibility || "").slice(0, 1000),
    };

    const lastUser = messages[messages.length - 1].content;
    const out = await careerAgent({
      mode,
      language: ROMAN_URDU_RE.test(lastUser) ? "roman_urdu" : "english",
      profile,
      listings,
      selected: selectedView || null,
      messages,
    });

    // Only actions about listings we actually gave it.
    const known = new Map(top.map((l) => [String(l._id), l]));
    const actions = (out.actions || [])
      .filter((a) => !["open_listing", "save", "track", "draft", "calendar", "apply_link"].includes(a.type) || known.has(a.listingId))
      .filter((a) => a.type !== "start_interview" || known.has(a.listingId) || selected)
      .map((a) => {
        // An id the model made up falls back to the open listing.
        const l = known.get(a.listingId) || selected;
        return { ...a, listingId: l ? String(l._id) : undefined, listingTitle: l?.title, kind: l?.kind };
      })
      .slice(0, 4);
    res.json({ success: true, reply: out.reply, actions });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, message: error.message });
    console.error("askAssistant error:", error);
    res.status(500).json({ success: false, message: "The assistant couldn't answer right now" });
  }
};
