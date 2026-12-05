import express from "express";
import { protect } from "../middlewares/auth.js";
import { cvUploadLimiter } from "../middlewares/rateLimit.js";
import { documentUpload, handleDocumentUploadError } from "../middlewares/upload.js";
import { getCareerProfile, updateCareerProfile, uploadCv, deleteCv } from "../controllers/careerController.js";

// Student career profile (skills, CGPA, English test, MS plans, CV).
const router = express.Router();

router.use(protect);
router.get("/profile", getCareerProfile);
router.put("/profile", updateCareerProfile);
router.post("/cv", cvUploadLimiter, documentUpload.single("cv"), handleDocumentUploadError, uploadCv);
router.delete("/cv", deleteCv);

export default router;
