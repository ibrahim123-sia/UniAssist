import express from "express";
import { protect } from "../middlewares/auth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { replyFeedbackLimiter } from "../middlewares/rateLimit.js";
import { rateReply } from "../controllers/questionController.js";

// Student thumbs up / down on chatbot replies (a thumbs-down sends the
// question to the admins). Admin side lives under /api/admin/questions.
const router = express.Router();

router.use(protect, requireRole("student"));
router.post("/feedback", replyFeedbackLimiter, rateReply);

export default router;
