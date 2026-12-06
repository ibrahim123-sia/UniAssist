import Listing from "../models/Listing.js";

// Listings saved before skills / scholarship criteria existed get them read
// from their text once (the model's save hook does the work). Cheap: only
// listings that have never had the `skills` field are touched.
export async function backfillListingInsights() {
  const old = await Listing.find({
    $or: [
      { skills: { $exists: false } },
      { kind: "scholarship", scholarshipType: { $in: [null] } },
      { kind: "event", skills: { $size: 0 } },
    ],
  }).limit(2000);
  let done = 0;
  for (const listing of old) {
    try {
      listing.skills = [];
      listing.markModified("skills");
      await listing.save();
      done++;
    } catch (error) {
      console.warn(`backfill: listing ${listing._id} skipped: ${error.message}`);
    }
  }
  if (done) console.log(`Listings: read skills/criteria for ${done} older listing(s)`);
  return done;
}
