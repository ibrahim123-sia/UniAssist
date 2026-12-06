import mongoose from "mongoose";
import Application, { APPLICATION_STATUSES } from "../models/Application.js";
import Listing from "../models/Listing.js";

// A student can only track listings shown for their program (or for everyone).
const programClause = (user) =>
  user?.program ? { $or: [{ programs: { $exists: false } }, { programs: { $size: 0 } }, { programs: user.program }] } : {};

// Student application tracker (GET/PUT/DELETE /api/applications).

const DAY = 24 * 60 * 60 * 1000;
const FOLLOW_UP_DAYS = 7;

const studentOnly = (req, res) => {
  if (req.user?.role === "student") return true;
  res.status(403).json({ success: false, message: "The application tracker is for students" });
  return false;
};

const parseDate = (value) => {
  if (value === null || value === "") return null;
  if (value === undefined) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? NaN : d;
};

const view = (a) => ({
  _id: a._id,
  listingId: a.listingId,
  listing: a.snapshot,
  status: a.status,
  notes: a.notes,
  appliedAt: a.appliedAt,
  interviewAt: a.interviewAt,
  followUpAt: a.followUpAt,
  timeline: a.timeline,
  updatedAt: a.updatedAt,
});

// GET /api/applications → { applications, counts }
export const listApplications = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const apps = await Application.find({ userId: req.user._id }).sort({ updatedAt: -1 }).limit(300);
    // Fresh listing state (closed/archived) for each.
    const listings = await Listing.find({ _id: { $in: apps.map((a) => a.listingId) } }).select("status deadline applyUrl kind");
    const byId = new Map(listings.map((l) => [String(l._id), l]));
    const counts = Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, 0]));
    for (const a of apps) counts[a.status]++;
    res.json({
      success: true,
      counts,
      applications: apps.map((a) => {
        const l = byId.get(String(a.listingId));
        return { ...view(a), listingStatus: l?.status || "removed", deadline: l?.deadline ?? a.snapshot?.deadline ?? null };
      }),
    });
  } catch (error) {
    console.error("listApplications error:", error);
    res.status(500).json({ success: false, message: "Failed to load your applications" });
  }
};

// PUT /api/applications/:listingId { status?, notes?, interviewAt?, followUpAt? } — create or update
export const upsertApplication = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const { listingId } = req.params;
    if (!mongoose.isValidObjectId(listingId)) return res.status(404).json({ success: false, message: "Listing not found" });
    const b = req.body || {};
    if (b.status !== undefined && !APPLICATION_STATUSES.includes(b.status)) {
      return res.status(400).json({ success: false, message: `status must be one of: ${APPLICATION_STATUSES.join(", ")}` });
    }
    if (b.notes !== undefined && (typeof b.notes !== "string" || b.notes.length > 2000)) {
      return res.status(400).json({ success: false, message: "Notes must be text (max 2000 characters)" });
    }
    const interviewAt = parseDate(b.interviewAt);
    const followUpAt = parseDate(b.followUpAt);
    if (Number.isNaN(interviewAt) || Number.isNaN(followUpAt)) {
      return res.status(400).json({ success: false, message: "Dates must be valid" });
    }

    let app = await Application.findOne({ userId: req.user._id, listingId });
    if (!app) {
      const listing = await Listing.findOne({ _id: listingId, status: "published", ...programClause(req.user) });
      if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
      if (listing.kind === "event") return res.status(400).json({ success: false, message: "Events can't be tracked as applications; save them instead" });
      app = new Application({
        userId: req.user._id,
        listingId,
        snapshot: {
          kind: listing.kind,
          title: listing.title,
          organization: listing.organization,
          deadline: listing.deadline,
          applyUrl: listing.applyUrl || listing.sourceUrl,
        },
        timeline: [],
      });
    }
    if (b.status !== undefined && b.status !== app.status) {
      app.timeline.push({ status: b.status, at: new Date() });
      if (b.status === "applied") {
        app.appliedAt = app.appliedAt || new Date();
        if (followUpAt === undefined && !app.followUpAt) app.followUpAt = new Date(Date.now() + FOLLOW_UP_DAYS * DAY);
      }
      if (["offer", "rejected", "withdrawn"].includes(b.status)) app.followUpAt = null;
    }
    if (b.status !== undefined) app.status = b.status;
    if (b.notes !== undefined) app.notes = b.notes.trim();
    if (interviewAt !== undefined) app.interviewAt = interviewAt;
    if (followUpAt !== undefined) app.followUpAt = followUpAt;
    // A new interview date moves an open application to Interview (never an
    // offer, rejection or withdrawal).
    if (interviewAt && b.status === undefined && ["preparing", "applied"].includes(app.status)) {
      app.timeline.push({ status: "interview", at: new Date() });
      app.status = "interview";
    }
    if (app.isNew && !app.timeline.length) app.timeline.push({ status: app.status, at: new Date() });
    await app.save();
    res.json({ success: true, application: view(app) });
  } catch (error) {
    // Two first updates at once (e.g. the assistant's Track button and the
    // tracker): the second insert hits the unique index; apply it as an update.
    if (error?.code === 11000 && !req.applicationRetried) {
      req.applicationRetried = true;
      return upsertApplication(req, res);
    }
    console.error("upsertApplication error:", error);
    res.status(500).json({ success: false, message: "Failed to update the application" });
  }
};

// DELETE /api/applications/:listingId
export const deleteApplication = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    if (!mongoose.isValidObjectId(req.params.listingId)) return res.json({ success: true });
    await Application.deleteOne({ userId: req.user._id, listingId: req.params.listingId });
    res.json({ success: true });
  } catch (error) {
    console.error("deleteApplication error:", error);
    res.status(500).json({ success: false, message: "Failed to remove it" });
  }
};
