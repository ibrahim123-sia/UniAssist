import mongoose from "mongoose";
import ListingSource, { SOURCE_PROVIDERS } from "../models/ListingSource.js";
import Listing from "../models/Listing.js";
import { syncSource, syncAllSources, previewSource, seedDefaultSources, ERASMUS_DEFAULT_KEYWORDS } from "../services/listingSources.js";
import { catalogListings } from "../data/msScholarships.js";

// Admin: official feeds that jobs and scholarships are imported from, plus
// the one-click MS-abroad scholarship catalog.

const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const PROVIDER_HELP = {
  greenhouse: "boards.greenhouse.io/<name>",
  lever: "jobs.lever.co/<name>",
  workable: "apply.workable.com/<name>",
  ashby: "jobs.ashbyhq.com/<name>",
  smartrecruiters: "jobs.smartrecruiters.com/<name>",
  erasmus: "Erasmus Mundus catalogue (no name needed)",
};

// Body → { fields } or { error }. `partial` for PATCH.
function pickSource(body, { partial = false } = {}) {
  const b = body || {};
  const f = {};
  if (!partial || "provider" in b) {
    if (!SOURCE_PROVIDERS.includes(b.provider)) return { error: `provider must be one of: ${SOURCE_PROVIDERS.join(", ")}` };
    f.provider = b.provider;
    f.kind = b.provider === "erasmus" ? "scholarship" : "job";
  }
  if (!partial || "slug" in b) {
    const slug = String(b.slug || "").trim();
    if (f.provider !== "erasmus" && !SLUG_RE.test(slug)) {
      return { error: "Enter the company's board name from its careers link (letters, numbers, - . _)" };
    }
    f.slug = f.provider === "erasmus" ? "" : slug;
  }
  if (!partial || "name" in b) {
    const name = String(b.name || "").trim().slice(0, 120);
    if (!name) return { error: "name is required" };
    f.name = name;
  }
  for (const key of ["enabled", "autoPublish", "pakistanOnly"]) {
    if (key in b) {
      if (typeof b[key] !== "boolean") return { error: `${key} must be true or false` };
      f[key] = b[key];
    }
  }
  if ("keywords" in b) {
    const list = Array.isArray(b.keywords) ? b.keywords : String(b.keywords || "").split(",");
    f.keywords = list.map((k) => String(k).trim().slice(0, 40)).filter(Boolean).slice(0, 30);
  }
  return { fields: f };
}

const withCounts = async (sources) => {
  const counts = await Listing.aggregate([
    { $match: { "source.sourceId": { $in: sources.map((s) => s._id) } } },
    { $group: { _id: { src: "$source.sourceId", status: "$status" }, n: { $sum: 1 } } },
  ]);
  return sources.map((s) => {
    const mine = counts.filter((c) => String(c._id.src) === String(s._id));
    const by = Object.fromEntries(mine.map((c) => [c._id.status, c.n]));
    return { ...s.toObject(), counts: { draft: by.draft || 0, published: by.published || 0, archived: by.archived || 0 } };
  });
};

// GET /api/admin/listing-sources
export const listSources = async (req, res) => {
  try {
    const sources = await ListingSource.find({ removed: { $ne: true } }).sort({ kind: 1, name: 1 });
    res.json({ success: true, sources: await withCounts(sources), providers: PROVIDER_HELP });
  } catch (error) {
    console.error("listSources error:", error);
    res.status(500).json({ success: false, message: "Failed to load sources" });
  }
};

// POST /api/admin/listing-sources/preview — fetch without saving.
export const previewSourceRequest = async (req, res) => {
  const { fields, error } = pickSource({ name: "preview", ...req.body });
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const preview = await previewSource({ pakistanOnly: true, keywords: [], ...fields });
    res.json({ success: true, ...preview });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || "Could not read that board" });
  }
};

