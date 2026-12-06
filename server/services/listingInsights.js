// Personalised view of jobs, scholarships and events for one student:
//   - criteria read from a listing's text (skills, min CGPA / IELTS / years
//     of experience) when the admin didn't set them,
//   - a match score (0-100) with the reasons behind it and what's missing,
//   - a scholarship eligibility check,
//   - the MS-abroad plan (which scholarships open when, and what to do by
//     when).
// Everything here is plain rules on top of an optional semantic similarity
// from the AI service, so it costs no LLM tokens and still works when the AI
// service is down.

import { extractSkills, countSkills, normalizeSkillList, skillKey, SOFT_SKILLS, GENERIC_SKILLS } from "../utils/skills.js";
import { countryMatches } from "../utils/countries.js";

// ------------------------------------------------------------ text parsing

const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const numberFrom = (value) => {
  if (value == null) return null;
  const word = WORD_NUMBERS[String(value).toLowerCase()];
  const n = word ?? parseFloat(value);
  return Number.isFinite(n) ? n : null;
};

// "minimum CGPA of 3.0/4.0", "GPA 2.8 or above", "3.0 CGPA"
export function parseMinCgpa(text) {
  const s = String(text || "");
  const patterns = [
    /\b(?:c\.?\s?gpa|gpa|cumulative grade point average|grade point average)\b[^0-9\n]{0,40}?(\d(?:\.\d{1,2})?)(?:\s*(?:\/|out of)\s*4(?:\.0{1,2})?)?/i,
    /\b(\d\.\d{1,2})\s*(?:\/|out of)\s*4(?:\.0{1,2})?\s*(?:c\.?\s?gpa|gpa)?/i,
    /\b(\d\.\d{1,2})\s*(?:c\.?\s?gpa|gpa)\b/i,
  ];
  for (const re of patterns) {
    const n = numberFrom(s.match(re)?.[1]);
    if (n !== null && n >= 1.5 && n <= 4) return n;
  }
  return null;
}

// "IELTS 6.5 (no band below 6)", "IELTS overall band score of 7.0"
export function parseMinIelts(text) {
  const m = String(text || "").match(/\bIELTS\b[^0-9\n]{0,50}?(\d(?:\.[05])?)\b/i);
  const n = numberFrom(m?.[1]);
  return n !== null && n >= 4 && n <= 9 ? n : null;
}

