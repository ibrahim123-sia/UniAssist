import express from "express";
import { protect } from "../middlewares/auth.js";
import { careerAssistLimiter, liveJobSearchLimiter } from "../middlewares/rateLimit.js";
import { listPublishedListings, getPublishedListing } from "../controllers/listingController.js";
import {
  saveListing,
  unsaveListing,
  recommendedListings,
  msPlan,
  assistListing,
  listingCalendar,
  liveJobSearch,
  liveJobStatus,
} from "../controllers/opportunityController.js";

// Student-facing jobs + scholarships + events feed (published listings
// only), with the personal extras. Admin management lives under
// /api/admin/listings.
const router = express.Router();

router.use(protect);
router.get("/", listPublishedListings);
router.get("/recommended", recommendedListings);
router.get("/ms-plan", msPlan);
router.get("/live/status", liveJobStatus);
router.get("/live", liveJobSearchLimiter, liveJobSearch);
router.get("/:id", getPublishedListing);
router.get("/:id/calendar.ics", listingCalendar);
router.post("/:id/save", saveListing);
router.delete("/:id/save", unsaveListing);
router.post("/:id/assist", careerAssistLimiter, assistListing);

export default router;
