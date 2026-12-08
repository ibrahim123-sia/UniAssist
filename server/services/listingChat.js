// Chatbot search for jobs, scholarships and events: "Karachi mein Python
// wali internship batao", "any scholarships in Germany for MS?". Answered
// from the published listings (personalised for the student) instead of the
// university knowledge base, so no LLM tokens are spent.

import Listing from "../models/Listing.js";
import { personalize } from "./personalize.js";
import { extractSkills } from "../utils/skills.js";
import { COUNTRY_ALIASES, countriesIn } from "../utils/countries.js";

const KIND_RE = {
  job: /\b(jobs?|internships?|interns?|naukri(y[aā]n)?|vacanc(y|ies)|openings?|hiring|roles?|positions?|kaam)\b/i,
  scholarship: /\b(scholarships?|wazif[ae]|wazaif|funding|fully[- ]funded|study abroad|ms abroad|masters? abroad|bahar (?:parh|padh)ai)\b/i,
  event: /\b(events?|seminars?|workshops?|hackathons?|webinars?|career fair|job fair|meetups?|competitions?)\b/i,
};
// A request for a list, not a question about a rule ("internship credit
// hours policy" stays with the knowledge base).
const ASK_RE = /\b(batao|bataen|bataiye|bata do|dikhao|dikha do|chahiye|chahie|chahye|mil sakti|mil sakta|show|find|list|any|koi|recommend|suggest|available|open|latest|new|upcoming|for me|mere liye|suitable|best|kya hain|kaun si|which|looking for|search|dhoond)\b/i;
const NOT_LISTING_RE = /\b(credit|policy|policies|marks|grade|grading|attendance|rule|rules|refund|apply for admission|admission)\b/i;
// Fee questions ("BSCS ki fee kitni hai") belong to the knowledge base,
// unless they ask for a scholarship ("fee discount wali scholarship").
const FEE_RE = /\b(fee|fees)\b/i;

const CITIES = ["karachi", "lahore", "islamabad", "rawalpindi", "faisalabad", "peshawar", "multan", "hyderabad", "quetta", "remote"];
// Which kind of scholarship: a Master's abroad, or funding for the current BS.
const MS_RE = /\b(ms|mphil|phd|masters?|abroad|bahar|foreign|study abroad|erasmus|fulbright|chevening|daad)\b/i;
const BS_FUNDING_RE = /\b(fee|fees|discount|concession|merit|need[- ]?based|financial (aid|help|assistance)|maju|bs|semester)\b/i;

const ROMAN_URDU_RE = /\b(batao|bataen|chahiye|chahie|mujhe|koi|kya|hai|hain|wali|wala|kahan|dikhao|mere|liye|mein|ka|ki|ke)\b/i;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// → null, or { kind, city, country, internship, skills, romanUrdu }
export function detectListingQuery(text) {
  const s = String(text || "");
  if (s.length > 300 || NOT_LISTING_RE.test(s)) return null;
  if (FEE_RE.test(s) && !KIND_RE.scholarship.test(s)) return null;
  const kinds = Object.entries(KIND_RE).filter(([, re]) => re.test(s)).map(([k]) => k);
  if (kinds.length !== 1) return null;
  const words = s.trim().split(/\s+/).length;
  if (!ASK_RE.test(s) && words > 6) return null;
  const kind = kinds[0];
  const lower = s.toLowerCase();
  const city = CITIES.find((c) => new RegExp(`\\b${c}\\b`).test(lower)) || null;
  const country = countriesIn(s)[0] || null;
  return {
    kind,
    city,
    country: kind === "scholarship" ? country : null,
    scholarshipType: kind !== "scholarship" ? null : MS_RE.test(s) || country ? "ms_abroad" : BS_FUNDING_RE.test(s) ? "bs_funding" : null,
    internship: kind === "job" && /\bintern/i.test(s),
    skills: extractSkills(s, { strict: false, max: 5 }),
    romanUrdu: ROMAN_URDU_RE.test(s),
  };
}

const startOfToday = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

const LABEL = {
  job: { en: ["job", "jobs"], ru: ["job", "jobs"] },
  scholarship: { en: ["scholarship", "scholarships"], ru: ["scholarship", "scholarships"] },
  event: { en: ["event", "events"], ru: ["event", "events"] },
};

function baseFilter(user, q) {
  const { kind } = q;
  const filter = { status: "published", kind };
  const and = [];
  if (kind === "event") {
    and.push({ $or: [{ eventEndDate: { $gte: startOfToday() } }, { eventEndDate: null, eventDate: { $gte: startOfToday() } }] });
  } else {
    and.push({ $or: [{ deadline: null }, { deadline: { $gte: startOfToday() } }] });
    if (q.scholarshipType) and.push({ scholarshipType: q.scholarshipType });
    if (user?.program) and.push({ $or: [{ programs: { $size: 0 } }, { programs: { $exists: false } }, { programs: user.program }] });
  }
  return { filter, and };
}

