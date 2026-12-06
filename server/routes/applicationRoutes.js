import express from "express";
import { protect } from "../middlewares/auth.js";
import { listApplications, upsertApplication, deleteApplication } from "../controllers/applicationController.js";

// Student application tracker.
const router = express.Router();

router.use(protect);
router.get("/", listApplications);
router.put("/:listingId", upsertApplication);
router.delete("/:listingId", deleteApplication);

export default router;
