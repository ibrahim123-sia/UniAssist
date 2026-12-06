import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        "issue_status_changed",
        "issue_replied",
        "issue_created",
        "user_flagged",
        "account_email_changed",
        "issue_assigned",
        "account_created",
        "question_new",
        "question_answered",
        "issue_escalated",
        "issue_feedback",
        "listing_match",
        "listing_deadline",
        "listing_submitted",
        "application_reminder",
      ],
      required: true,
    },
    issueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Issue",
      default: null,
    },
    message: { type: String, required: true },
    link: { type: String, default: "" },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
