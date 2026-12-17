import express from "express";
import { protect } from "../middlewares/auth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { questionAskLimiter, replyFeedbackLimiter } from "../middlewares/rateLimit.js";
import { askAdmin, getMyQuestions, rateReply } from "../controllers/questionController.js";

// Student "Ask an admin", "My Questions" (the mobile app) and thumbs up/down
// on chatbot replies. Admin side lives under /api/admin/questions.
const router = express.Router();

router.use(protect, requireRole("student"));
router.post("/", questionAskLimiter, askAdmin);
router.get("/my", getMyQuestions);
router.post("/feedback", replyFeedbackLimiter, rateReply);

export default router;
