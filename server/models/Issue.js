import mongoose from "mongoose";

const attachmentSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    url: { type: String, required: true },
  },
  { _id: false }
);

const replySchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    authorName: { type: String, required: true },
    authorRole: {
      type: String,
      enum: ["student", "staff"],
      required: true,
    },
    message: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

// Student's rating once the issue is Resolved/Closed (one submission only).
const feedbackSchema = new mongoose.Schema(
  {
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, default: "", maxlength: 1000 },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

export const ISSUE_SOURCES = ["form", "chatbot"];

const issueSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    studentName: { type: String, required: true },
    studentEmail: { type: String, required: true },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: 5000,
    },
    category: {
      type: String,
      trim: true,
      default: "other",
    },
    status: {
      type: String,
      enum: ["Pending", "In Progress", "Resolved", "Closed", "Rejected"],
      default: "Pending",
      index: true,
    },
    // Mandatory when status=Rejected, optional otherwise. Shown to the student.
    rejectionReason: { type: String, trim: true, default: "" },
    attachments: { type: [attachmentSchema], default: [] },
    replies: { type: [replySchema], default: [] },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    // "chatbot" = registered from a chat via POST /api/issue/from-chat.
    source: { type: String, enum: ISSUE_SOURCES, default: "form" },
    chatId: { type: mongoose.Schema.Types.ObjectId, ref: "Chat", default: null },
    // First staff reply / status change / assign — the SLA clock stops here.
    firstStaffResponseAt: { type: Date, default: null },
    firstResponderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Set once by the SLA scheduler (services/scheduler.js) and kept as history.
    escalated: { type: Boolean, default: false, index: true },
    escalatedAt: { type: Date, default: null },
    // When it last became Resolved/Closed. Resolution-time stats use this, not
    // updatedAt (a later rating or reply would move that).
    resolvedAt: { type: Date, default: null },
    feedback: { type: feedbackSchema, default: null },
    // Last write metadata — used by the staff UI to show "Sara just resolved this"
    // banners and for concurrency-conflict messages.
    lastEvent: {
      type: { type: String, enum: ["created", "reply", "status", "assign"], default: "created" },
      byUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      byName: { type: String, default: "" },
      byRole: { type: String, default: "" },
      at: { type: Date, default: Date.now },
      note: { type: String, default: "" }, // e.g. previous->new status
    },
  },
  // Concurrent staff saves fail with VersionError instead of silently
  // overwriting each other (see issueController versionConflict).
  { timestamps: true, optimisticConcurrency: true }
);

const RESOLVED = ["Resolved", "Closed"];
issueSchema.pre("save", function () {
  if (!this.isModified("status")) return;
  if (RESOLVED.includes(this.status)) this.resolvedAt ??= new Date();
  else this.resolvedAt = null;
});

// Duplicate check for complaints registered from the same chat.
issueSchema.index({ studentId: 1, chatId: 1 });
// Access check when an attachment is opened (GET /uploads/issues/:file).
issueSchema.index({ "attachments.filename": 1 });

const Issue = mongoose.model("Issue", issueSchema);

export default Issue;
