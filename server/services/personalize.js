// Adds a student's match score (and saved flag) to listings before they are
// sent to the jobs / scholarships / events pages.

import { careerSimilarity } from "./pythonClient.js";
import { matchListing, profileText, listingSimilarityText } from "./listingInsights.js";
import Application from "../models/Application.js";

// Anything to personalise with? A student who never filled the career
// profile still gets their program-based fit, so only role matters.
export const isStudent = (user) => user?.role === "student";

export const hasCareerProfile = (user) => {
  const p = user?.careerProfile;
  if (!p) return false;
  return Boolean(
    p.skills?.length || p.cvSkills?.length || p.interests?.length || p.preferredCities?.length ||
      p.jobTypes?.length || p.cgpa != null || p.semester != null || p.msField || p.targetCountries?.length
  );
};

export const savedIds = (user) => new Set((user?.savedListings || []).map((s) => String(s.listing)));

// → the same listings (plain objects) with `match` and `saved` added.
// Listings may be of mixed kinds; one similarity call per kind.
export async function personalize(user, listings) {
  if (!isStudent(user) || !listings.length) return listings;
  const plain = listings.map((l) => (l.toObject ? l.toObject() : { ...l }));
  const saved = savedIds(user);
  const similarities = {};
  if (hasCareerProfile(user)) {
    const kinds = [...new Set(plain.map((l) => l.kind))];
    await Promise.all(
      kinds.map(async (kind) => {
        const items = plain.filter((l) => l.kind === kind).map((l) => ({ id: String(l._id), text: listingSimilarityText(l) }));
        Object.assign(similarities, await careerSimilarity(profileText(user, kind), items));
      })
    );
  }
  const profiled = hasCareerProfile(user);
  const apps = await Application.find({ userId: user._id, listingId: { $in: plain.map((l) => l._id) } })
    .select("listingId status interviewAt notes")
    .lean();
  const appBy = new Map(apps.map((a) => [String(a.listingId), { status: a.status, interviewAt: a.interviewAt, notes: a.notes || "" }]));
  return plain.map((l) => ({
    ...l,
    saved: saved.has(String(l._id)),
    application: appBy.get(String(l._id)) || null,
    match: profiled ? matchListing(user, l, similarities[String(l._id)] ?? null) : null,
  }));
}