// "2 years of work experience", "minimum of two years' full-time experience"
export function parseMinWorkYears(text) {
  const m = String(text || "").match(
    /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\+?\s*(?:\(\d+\)\s*)?(?:years?|yrs?)['’]?\s*(?:of\s+)?(?:full[- ]time\s+|relevant\s+|professional\s+|post[- ]graduation\s+|working\s+)*(?:work(?:ing)?\s+)?experience/i
  );
  const n = numberFrom(m?.[1]);
  return n !== null && n >= 0 && n <= 20 ? n : null;
}

// "Who we are: <company pitch>\n\nAbout the Role ..." → from "About the Role".
const INTRO_START = /^\s*(who we are|about us|about the company|our company|company overview|about [A-Z][\w&.\s-]{1,40}?)\s*:?\s*\n/i;
const ROLE_START = /\n\s*(about the (role|job|position|opportunity)|the role|role overview|job description|what you(?:'|’)ll do|your role|responsibilities|position summary)\b[^\n]{0,40}\n/i;
function stripCompanyIntro(text) {
  if (!INTRO_START.test(text)) return text;
  const m = text.match(ROLE_START);
  return m && m.index < 2500 ? text.slice(m.index) : text;
}

const listingText = (l) =>
  [l.title, l.organization, l.description, l.requirements, l.eligibility].filter(Boolean).join("\n");

// ------------------------------------------------------------ scholarship types

export const SCHOLARSHIP_TYPES = ["ms_abroad", "bs_funding"];
export const SCHOLARSHIP_GROUPS = ["maju", "government", "other"];

const POSTGRAD_RE = /\b(master'?s?|ms|msc|mphil|m\.?phil|phd|ph\.d|doctoral|postgraduate|graduate study)\b/i;
const UNDERGRAD_RE = /\b(undergraduate|bachelor'?s?|bs|bba|adp|intermediate)\b/i;
const HOME_RE = /\b(pakistan|karachi|lahore|islamabad|online|maju|sindh|punjab)\b/i;
const MAJU_RE = /muhammad ali jinnah|mohammad ali jinnah|\bmaju\b|jinnah\.edu/i;
const GOVERNMENT_RE = /\b(hec|higher education commission|ehsaas|government|govt|ministry|endowment|benazir|bisp|usaid|provincial)\b/i;

// "ms_abroad" or "bs_funding" for a scholarship the admin didn't classify.
export function scholarshipTypeOf(l) {
  if (l.extractedBy === "catalog" || l.source?.provider === "erasmus") return "ms_abroad";
  const level = `${l.degreeLevel || ""} ${l.title || ""}`;
  const postgrad = POSTGRAD_RE.test(level);
  const undergrad = UNDERGRAD_RE.test(level);
  if (postgrad && !undergrad) return "ms_abroad";
  const where = `${l.country || ""} ${l.location || ""}`.trim();
  if (where && !HOME_RE.test(where) && !undergrad) return "ms_abroad";
  return "bs_funding";
}

export function scholarshipGroupOf(l) {
  const who = `${l.organization || ""} ${l.title || ""} ${l.sourceUrl || ""}`;
  if (MAJU_RE.test(who)) return "maju";
  if (GOVERNMENT_RE.test(who)) return "government";
  return "other";
}

// ------------------------------------------------------------ event topics

// What an event is about, in the words students use for their interests.
export const TOPICS = [
  ["AI", /\b(ai|a\.i\.|artificial intelligence|machine learning|deep learning|llms?|generative|gen ?ai|chatgpt|neural)\b/i],
  ["Web development", /\b(web|mern|react|frontend|front-end|full[- ]?stack|javascript|node\.?js)\b/i],
  ["Mobile apps", /\b(mobile|android|ios|flutter|react native|app development)\b/i],
  ["Data science", /\b(data science|data analy\w*|analytics|big data|datathon|visuali[sz]ation)\b/i],
  ["Cybersecurity", /\b(cyber|security|hacking|ctf|capture the flag)\b/i],
  ["Cloud", /\b(cloud|aws|azure|gcp|devops|kubernetes)\b/i],
  ["Entrepreneurship", /\b(startup|start-up|entrepreneur\w*|pitch|incubat\w*|founder|venture)\b/i],
  ["Career", /\b(career|job fair|jobs?|recruit\w*|internships?|cv|resume|interview|placement|employer)\b/i],
  ["Higher studies", /\b(higher stud\w*|scholarships?|masters?|abroad|ms|phd|gre|ielts|study in)\b/i],
  ["Research", /\b(research|thesis|publication|conference|fyp|final year project|symposium)\b/i],
  ["Business", /\b(business|case competition|finance|marketing|fintech|management|bba)\b/i],
  ["Game development", /\b(game|gaming|unity|unreal)\b/i],
  ["Competitions", /\b(hackathon|competition|contest|olympiad|challenge)\b/i],
  ["Design", /\b(design|ui|ux|figma|graphic)\b/i],
];

export function topicsIn(text) {
  const s = String(text || "");
  return TOPICS.filter(([, re]) => re.test(s)).map(([name]) => name);
}

// Fill what the admin left empty. Mutates and returns the listing-like
// object (also used on the mongoose document in the model's hook).
export function deriveListingCriteria(listing) {
  if (listing.kind === "event") {
    // Events: topics (AI, Career…) plus any skills named; the admin can edit
    // them as "Topics".
    if (!listing.skills || listing.skills.length === 0) {
      const text = [listing.title, listing.organization, listing.description].filter(Boolean).join("\n");
      const topics = topicsIn(text);
      // A named skill already covered by a topic ("Artificial Intelligence"
      // under "AI") isn't repeated.
      const skills = extractSkills(text, { max: 4 }).filter((sk) => !topicsIn(sk).some((t) => topics.includes(t)));
      listing.skills = [...new Set([...topics, ...skills])].slice(0, 8);
    } else {
      listing.skills = normalizeSkillList(listing.skills);
    }
    return listing;
  }
  if (!listing.skills || listing.skills.length === 0) {
    // The requirements say what the role needs; a description often starts
    // with the company's own pitch ("we build AI for sales teams"), so it's
    // only used when there are no requirements.
    if (listing.requirements) {
      const text = [listing.title, listing.requirements, listing.kind === "scholarship" ? listing.eligibility : null]
        .filter(Boolean)
        .join("\n");
      listing.skills = extractSkills(text, { max: 12 });
    } else if (listing.title || listing.description) {
      // No requirements section: skip a leading "Who we are / About us"
      // pitch; generic business words must be repeated to count.
      const body = stripCompanyIntro(listing.description || "");
      const inTitle = new Set(extractSkills(listing.title || "", { strict: false }));
      listing.skills = countSkills(`${listing.title || ""}\n${body}`)
        .filter((s) => inTitle.has(s.name) || s.count >= (GENERIC_SKILLS.has(s.name) ? 2 : 1))
        .slice(0, 10)
        .map((s) => s.name);
    }
  } else {
    listing.skills = normalizeSkillList(listing.skills);
  }
  if (listing.kind === "scholarship") {
    if (!listing.scholarshipType) listing.scholarshipType = scholarshipTypeOf(listing);
    if (listing.scholarshipType === "bs_funding") {
      if (!listing.scholarshipGroup) listing.scholarshipGroup = scholarshipGroupOf(listing);
    } else {
      listing.scholarshipGroup = null;
    }
    const criteriaText = [listing.eligibility, listing.requirements, listing.description].filter(Boolean).join("\n");
    if (listing.minCgpa == null) listing.minCgpa = parseMinCgpa(criteriaText);
    if (listing.minIelts == null) listing.minIelts = parseMinIelts(criteriaText);
    if (listing.minWorkYears == null) listing.minWorkYears = parseMinWorkYears(criteriaText);
  }
  return listing;
}

// ------------------------------------------------------------ profile

// Typed skills + skills found in the CV, de-duplicated.
export const profileSkills = (profile) =>
  normalizeSkillList([...(profile?.skills || []), ...(profile?.cvSkills || [])], 80);

const hasAny = (arr) => Array.isArray(arr) && arr.length > 0;

// Has the student filled in enough for a meaningful score?
export function profileCompleteness(profile) {
  const p = profile || {};
  const checks = [
    { key: "semester", done: p.semester != null, label: "your semester" },
    { key: "skills", done: profileSkills(p).length >= 3, label: "at least 3 skills (or upload your CV)" },
    { key: "interests", done: hasAny(p.interests), label: "your interests" },
    { key: "cities", done: hasAny(p.preferredCities), label: "the cities you'd work in" },
    { key: "cgpa", done: p.cgpa != null, label: "your CGPA" },
  ];
  if (p.planningMsAbroad) {
    checks.push({ key: "english", done: p.englishScore != null, label: "your IELTS/TOEFL score (or plan)" });
    checks.push({ key: "msField", done: !!p.msField, label: "the field you want to study" });
  }
  const done = checks.filter((c) => c.done).length;
  return {
    percent: Math.round((done / checks.length) * 100),
    missing: checks.filter((c) => !c.done).map((c) => c.label),
  };
}

// One text describing the student, for the semantic similarity.
export function profileText(user, kind) {
  const p = user?.careerProfile || {};
  const parts = [];
  if (user?.program) parts.push(user.program);
  if (kind === "scholarship" && p.msField) parts.push(`Masters in ${p.msField}`);
  if (hasAny(p.interests)) parts.push(`Interests: ${p.interests.join(", ")}`);
  const skills = profileSkills(p);
  if (skills.length) parts.push(`Skills: ${skills.join(", ")}`);
  if (kind !== "scholarship" && hasAny(p.jobTypes)) parts.push(p.jobTypes.join(", "));
  return parts.join(". ");
}

// Short text per listing for the similarity (title + skills + start of the
// description is plenty; the whole ad only adds noise).
export const listingSimilarityText = (l) =>
  [l.title, hasAny(l.skills) ? `Skills: ${l.skills.join(", ")}` : "", l.degreeLevel, l.country, (l.description || "").slice(0, 600)]
    .filter(Boolean)
    .join(". ");

// ------------------------------------------------------------ English tests

// Approximate IELTS band for a TOEFL iBT / PTE / Duolingo score (published
// concordance tables, rounded down — so we never over-promise).
const TOEFL_TO_IELTS = [[115, 8.5], [110, 8], [102, 7.5], [94, 7], [79, 6.5], [60, 6], [46, 5.5], [35, 5]];
const PTE_TO_IELTS = [[83, 8.5], [79, 8], [73, 7.5], [65, 7], [58, 6.5], [51, 6], [43, 5.5], [36, 5]];
const DUOLINGO_TO_IELTS = [[135, 8], [125, 7.5], [115, 7], [105, 6.5], [95, 6], [85, 5.5], [75, 5]];

export function ieltsEquivalent(test, score) {
  if (score == null || !test) return null;
  if (test === "IELTS") return score;
  const table = test === "TOEFL" ? TOEFL_TO_IELTS : test === "PTE" ? PTE_TO_IELTS : test === "Duolingo" ? DUOLINGO_TO_IELTS : null;
  if (!table) return null;
  for (const [min, band] of table) if (score >= min) return band;
  return 4.5;
}

// ------------------------------------------------------------ eligibility

// Scholarships only. → { status: "eligible" | "not_eligible" | "check",
// label, reasons: [{ok, text}], missing: [string] }
export function scholarshipEligibility(profile, listing) {
  const p = profile || {};
  const reasons = [];
  const missing = [];
  let fail = false;
  let unknown = false;

  if (listing.minCgpa != null) {
    if (p.cgpa == null) {
      unknown = true;
      missing.push(`Add your CGPA (needs ${listing.minCgpa.toFixed(2)})`);
    } else if (p.cgpa >= listing.minCgpa) {
      reasons.push({ ok: true, text: `CGPA ${p.cgpa.toFixed(2)} meets the ${listing.minCgpa.toFixed(2)} minimum` });
    } else {
      fail = true;
      reasons.push({ ok: false, text: `Needs CGPA ${listing.minCgpa.toFixed(2)}; you have ${p.cgpa.toFixed(2)}` });
    }
  }

  if (listing.minIelts != null) {
    const band = ieltsEquivalent(p.englishTest, p.englishScore);
    if (band == null) {
      unknown = true;
      missing.push(`Take IELTS (needs ${listing.minIelts}) or TOEFL/PTE`);
    } else if (band >= listing.minIelts) {
      reasons.push({ ok: true, text: `${p.englishTest} ${p.englishScore} meets IELTS ${listing.minIelts}` });
    } else {
      fail = true;
      reasons.push({ ok: false, text: `Needs IELTS ${listing.minIelts}; your ${p.englishTest} ${p.englishScore} ≈ ${band}` });
    }
  }

  if (listing.minWorkYears != null && listing.minWorkYears > 0) {
    const years = p.workExperienceYears;
    if (years == null) {
      unknown = true;
      missing.push(`Needs ${listing.minWorkYears} year${listing.minWorkYears === 1 ? "" : "s"} of work experience`);
    } else if (years >= listing.minWorkYears) {
      reasons.push({ ok: true, text: `${years} years of experience (needs ${listing.minWorkYears})` });
    } else {
      fail = true;
      reasons.push({
        ok: false,
        text: `Needs ${listing.minWorkYears} year${listing.minWorkYears === 1 ? "" : "s"} of work experience; you have ${years}`,
      });
    }
  }

  const status = fail ? "not_eligible" : unknown ? "check" : "eligible";
  const nothingStated = listing.minCgpa == null && listing.minIelts == null && !(listing.minWorkYears > 0);
  const label =
    status === "eligible"
      ? nothingStated ? "No fixed criteria" : "You're eligible"
      : status === "not_eligible"
        ? "Not eligible yet"
        : "Check eligibility";
  return { status, label, reasons, missing };
}

// ------------------------------------------------------------ match score

const clamp01 = (n) => Math.max(0, Math.min(1, n));
// MiniLM cosine for related short texts sits around 0.15-0.65.
const similarityScore = (sim) => (typeof sim === "number" ? clamp01((sim - 0.15) / 0.45) : null);

const CITY_ALIASES = { isb: "islamabad", khi: "karachi", lhr: "lahore", pindi: "rawalpindi" };
const normCity = (c) => {
  const s = String(c || "").trim().toLowerCase();
  return CITY_ALIASES[s] || s;
};
const isRemote = (text) => /\bremote\b|work from home|\bwfh\b/i.test(String(text || ""));

function locationFit(profile, listing) {
  const cities = (profile.preferredCities || []).map(normCity).filter(Boolean);
  if (!cities.length) return { score: 0.7, reason: null };
  const where = String(listing.location || "").toLowerCase();
  const wantsRemote = cities.includes("remote");
  if (wantsRemote && isRemote(`${listing.location} ${listing.employmentType}`)) {
    return { score: 1, reason: "Remote, as you prefer" };
  }
  const city = cities.find((c) => c !== "remote" && where.includes(c));
  if (city) return { score: 1, reason: `In ${city[0].toUpperCase()}${city.slice(1)}` };
  if (!where) return { score: 0.6, reason: null };
  return { score: 0.25, reason: null, miss: `Not in your preferred cities (${listing.location})` };
}

const JOB_TYPE_PATTERNS = {
  Internship: /intern/i,
  "Full-time": /full[- ]?time|permanent/i,
  "Part-time": /part[- ]?time/i,
  Remote: /remote/i,
  Contract: /contract|freelance/i,
};

function jobTypeFit(profile, listing) {
  const types = profile.jobTypes || [];
  const text = `${listing.employmentType || ""} ${listing.title || ""}`;
  if (!types.length) return { score: 0.7, reason: null };
  const hit = types.find((t) => JOB_TYPE_PATTERNS[t]?.test(text));
  if (hit) return { score: 1, reason: `${hit}, as you prefer` };
  if (!listing.employmentType) return { score: 0.6, reason: null };
  return { score: 0.3, reason: null };
}

// Seniority the student can't have yet (senior/lead/manager roles or 3+
// years asked) pulls the score down for a student.
function seniorityPenalty(profile, listing) {
  const title = String(listing.title || "");
  const years = parseMinWorkYears(listingText(listing));
  const have = profile.workExperienceYears ?? 0;
  if (/\b(senior|sr\.?|lead|principal|staff|head|manager|director|architect|experienced|mid[- ]level)\b/i.test(title) && have < 3) {
    return { factor: 0.65, miss: "A senior role: usually needs a few years of experience" };
  }
  if (years != null && years > have + 1) {
    return { factor: years >= 3 ? 0.65 : 0.8, miss: `Asks for ${years}+ years of experience` };
  }
  // "Engineer II / III": a second or third level role, not an entry one.
  if (/\b(ii|iii|iv)\b/i.test(title) && have < 2) {
    return { factor: 0.8, miss: "A level II+ role: some experience usually expected" };
  }
  return { factor: 1, miss: null };
}

function skillsFit(profile, listing) {
  const mine = new Set(profileSkills(profile).map(skillKey));
  // Generic business words only count when the role is about them ("Sales
  // Executive"); otherwise they come from the company's pitch.
  const title = String(listing.title || "").toLowerCase();
  const wanted = (listing.skills || []).filter(
    (s) => !SOFT_SKILLS.has(s) && (!GENERIC_SKILLS.has(s) || title.includes(s.toLowerCase().split(" ")[0]))
  );
  if (!wanted.length) return { score: mine.size ? 0.5 : 0.4, matched: [], missing: [] };
  const matched = wanted.filter((s) => mine.has(skillKey(s)));
  const missing = wanted.filter((s) => !mine.has(skillKey(s)));
  // Matching ~75% of what an ad lists (counting at most 6) is already a
  // strong fit.
  const ratio = matched.length / Math.min(wanted.length, 6);
  return { score: clamp01(ratio / 0.75) * 0.85 + (matched.length ? 0.15 : 0), matched, missing };
}

const programFit = (user, listing) => {
  if (!hasAny(listing.programs)) return { score: 0.6, reason: null };
  return listing.programs.includes(user?.program)
    ? { score: 1, reason: `Picked for ${user.program} students` }
    : { score: 0.2, reason: null };
};

// Weighted sum where a missing part (no similarity) hands its weight to the
// others.
const weighted = (parts) => {
  const present = parts.filter((p) => p.score !== null && p.score !== undefined);
  const total = present.reduce((a, p) => a + p.weight, 0) || 1;
  return present.reduce((a, p) => a + p.score * p.weight, 0) / total;
};

const scoreLabel = (score) => (score >= 75 ? "Great match" : score >= 55 ? "Good match" : score >= 35 ? "Partial match" : "Low match");

function countryFit(profile, listing) {
  const targets = (profile.targetCountries || []).filter(Boolean);
  if (!targets.length) return { score: 0.7, reason: null };
  const where = [listing.country, listing.location, listing.title].filter(Boolean).join(" ");
  if (!where) return { score: 0.5, reason: null };
  return targets.some((t) => countryMatches(t, where))
    ? { score: 1, reason: `In ${listing.country || listing.location}, where you want to study` }
    : { score: 0.3, reason: null };
}

const isMasters = (listing) => /master|\bms\b|\bmsc\b|\bmphil\b|postgraduate/i.test(`${listing.degreeLevel || ""} ${listing.title || ""}`);

// → { score, label, reasons: [string], missing: [string], eligibility? }
export function matchListing(user, listing, similarity = null) {
  const profile = user?.careerProfile || {};
  const sim = similarityScore(similarity);

  if (listing.kind === "scholarship" && listing.scholarshipType === "bs_funding") {
    const eligibility = scholarshipEligibility(profile, listing);
    const program = programFit(user, listing);
    const nothingStated = listing.minCgpa == null && listing.minIelts == null && !(listing.minWorkYears > 0);
    const eligibilityScore = nothingStated ? 0.75 : { eligible: 1, check: 0.6, not_eligible: 0.1 }[eligibility.status];
    const raw = weighted([
      { score: eligibilityScore, weight: 55 },
      { score: sim, weight: 25 },
      { score: program.score, weight: 20 },
    ]);
    const score = Math.round(raw * 100);
    const reasons = [
      listing.scholarshipGroup === "maju" ? "MAJU's own scholarship" : null,
      ...eligibility.reasons.filter((r) => r.ok).map((r) => r.text),
      program.reason,
    ].filter(Boolean);
    const missing = [...eligibility.reasons.filter((r) => !r.ok).map((r) => r.text), ...eligibility.missing];
    return { score, label: scoreLabel(score), reasons: reasons.slice(0, 4), missing: missing.slice(0, 4), eligibility };
  }

  if (listing.kind === "scholarship") {
    const eligibility = scholarshipEligibility(profile, listing);
    const country = countryFit(profile, listing);
    const nothingStated = listing.minCgpa == null && listing.minIelts == null && !(listing.minWorkYears > 0);
    const eligibilityScore = nothingStated ? 0.8 : { eligible: 1, check: 0.6, not_eligible: 0.1 }[eligibility.status];
    const degree = profile.planningMsAbroad ? (isMasters(listing) ? 1 : 0.4) : 0.7;
    const program = programFit(user, listing);
    const raw = weighted([
      { score: eligibilityScore, weight: 30 },
      { score: sim, weight: 40 },
      { score: country.score, weight: 15 },
      { score: degree, weight: 10 },
      { score: program.score, weight: 5 },
    ]);
    const score = Math.round(raw * 100);
    const reasons = [
      ...eligibility.reasons.filter((r) => r.ok).map((r) => r.text),
      country.reason,
      profile.planningMsAbroad && isMasters(listing) ? "For a Master's, as you plan" : null,
      program.reason,
      sim !== null && sim >= 0.6 && profile.msField ? `Fits your field (${profile.msField})` : null,
    ].filter(Boolean);
    const missing = [...eligibility.reasons.filter((r) => !r.ok).map((r) => r.text), ...eligibility.missing];
    return { score, label: scoreLabel(score), reasons: reasons.slice(0, 4), missing: missing.slice(0, 4), eligibility };
  }

  if (listing.kind === "event") {
    // The student's interests and skills, in topic words ("Machine
    // Learning" → AI) and as written.
    const mine = new Set([
      ...topicsIn([...(profile.interests || []), ...profileSkills(profile)].join(", ")),
      ...normalizeSkillList([...(profile.interests || []), ...profileSkills(profile)]),
      ...(profile.planningMsAbroad ? ["Higher studies"] : []),
      ...((profile.semester ?? 0) >= 6 ? ["Career"] : []),
      ...((profile.semester ?? 0) >= 7 ? ["Research"] : []), // FYP year
    ].map((t) => t.toLowerCase()));
    const eventTopics = listing.skills || [];
    const shared = eventTopics.filter((t) => mine.has(String(t).toLowerCase()));
    // One shared topic already makes an event relevant; more topics add a bit.
    const overlap = !eventTopics.length ? null : shared.length ? clamp01(0.7 + (0.3 * shared.length) / eventTopics.length) : 0;
    // Final-year students: careers and higher studies matter most.
    const senior = (profile.semester ?? 0) >= 6 || profile.planningMsAbroad;
    const stageFit = senior && eventTopics.some((t) => ["Career", "Higher studies", "Research"].includes(t)) ? 1 : null;
    const score = Math.round(
      weighted([{ score: overlap, weight: 50 }, { score: sim, weight: 30 }, { score: stageFit, weight: 20 }]) * 100
    );
    const reasons = [];
    if (shared.length) reasons.push(`About ${shared.slice(0, 3).join(", ")}, which you're into`);
    if (stageFit) reasons.push("Useful in your final year");
    if (!shared.length && sim !== null && sim >= 0.6) reasons.push("Close to your interests");
    return { score, label: scoreLabel(score), reasons, missing: [] };
  }

  // Jobs
  const skills = skillsFit(profile, listing);
  const location = locationFit(profile, listing);
  const jobType = jobTypeFit(profile, listing);
  const program = programFit(user, listing);
  const seniority = seniorityPenalty(profile, listing);
  const raw = weighted([
    { score: skills.score, weight: 40 },
    { score: sim, weight: 25 },
    { score: location.score, weight: 12 },
    { score: jobType.score, weight: 10 },
    { score: program.score, weight: 13 },
  ]) * seniority.factor;
  const score = Math.round(raw * 100);
  const reasons = [
    skills.matched.length ? `You know ${skills.matched.slice(0, 4).join(", ")}${skills.matched.length > 4 ? " and more" : ""}` : null,
    location.reason,
    jobType.reason,
    program.reason,
  ].filter(Boolean);
  const missing = [
    ...(skills.missing.length ? [`Learn: ${skills.missing.slice(0, 4).join(", ")}`] : []),
    seniority.miss,
    location.miss,
  ].filter(Boolean);
  return { score, label: scoreLabel(score), reasons: reasons.slice(0, 4), missing: missing.slice(0, 3), missingSkills: skills.missing.slice(0, 6) };
}

// ------------------------------------------------------------ MS-abroad plan

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (d) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const utcDate = (y, m, d = 1) => new Date(Date.UTC(y, m, d));
const addMonths = (date, n) => utcDate(date.getUTCFullYear(), date.getUTCMonth() + n, Math.min(date.getUTCDate(), 28));

// Next application window for a scholarship: an exact deadline if one is set
// and still ahead, else the next yearly cycle. → { opens, closes, exact } or null
export function nextWindow(listing, now = new Date()) {
  const today = utcDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (listing.deadline && new Date(listing.deadline) >= today) {
    const closes = new Date(listing.deadline);
    let opens = null;
    if (listing.cycleOpens) {
      opens = utcDate(closes.getUTCFullYear(), listing.cycleOpens - 1);
      if (opens > closes) opens = utcDate(closes.getUTCFullYear() - 1, listing.cycleOpens - 1);
    }
    return { opens, closes, exact: true };
  }
  if (!listing.cycleCloses) return null;
  // Close at the end of the closing month; roll to next year once it's past.
  let year = today.getUTCFullYear();
  let closes = utcDate(year, listing.cycleCloses, 0);
  if (closes < today) closes = utcDate(++year, listing.cycleCloses, 0);
  let opens = null;
  if (listing.cycleOpens) {
    opens = utcDate(closes.getUTCFullYear(), listing.cycleOpens - 1);
    if (opens > closes) opens = utcDate(closes.getUTCFullYear() - 1, listing.cycleOpens - 1);
  }
  return { opens, closes, exact: false };
}

// The plan for one student: each MS scholarship's next window plus the
// steps to be ready (English test, documents) with dates, soonest first.
export function buildMsPlan(user, scholarships, now = new Date()) {
  const profile = user?.careerProfile || {};
  const band = ieltsEquivalent(profile.englishTest, profile.englishScore);
  const items = [];
  for (const l of scholarships) {
    const window = nextWindow(l, now);
    if (!window) continue;
    // Listings already personalised (with the semantic similarity) keep
    // their score; otherwise rules only.
    const match = l.match || matchListing(user, l);
    const steps = [];
    const prepBy = addMonths(window.closes, -1);
    const testBy = addMonths(window.closes, -3);
    if (l.minIelts != null && (band == null || band < l.minIelts)) {
      steps.push({
        by: testBy,
        text: band == null ? `Take IELTS (needs ${l.minIelts}) by ${monthName(testBy)}` : `Improve IELTS to ${l.minIelts} by ${monthName(testBy)}`,
      });
    }
    steps.push({ by: prepBy, text: `Have your SOP, CV, transcripts and recommendation letters ready by ${monthName(prepBy)}` });
    if (window.opens && window.opens > now) steps.push({ by: window.opens, text: `Applications open ${monthName(window.opens)}: apply early` });
    steps.sort((a, b) => a.by - b.by);
    items.push({
      listing: {
        _id: l._id,
        title: l.title,
        organization: l.organization,
        country: l.country,
        fundingType: l.fundingType,
        deadline: l.deadline,
      },
      opens: window.opens,
      closes: window.closes,
      exact: window.exact,
      match,
      steps: steps.map((s) => ({ by: s.by, text: s.text, done: false })),
    });
  }
  items.sort((a, b) => a.closes - b.closes);
  return items;
}
