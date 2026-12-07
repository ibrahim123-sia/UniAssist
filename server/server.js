// Loads server/.env BEFORE any other module reads process.env (app.js and the
// services it imports read some settings at import time).
import "dotenv/config";
import connectDB from "./config/db.js";
import { createApp } from "./app.js";
import { startSchedulers } from "./services/scheduler.js";
import { backfillListingInsights } from "./services/listingBackfill.js";
import { logEmailStatus } from "./services/mailer.js";

// Fail fast on missing config instead of failing on the first request.
// Email is NOT required here: the admin sets the university's account in
// Admin → Settings (EMAIL_USER / EMAIL_PASS stay as an optional fallback).
const REQUIRED_ENV = ["MONGODB_URI", "JWT_SECRET", "INTERNAL_SECRET"];
const missingEnv = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missingEnv.length) {
  console.error(`Missing required environment variables: ${missingEnv.join(", ")}`);
  process.exit(1);
}

const app = createApp();
await connectDB();
// Logs whether email works (and from where) — never blocks or crashes startup.
logEmailStatus();
// SLA escalation, listing alerts and feed sync timers (skipped when
// NODE_ENV=test / DISABLE_SCHEDULERS=true).
startSchedulers();
// Skills / scholarship criteria for listings saved before they existed.
backfillListingInsights().catch((error) => console.warn("Listing backfill failed:", error.message));

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`UniAssist Server is running on port ${PORT}`);
});
