import mongoose from "mongoose";

const ChatSchema = new mongoose.Schema(
  {
    userId: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: "User", 
      required: true 
    },
    userName: { 
      type: String, 
      required: true 
    },
    name: { 
      type: String, 
      required: true,
      default: "New Chat" 
    },
    messages: [
      {
        type: {
          type: String,
          enum: ['text', 'email', 'voice'],
          default: 'text'
        },
        role: { 
          type: String, 
          required: true 
        },
        content: { 
          type: String, 
          required: true 
        },
        emailData: {
          recipient: String,
          subject: String,
          isSent: { type: Boolean, default: false }
        },
        voiceNote: {
          audioUrl: String,
          duration: Number,
          fileSize: Number
        },
        timestamp: { 
          type: Number, 
          required: true 
        },
        // Assistant replies only: false when the bot couldn't answer, and the
        // UnansweredQuestion it was forwarded to (so the note survives reloads).
        answered: { type: Boolean, default: undefined },
        questionId: { type: mongoose.Schema.Types.ObjectId, ref: "UnansweredQuestion", default: undefined },
        // Student chats only: the question looked like a personal complaint,
        // so clients highlight "Register a complaint".
        suggestComplaint: { type: Boolean, default: undefined },
        // Assistant replies to "show me jobs/scholarships/events": the
        // listings shown as cards under the reply (a snapshot).
        listings: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        // Answered assistant replies: up to 3 knowledge-base sources the
        // answer came from (url null for a title-only source such as an
        // uploaded document). Absent on older messages.
        sources: {
          type: [{ _id: false, title: { type: String, required: true }, url: { type: String, default: null } }],
          default: undefined,
        },
        // Assistant replies: the student's thumbs up / down. "down" also files
        // the question for the admin (questionId above).
        feedback: { type: String, enum: ["up", "down"], default: undefined },
        // An admin's answer to a forwarded question, delivered into the chat
        // ("answer", or "update" when the admin later edits it).
        fromAdmin: { type: String, enum: ["answer", "update"], default: undefined },
      },
    ],
  },
  { timestamps: true }
);

// The chat list: a user's chats, newest first.
ChatSchema.index({ userId: 1, updatedAt: -1 });

const Chat = mongoose.model("Chat", ChatSchema);

export default Chat;