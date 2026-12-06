import client from "./client";

export type ListingKind = "job" | "scholarship" | "event";

// Shape of a published Listing from GET /api/listings (admin-scraped or
// manually entered on the web admin "Listings" page).
export interface Listing {
  _id: string;
  kind: ListingKind;
  title: string;
  organization?: string | null;
  location?: string | null;
  deadline?: string | null;
  description?: string | null;
  requirements?: string | null;
  applyUrl?: string | null;
  sourceUrl: string;
  // job only
  employmentType?: string | null;
  salary?: string | null;
  // scholarship only
  fundingType?: string | null;
  amount?: string | null;
  eligibility?: string | null;
  degreeLevel?: string | null;
  // event only: organization = organizer, location = venue, applyUrl =
  // registration link, deadline = registration deadline.
  eventDate?: string | null;
  eventEndDate?: string | null;
  // Free text, e.g. "10:00 AM – 1:00 PM".
  eventTime?: string | null;
  // http(s) URL or a server-relative upload ("/uploads/listings/...").
  posterUrl?: string | null;
  publishedAt?: string | null;
  createdAt?: string;
  // Personal fields (students): match score, saved, application status.
  skills?: string[];
  scholarshipType?: "ms_abroad" | "bs_funding" | null;
  scholarshipGroup?: "maju" | "government" | "other" | null;
  saved?: boolean;
  application?: { status: string; interviewAt?: string | null } | null;
  match?: {
    score: number;
    label: string;
    reasons: string[];
    missing: string[];
    missingSkills?: string[];
    eligibility?: { status: "eligible" | "check" | "not_eligible"; label: string } | null;
  } | null;
}

export const apiListListings = (params: {
  kind: ListingKind;
  search?: string;
  limit?: number;
  offset?: number;
  // Jobs/scholarships only: closed deadlines are hidden unless this is set
  // ("Show closed" — same flag as the web).
  includeExpired?: boolean;
  // Events only: by default the server returns upcoming/ongoing events
  // (soonest first); `past` returns only ended events, most recent first.
  past?: boolean;
  // Students: "match" puts the best fit first.
  sort?: "match";
  saved?: boolean;
  scholarshipType?: "ms_abroad" | "bs_funding";
}) => client.get("/api/listings", { params });