// The query's own filters, loosest last (so we can relax them one by one).
function queryFilters(q) {
  const out = [];
  if (q.internship) out.push({ $or: [{ employmentType: /intern/i }, { title: /intern/i }] });
  if (q.city) {
    const re = new RegExp(q.city === "remote" ? "remote" : `\\b${q.city}`, "i");
    out.push({ $or: [{ location: re }, { employmentType: re }, { title: re }] });
  }
  if (q.country) {
    const names = COUNTRY_ALIASES[q.country].map(escapeRe).join("|");
    const re = new RegExp(`\\b(${names})\\b`, "i");
    out.push({ $or: [{ country: re }, { location: re }, { title: re }] });
  }
  if (q.skills.length) {
    const re = new RegExp(q.skills.map(escapeRe).join("|"), "i");
    out.push({ $or: [{ skills: { $in: q.skills } }, { title: re }, { description: re }] });
  }
  return out;
}

const shortDate = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// → { content, listings } — the chat reply and the cards shown under it.
export async function answerListingQuery(user, q) {
  const { filter, and } = baseFilter(user, q);
  const extra = queryFilters(q);
  let results = [];
  let relaxed = false;
  // Try all filters, then drop the last one at a time until something matches.
  for (let n = extra.length; n >= 0; n--) {
    const where = { ...filter, $and: [...and, ...extra.slice(0, n)] };
    const projection = { createdBy: 0, extractedBy: 0, __v: 0, submittedBy: 0, source: 0 };
    results =
      q.kind === "event"
        ? await Listing.find(where).select(projection).sort({ eventDate: 1 }).limit(60)
        : await Listing.findDeadlineFirst(where, projection, 60);
    if (results.length) {
      relaxed = n < extra.length;
      break;
    }
  }

  const ru = q.romanUrdu;
  const [one, many] =
    q.scholarshipType === "ms_abroad"
      ? ["MS scholarship", "MS scholarships"]
      : q.scholarshipType === "bs_funding"
        ? [ru ? "fee scholarship" : "fee scholarship", ru ? "fee scholarships" : "fee scholarships"]
        : LABEL[q.kind][ru ? "ru" : "en"];
  if (!results.length) {
    return {
      content: ru
        ? `Abhi koi khula ${one} nahi hai. Naye ${many} aate hi aap ko ${q.kind === "event" ? "Events" : q.kind === "job" ? "Jobs" : "Scholarships"} page par dikh jayenge.`
        : `There are no open ${many} right now. New ones will appear on the ${q.kind === "event" ? "Events" : q.kind === "job" ? "Jobs" : "Scholarships"} page as soon as they're published.`,
      listings: [],
    };
  }

  const personal = await personalize(user, results);
  const scored = personal.some((l) => l.match);
  if (scored) personal.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
  const top = personal.slice(0, 5);

  const where = [q.internship ? (ru ? "internship" : "internships") : null, q.city && q.city !== "remote" ? (ru ? `${q.city[0].toUpperCase()}${q.city.slice(1)} mein` : `in ${q.city[0].toUpperCase()}${q.city.slice(1)}`) : null, q.city === "remote" ? "remote" : null, q.country ? (ru ? `${q.country} ke liye` : `for ${q.country}`) : null, q.skills.length ? (ru ? `${q.skills.join(", ")} wali` : `with ${q.skills.join(", ")}`) : null]
    .filter(Boolean)
    .join(" ");
  const head = relaxed
    ? ru
      ? `Bilkul aisi ${many} abhi nahi mili, lekin yeh ${top.length} sab se qareeb hain:`
      : `I couldn't find exact matches${where ? ` (${where})` : ""}, but these ${top.length} are the closest:`
    : ru
      ? `Yeh ${top.length} ${top.length === 1 ? one : many}${where ? ` ${where}` : ""} aap ke liye hain${scored ? " (aap ke profile ke match ke hisaab se)" : ""}:`
      : `Here ${top.length === 1 ? "is" : "are"} ${top.length} ${top.length === 1 ? one : many}${where ? ` ${where}` : ""} for you${scored ? ", best match first" : ""}:`;

  const lines = top.map((l) => {
    const bits = [l.organization, l.location].filter(Boolean);
    if (l.match) bits.push(`${l.match.score}% match`);
    if (l.kind === "event" && l.eventDate) bits.push(shortDate(l.eventDate));
    else if (l.deadline) bits.push(`${ru ? "deadline" : "closes"} ${shortDate(l.deadline)}`);
    return `- **${l.title}**${bits.length ? ` — ${bits.join(" · ")}` : ""}`;
  });
  const tail = scored
    ? ru
      ? "Card par click kar ke detail, match ki wajah aur apply ki madad dekhein."
      : "Tap a card for details, why it matches, and help applying."
    : ru
      ? "Tip: Career Profile bhar dein to har ek ka match score aur missing skills bhi dikhenge."
      : "Tip: fill in your Career Profile to see a match score and missing skills for each one.";

  return {
    content: [head, "", ...lines, "", tail].join("\n"),
    listings: top.map((l) => ({
      _id: l._id,
      kind: l.kind,
      title: l.title,
      organization: l.organization || null,
      location: l.location || null,
      deadline: l.deadline || null,
      eventDate: l.eventDate || null,
      score: l.match?.score ?? null,
    })),
  };
}
