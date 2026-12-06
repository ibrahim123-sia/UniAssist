import mongoose from "mongoose";

// A student's own tracker for a job / internship / scholarship they're going
// for. The student applies on the employer's site; this records where they
// are (preparing → applied → interview → offer / rejected) and drives
// follow-up and interview reminders.

export const APPLICATION_STATUSES = ["preparing", "applied", "interview", "offer", "rejected", "withdrawn"];

const applicationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", required: true },
    // Kept so the tracker still reads right after a listing closes/archives.
    snapshot: {
      kind: String,
      title: String,
      organization: String,
      deadline: Date,
      applyUrl: String,
    },
    status: { type: String, enum: APPLICATION_STATUSES, default: "preparing", index: true },
    notes: { type: String, trim: true, maxlength: 2000, default: "" },
    appliedAt: { type: Date, default: null },
    interviewAt: { type: Date, default: null },
    // "Follow up if you haven't heard back" — set 7 days after applying unless
    // the student picks a date.
    followUpAt: { type: Date, default: null },
    // Reminder bookkeeping (one notification per date).
    remindedFollowUpFor: { type: Date, default: null },
    remindedInterviewFor: { type: Date, default: null },
    timeline: {
      type: [new mongoose.Schema({ status: String, at: { type: Date, default: Date.now } }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true }
);

applicationSchema.index({ userId: 1, listingId: 1 }, { unique: true });

const Application = mongoose.model("Application", applicationSchema);

export default Application;
