import mongoose from "mongoose";
import { STUDENT_PROGRAMS } from "../utils/programs.js";
import { deriveListingCriteria, SCHOLARSHIP_TYPES, SCHOLARSHIP_GROUPS } from "../services/listingInsights.js";

// Jobs, scholarships and events posted by the admin — scraped from a link
// (Python /listings/extract) or entered by hand. Students only ever see
// `published`.

export const LISTING_KINDS = ["job", "scholarship", "event"];
export const LISTING_STATUSES = ["draft", "published", "archived"];
export const EXTRACTED_BY = ["llm", "heuristic", "manual", "feed", "submission", "catalog"];

// Max lengths shared by the schema and the controller's input trimming.
export const LISTING_LIMITS = {
  title: 200,
  organization: 200,
  location: 200,
  description: 5000,
  requirements: 3000,
  applyUrl: 2000,
  sourceUrl: 2000,
  employmentType: 100,
  salary: 200,
  fundingType: 100,
  amount: 200,
  eligibility: 3000,
  degreeLevel: 100,
  country: 100,
  eventTime: 100,
  posterUrl: 2000,
};

// Event-only fields; forced to null for jobs/scholarships.
export const EVENT_FIELDS = ["eventDate", "eventEndDate", "eventTime", "posterUrl"];

// Where uploaded event posters are served from (see middlewares/upload.js).
export const POSTER_UPLOAD_PREFIX = "/uploads/listings/";

export const isHttpUrl = (value) => {
  if (typeof value !== "string" || !value) return false;
  try {
    const u = new URL(value);
    return (u.protocol === "http:" || u.protocol === "https:") && Boolean(u.hostname);
  } catch {
    return false;
  }
};

