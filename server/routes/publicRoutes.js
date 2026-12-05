import express from "express";
import { opportunitySubmitLimiter } from "../middlewares/rateLimit.js";
import { submitOpportunity } from "../controllers/opportunitySubmissionController.js";

// No login: the "Post an opportunity" form for employers / the career office.
const router = express.Router();

router.post("/opportunities", opportunitySubmitLimiter, submitOpportunity);

export default router;
