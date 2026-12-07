import express from "express";
import { protect } from "../middlewares/auth.js";
import { requireRole } from "../middlewares/requireRole.js";
import {
  listUsers,
  updateUser,
  blockUser,
  createStaffUser,
  updateStaffUser,
  deleteStaffUser,
  getUserActivity,
} from "../controllers/adminController.js";
import { getAdminStats } from "../controllers/adminStatsController.js";
import {
  listAllIssues,
  getIssueAnalytics,
  getAdminIssue,
  getStaffPerformance,
} from "../controllers/adminIssueController.js";
import { getSystemHealth } from "../controllers/adminHealthController.js";
import { flagUser, runJobs } from "../controllers/internalController.js";
import {
  listAuditLogs,
  listLoginEvents,
  listChatLogs,
  getChatLog,
} from "../controllers/adminLogController.js";
import { auditAdminWrites } from "../middlewares/audit.js";
import { kbProxy } from "../controllers/adminKbController.js";
import { listingScrapeLimiter, emailTestLimiter } from "../middlewares/rateLimit.js";
import { listingPosterUpload, handleUploadError, documentUpload, handleDocumentUploadError } from "../middlewares/upload.js";
import {
  scrapeListing,
  createListing,
  listAdminListings,
  updateListing,
  deleteListing,
  uploadListingPoster,
  startScrapeJob,
  startDocumentScrapeJob,
  getScrapeJob,
} from "../controllers/listingController.js";
import {
  listSources,
  previewSourceRequest,
  createSource,
  updateSource,
  deleteSource,
  syncOneSource,
  syncEverySource,
  addDefaultSources,
  importMsCatalog,
} from "../controllers/listingSourceController.js";
import {
  getEmailSettings,
  updateEmailSettings,
  sendTestEmail,
} from "../controllers/settingsController.js";
import {
  listQuestions,
  answerQuestion,
  dismissQuestion,
  deleteQuestion,
  listQuestionGroups,
  answerQuestionGroup,
  dismissQuestionGroup,
} from "../controllers/questionController.js";

const router = express.Router();

// Internal Python<->Node bridge: INTERNAL_SECRET only (no JWT).
router.post("/internal/flag-user", flagUser);
router.post("/internal/run-jobs", runJobs);

router.use(protect, requireRole("admin"));
router.use(auditAdminWrites);

// Knowledge-base manager (Data page) → the AI service. Covers Python's
// /chunks, /chunks/{id}, /documents, /kb/ingest-url, /kb/jobs, /kb/jobs/{id}
// and /kb/sources.
const chunkPath = (req) => `/chunks/${encodeURIComponent(req.params.id)}`;
router.get("/kb/chunks", kbProxy("/chunks"));
router.post("/kb/chunks", kbProxy("/chunks"));
router.get("/kb/chunks/:id", kbProxy(chunkPath));
router.patch("/kb/chunks/:id", kbProxy(chunkPath));
router.delete("/kb/chunks/:id", kbProxy(chunkPath));
router.post("/kb/documents", kbProxy("/documents", { multipart: true }));
router.post("/kb/ingest-url", kbProxy("/kb/ingest-url"));
router.get("/kb/jobs", kbProxy("/kb/jobs"));
router.get("/kb/jobs/:jobId", kbProxy((req) => `/kb/jobs/${encodeURIComponent(req.params.jobId)}`));
router.get("/kb/sources", kbProxy("/kb/sources"));
router.delete("/kb/sources", kbProxy("/kb/sources"));

router.get("/stats", getAdminStats);
router.get("/health", getSystemHealth);
router.get("/issues", listAllIssues);
router.get("/issues/analytics", getIssueAnalytics);
router.get("/issues/:id", getAdminIssue);
router.get("/users", listUsers);
router.get("/users/:id/activity", getUserActivity);
router.patch("/users/:id", updateUser);
router.patch("/users/:id/block", blockUser);
router.get("/staff/performance", getStaffPerformance);
router.post("/staff", createStaffUser);
router.patch("/staff/:id", updateStaffUser);
router.delete("/staff/:id", deleteStaffUser);

router.get("/logs/audit", listAuditLogs);
router.get("/logs/logins", listLoginEvents);
router.get("/logs/chats", listChatLogs);
router.get("/logs/chats/:id", getChatLog);

// Jobs, scholarships + events (scraped from a link or entered by hand)
router.post("/listings/scrape", listingScrapeLimiter, scrapeListing);
// Same, as a background job with progress stages (the admin UI polls it).
router.post("/listings/scrape-jobs", listingScrapeLimiter, startScrapeJob);
router.get("/listings/scrape-jobs/:jobId", getScrapeJob);
// From a PDF/Word document instead of a web page.
router.post(
  "/listings/scrape-doc",
  listingScrapeLimiter,
  documentUpload.single("file"),
  handleDocumentUploadError,
  startDocumentScrapeJob
);
router.post("/listings/import-ms-catalog", importMsCatalog);
router.post("/listings/poster", listingPosterUpload.single("poster"), handleUploadError, uploadListingPoster);
router.post("/listings", createListing);
router.get("/listings", listAdminListings);
router.patch("/listings/:id", updateListing);
router.delete("/listings/:id", deleteListing);

// Official feeds jobs/scholarships are imported from (company job-board
// APIs, Erasmus Mundus catalogue).
router.get("/listing-sources", listSources);
router.post("/listing-sources/preview", listingScrapeLimiter, previewSourceRequest);
router.post("/listing-sources/sync", syncEverySource);
router.post("/listing-sources/defaults", addDefaultSources);
router.post("/listing-sources", listingScrapeLimiter, createSource);
router.patch("/listing-sources/:id", updateSource);
router.delete("/listing-sources/:id", deleteSource);
router.post("/listing-sources/:id/sync", syncOneSource);

// Unanswered chatbot questions + student "Ask an admin" questions
router.get("/questions", listQuestions);
router.get("/questions/groups", listQuestionGroups);
router.patch("/questions/answer-group", answerQuestionGroup);
router.patch("/questions/dismiss-group", dismissQuestionGroup);
router.patch("/questions/:id/answer", answerQuestion);
router.patch("/questions/:id/dismiss", dismissQuestion);
router.delete("/questions/:id", deleteQuestion);

// University email account (sends OTPs + notifications)
router.get("/settings/email", getEmailSettings);
router.put("/settings/email", updateEmailSettings);
router.post("/settings/email/test", emailTestLimiter, sendTestEmail);

export default router;
