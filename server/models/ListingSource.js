import mongoose from "mongoose";

// An official feed listings are imported from — no scraping:
//   - job boards companies publish through their hiring system's public API
//     (Greenhouse, Lever, Workable, Ashby, SmartRecruiters), filtered to
//     jobs in Pakistan;
//   - the Erasmus Mundus catalogue RSS (EU Master's scholarships).
// The admin adds/removes sources; a scheduler syncs them (see
// services/listingSources.js).

export const SOURCE_PROVIDERS = ["greenhouse", "lever", "workable", "ashby", "smartrecruiters", "erasmus"];

const listingSourceSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: SOURCE_PROVIDERS, required: true },
    // The company's board name in that system (e.g. "careem" for
    // boards.greenhouse.io/careem). Empty for erasmus.
    slug: { type: String, trim: true, maxlength: 100, default: "" },
    name: { type: String, trim: true, required: true, maxlength: 120 },
    kind: { type: String, enum: ["job", "scholarship"], required: true },
    enabled: { type: Boolean, default: true },
    // Removed by the admin. Kept (not deleted) so "Add recommended sources"
    // doesn't bring it back; adding the same board again restores it.
    removed: { type: Boolean, default: false },
    // Publish straight away, or leave as drafts for the admin to review.
    autoPublish: { type: Boolean, default: false },
    // Jobs: keep only postings located in Pakistan (or remote for Pakistan).
    pakistanOnly: { type: Boolean, default: true },
    // Optional extra filter: keep a posting only if its title/field mentions
    // one of these words (comma-separated in the UI).
    keywords: { type: [String], default: [] },
    lastSyncAt: { type: Date, default: null },
    lastResult: {
      type: new mongoose.Schema(
        {
          ok: Boolean,
          fetched: Number,
          matched: Number,
          created: Number,
          updated: Number,
          archived: Number,
          error: String,
        },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { timestamps: true }
);

listingSourceSchema.index({ provider: 1, slug: 1 }, { unique: true });

const ListingSource = mongoose.model("ListingSource", listingSourceSchema);

export default ListingSource;