// POST /api/admin/listing-sources — checks the board works, saves, syncs once.
export const createSource = async (req, res) => {
  try {
    const { fields, error } = pickSource(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    if (fields.provider === "erasmus") {
      fields.pakistanOnly = false;
      if (!fields.keywords?.length) fields.keywords = ERASMUS_DEFAULT_KEYWORDS;
    }
    const existing = await ListingSource.findOne({ provider: fields.provider, slug: fields.slug });
    if (existing && !existing.removed) {
      return res.status(409).json({ success: false, message: "That source is already added" });
    }
    try {
      await previewSource({ pakistanOnly: true, keywords: [], ...fields });
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message || "Could not read that board" });
    }
    // Adding a removed source again brings it back (with its history).
    const source = existing
      ? await ListingSource.findByIdAndUpdate(existing._id, { $set: { ...fields, removed: false, enabled: true } }, { new: true })
      : await ListingSource.create(fields);
    const result = await syncSource(source, { adminId: req.user._id });
    const [view] = await withCounts([await ListingSource.findById(source._id)]);
    res.status(201).json({ success: true, source: view, result });
  } catch (error) {
    console.error("createSource error:", error);
    res.status(500).json({ success: false, message: "Failed to add the source" });
  }
};

// PATCH /api/admin/listing-sources/:id
export const updateSource = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Source not found" });
    const { provider, slug, ...rest } = req.body || {};
    const { fields, error } = pickSource(rest, { partial: true });
    if (error) return res.status(400).json({ success: false, message: error });
    const source = await ListingSource.findOneAndUpdate({ _id: req.params.id, removed: { $ne: true } }, { $set: fields }, { new: true });
    if (!source) return res.status(404).json({ success: false, message: "Source not found" });
    const [view] = await withCounts([source]);
    res.json({ success: true, source: view });
  } catch (error) {
    console.error("updateSource error:", error);
    res.status(500).json({ success: false, message: "Failed to update the source" });
  }
};

// DELETE /api/admin/listing-sources/:id — its listings stay (drafts can be
// deleted from the list); they just stop syncing. The source is only marked
// removed, so "Add recommended sources" won't bring it back.
export const deleteSource = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Source not found" });
    const source = await ListingSource.findOneAndUpdate(
      { _id: req.params.id, removed: { $ne: true } },
      { $set: { removed: true, enabled: false } }
    );
    if (!source) return res.status(404).json({ success: false, message: "Source not found" });
    res.json({ success: true });
  } catch (error) {
    console.error("deleteSource error:", error);
    res.status(500).json({ success: false, message: "Failed to remove the source" });
  }
};

// POST /api/admin/listing-sources/:id/sync
export const syncOneSource = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Source not found" });
    const source = await ListingSource.findOne({ _id: req.params.id, removed: { $ne: true } });
    if (!source) return res.status(404).json({ success: false, message: "Source not found" });
    const result = await syncSource(source, { adminId: req.user._id });
    const [view] = await withCounts([await ListingSource.findById(source._id)]);
    res.json({ success: true, source: view, result });
  } catch (error) {
    console.error("syncOneSource error:", error);
    res.status(500).json({ success: false, message: "Sync failed" });
  }
};

// POST /api/admin/listing-sources/sync — every enabled source.
export const syncEverySource = async (req, res) => {
  try {
    const out = await syncAllSources({ adminId: req.user._id });
    if (out.skipped) return res.status(409).json({ success: false, message: "A sync is already running. Try again in a minute." });
    const created = out.results.reduce((a, r) => a + (r.created || 0), 0);
    res.json({ success: true, created, results: out.results });
  } catch (error) {
    console.error("syncEverySource error:", error);
    res.status(500).json({ success: false, message: "Sync failed" });
  }
};

// POST /api/admin/listing-sources/defaults — add the built-in sources.
export const addDefaultSources = async (req, res) => {
  try {
    const added = await seedDefaultSources();
    const removed = await ListingSource.countDocuments({ removed: true });
    res.json({ success: true, added, removed });
  } catch (error) {
    console.error("addDefaultSources error:", error);
    res.status(500).json({ success: false, message: "Failed to add the default sources" });
  }
};

// POST /api/admin/listings/import-ms-catalog — well-known Master's
// scholarships abroad, as drafts; ones already there are skipped.
export const importMsCatalog = async (req, res) => {
  try {
    let created = 0;
    let skipped = 0;
    for (const doc of catalogListings(req.user._id)) {
      if (await Listing.exists({ kind: "scholarship", sourceUrl: doc.sourceUrl })) {
        skipped++;
        continue;
      }
      await Listing.create(doc);
      created++;
    }
    res.json({ success: true, created, skipped });
  } catch (error) {
    console.error("importMsCatalog error:", error);
    res.status(500).json({ success: false, message: "Failed to import the scholarships" });
  }
};
