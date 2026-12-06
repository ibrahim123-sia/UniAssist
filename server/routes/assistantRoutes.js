import express from "express";
import { protect } from "../middlewares/auth.js";
import { careerAgentLimiter } from "../middlewares/rateLimit.js";
import { askAssistant } from "../controllers/assistantController.js";

// Career Assistant on the jobs / scholarships / events pages.
const router = express.Router();

router.post("/", protect, careerAgentLimiter, askAssistant);

export default router;