// A poster is either an external http(s) image or one uploaded through
// POST /api/admin/listings/poster (a bare file name under /uploads/listings/).
export const isLocalPosterPath = (value) =>
  typeof value === "string" &&
  value.startsWith(POSTER_UPLOAD_PREFIX) &&
  /^[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(value.slice(POSTER_UPLOAD_PREFIX.length));

export const isPosterUrl = (value) => isHttpUrl(value) || isLocalPosterPath(value);

const optionalString = (field) => ({
  type: String,
  trim: true,
  default: null,
  maxlength: [LISTING_LIMITS[field], `${field} must be at most ${LISTING_LIMITS[field]} characters`],
});

const urlValidator = {
  validator: (v) => v === null || v === undefined || v === "" || isHttpUrl(v),
  message: (props) => `${props.path} must be an http(s) URL`,
};

const listingSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: LISTING_KINDS, required: true, index: true },
    title: {
      type: String,
      required: [true, "title is required"],
      trim: true,
      maxlength: [LISTING_LIMITS.title, `title must be at most ${LISTING_LIMITS.title} characters`],
    },
    organization: optionalString("organization"),
    location: optionalString("location"),
    deadline: { type: Date, default: null },
    description: optionalString("description"),
    requirements: optionalString("requirements"),
    applyUrl: { ...optionalString("applyUrl"), validate: urlValidator },
    sourceUrl: {
      type: String,
      required: [true, "sourceUrl is required"],
      trim: true,
      maxlength: [LISTING_LIMITS.sourceUrl, `sourceUrl must be at most ${LISTING_LIMITS.sourceUrl} characters`],
      validate: urlValidator,
    },
    // Job only
    employmentType: optionalString("employmentType"),
    salary: optionalString("salary"),
    // Scholarship only
    fundingType: optionalString("fundingType"),
    amount: optionalString("amount"),
    eligibility: optionalString("eligibility"),
    degreeLevel: optionalString("degreeLevel"),
    // Jobs + scholarships: the programs whose students see it. Empty = every
    // student.
    programs: {
      type: [{ type: String, enum: STUDENT_PROGRAMS }],
      default: [],
    },
    // Jobs + scholarships: skills it asks for. Filled from the text when left
    // empty (see listingInsights.js); the admin can edit them.
    skills: { type: [String], default: [] },
    // Scholarship criteria used for the eligibility check. null = not
    // stated; read from the eligibility text when left empty.
    minCgpa: { type: Number, min: 0, max: 4, default: null },
    minIelts: { type: Number, min: 0, max: 9, default: null },
    minWorkYears: { type: Number, min: 0, max: 20, default: null },
    // Scholarships come in two kinds that are never mixed: "ms_abroad"
    // (Master's/PhD abroad) and "bs_funding" (fee discounts and funding for
    // the current BS: MAJU's own, government, other awards). Set from the
    // listing when left empty (see listingInsights.js); the admin can change it.
    scholarshipType: { type: String, enum: [...SCHOLARSHIP_TYPES, null], default: null },
    // bs_funding only: which group it's listed under.
    scholarshipGroup: { type: String, enum: [...SCHOLARSHIP_GROUPS, null], default: null },
    // Where the scholarship is for (e.g. "Germany", "Europe").
    country: optionalString("country"),
    // Scholarships that open every year: the usual months (1-12) the call
    // opens and closes, for the MS-abroad plan when no exact deadline is set.
    cycleOpens: { type: Number, min: 1, max: 12, default: null },
    cycleCloses: { type: Number, min: 1, max: 12, default: null },
    // Imported from a job/scholarship feed (see ListingSource): which feed
    // and the posting's id there, so a re-sync updates instead of duplicating.
    source: {
      type: new mongoose.Schema(
        {
          sourceId: { type: mongoose.Schema.Types.ObjectId, ref: "ListingSource", default: null },
          provider: { type: String, default: null },
          externalId: { type: String, default: null },
          lastSeenAt: { type: Date, default: null },
          // Archived by a sync because it left the feed (reopens if it returns).
          autoArchived: { type: Boolean, default: false },
        },
        { _id: false }
      ),
      default: undefined,
    },
    // Posted through the public "Post an opportunity" form (an employer or
    // the career office); the admin reviews it before publishing.
    submittedBy: {
      type: new mongoose.Schema(
        {
          name: { type: String, trim: true, maxlength: 120 },
          email: { type: String, trim: true, maxlength: 200 },
          organization: { type: String, trim: true, maxlength: 200 },
          phone: { type: String, trim: true, maxlength: 40 },
        },
        { _id: false }
      ),
      default: undefined,
    },
    // Event only. `organization` = organizer, `location` = venue ("Online"
    // allowed), `applyUrl` = registration link, `deadline` = registration
    // deadline (optional).
    eventDate: { type: Date, default: null },
    eventEndDate: {
      type: Date,
      default: null,
      validate: {
        validator: function (v) {
          return !v || !this.eventDate || v.getTime() >= this.eventDate.getTime();
        },
        message: "eventEndDate must be on or after eventDate",
      },
    },
    eventTime: optionalString("eventTime"),
    posterUrl: {
      ...optionalString("posterUrl"),
      validate: {
        validator: (v) => v === null || v === undefined || v === "" || isPosterUrl(v),
        message: "posterUrl must be an http(s) URL or an uploaded poster",
      },
    },

    status: { type: String, enum: LISTING_STATUSES, default: "draft", index: true },
    extractedBy: { type: String, enum: EXTRACTED_BY, default: "manual" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Scholarship-only criteria; forced to null for jobs/events.
export const SCHOLARSHIP_CRITERIA = ["minCgpa", "minIelts", "minWorkYears", "country", "cycleOpens", "cycleCloses", "scholarshipType", "scholarshipGroup"];

// Event fields only make sense on events.
listingSchema.pre("validate", function () {
  if (this.kind !== "scholarship") {
    for (const key of SCHOLARSHIP_CRITERIA) {
      if (this[key] !== null && this[key] !== undefined) this[key] = null;
    }
  }
  // Skills and scholarship criteria the admin left empty are read from the
  // text (only when something relevant changed, to keep saves cheap).
  if (this.isNew || ["title", "description", "requirements", "eligibility", "skills", "kind", "minCgpa", "minIelts", "minWorkYears", "scholarshipType", "scholarshipGroup", "organization", "degreeLevel"].some((k) => this.isModified(k))) {
    deriveListingCriteria(this);
  }
  if (this.kind !== "event") {
    for (const key of EVENT_FIELDS) {
      if (this[key] !== null && this[key] !== undefined) this[key] = null;
    }
  } else if (this.programs?.length) {
    // Events are for everyone.
    this.programs = [];
  }
});

// Duplicate detection (same link + kind) and the student feeds.
listingSchema.index({ kind: 1, sourceUrl: 1 });
listingSchema.index({ status: 1, kind: 1, deadline: 1 });
listingSchema.index({ status: 1, kind: 1, eventDate: 1 });
// Feed sync looks postings up by their source and feed id.
listingSchema.index({ "source.sourceId": 1, "source.externalId": 1 }, { sparse: true });

// Soonest deadline first, open-ended ones after. A plain sort({ deadline: 1 })
// puts null deadlines first. → plain objects
listingSchema.statics.findDeadlineFirst = function (filter, projection, limit) {
  return this.aggregate([
    { $match: filter },
    { $addFields: { _noDeadline: { $cond: [{ $eq: [{ $ifNull: ["$deadline", null] }, null] }, 1, 0] } } },
    { $sort: { _noDeadline: 1, deadline: 1, publishedAt: -1, _id: -1 } },
    { $limit: limit },
    { $project: { ...projection, _noDeadline: 0 } },
  ]);
};

const Listing = mongoose.model("Listing", listingSchema);

export default Listing;
