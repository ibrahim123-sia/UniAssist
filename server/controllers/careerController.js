import User from "../models/User.js";
import { documentText } from "../services/pythonClient.js";
import { extractSkills, normalizeSkillList } from "../utils/skills.js";
import { profileCompleteness } from "../services/listingInsights.js";

// Student career profile: what the jobs/scholarships match score, the
// eligibility check and the MS-abroad plan are worked out from.

export const JOB_TYPES = ["Internship", "Full-time", "Part-time", "Remote", "Contract"];
export const ENGLISH_TESTS = { IELTS: [0, 9], TOEFL: [0, 120], PTE: [10, 90], Duolingo: [10, 160] };
const MAX_CV_TEXT = 20000;

// A list of short strings, trimmed and de-duplicated. undefined = not sent;
// null = not a list.
const strList = (value, { max = 20, len = 60 } = {}) => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return null;
  const out = [];
  const seen = new Set();
  for (const v of value) {
    if (typeof v !== "string") continue;
    const s = v.trim().replace(/\s+/g, " ").slice(0, len);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
};

// undefined = not sent; null = cleared; NaN = invalid.
const numberIn = (value, min, max, { integer = false, decimals = 2 } = {}) => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return NaN;
  if (integer) return Number.isInteger(n) ? n : NaN;
  return Math.round(n * 10 ** decimals) / 10 ** decimals;
};

// Request body → { fields } or { error }. Only keys present are changed.
// `currentTest` validates a score sent without its test name.
function pickProfile(body, currentTest) {
  const b = body || {};
  const f = {};

  const numbers = [
    ["semester", numberIn(b.semester, 1, 12, { integer: true }), "semester must be a whole number from 1 to 12"],
    ["cgpa", numberIn(b.cgpa, 0, 4), "cgpa must be between 0 and 4"],
    ["workExperienceYears", numberIn(b.workExperienceYears, 0, 40, { decimals: 1 }), "workExperienceYears must be between 0 and 40"],
  ];
  for (const [key, value, message] of numbers) {
    if (value === undefined) continue;
    if (Number.isNaN(value)) return { error: message };
    f[key] = value;
  }

  const lists = [
    ["interests", strList(b.interests, { max: 20, len: 40 })],
    ["preferredCities", strList(b.preferredCities, { max: 10, len: 40 })],
    ["targetCountries", strList(b.targetCountries, { max: 10, len: 40 })],
  ];
  for (const [key, value] of lists) {
    if (value === undefined) continue;
    if (value === null) return { error: `${key} must be a list` };
    f[key] = value;
  }

  if (b.skills !== undefined) {
    if (!Array.isArray(b.skills)) return { error: "skills must be a list" };
    f.skills = normalizeSkillList(b.skills.filter((s) => typeof s === "string"), 40);
  }
  if (b.jobTypes !== undefined) {
    if (!Array.isArray(b.jobTypes) || b.jobTypes.some((t) => !JOB_TYPES.includes(t))) {
      return { error: `jobTypes must be a list of: ${JOB_TYPES.join(", ")}` };
    }
    f.jobTypes = [...new Set(b.jobTypes)];
  }
  if (b.planningMsAbroad !== undefined) {
    if (typeof b.planningMsAbroad !== "boolean") return { error: "planningMsAbroad must be true or false" };
    f.planningMsAbroad = b.planningMsAbroad;
  }
  if (b.msField !== undefined) {
    if (b.msField !== null && typeof b.msField !== "string") return { error: "msField must be text" };
    f.msField = b.msField?.trim().slice(0, 120) || null;
  }

  if (b.englishTest !== undefined) {
    const test = b.englishTest || null;
    if (test !== null && !ENGLISH_TESTS[test]) {
      return { error: `englishTest must be one of: ${Object.keys(ENGLISH_TESTS).join(", ")}` };
    }
    f.englishTest = test;
    if (test === null) f.englishScore = null;
  }
  if (b.englishScore !== undefined && f.englishTest !== null) {
    const test = f.englishTest ?? currentTest;
    const range = ENGLISH_TESTS[test];
    if (!range && b.englishScore !== null && b.englishScore !== "") {
      return { error: "Pick the English test before entering a score" };
    }
    const score = numberIn(b.englishScore, ...(range || [0, 200]), { decimals: 1 });
    if (Number.isNaN(score)) return { error: `englishScore must be between ${range[0]} and ${range[1]}` };
    f.englishScore = score;
  }
  return { fields: f };
}

const EMPTY_PROFILE = {
  semester: null,
  cgpa: null,
  skills: [],
  interests: [],
  preferredCities: [],
  jobTypes: [],
  englishTest: null,
  englishScore: null,
  workExperienceYears: null,
  planningMsAbroad: false,
  msField: null,
  targetCountries: [],
  cvFileName: null,
  cvSkills: [],
  updatedAt: null,
};

const view = (user) => {
  const raw = user.careerProfile?.toObject ? user.careerProfile.toObject() : user.careerProfile || {};
  const { cvText, ...profile } = raw;
  return {
    profile: { ...EMPTY_PROFILE, ...profile },
    program: user.program,
    completeness: profileCompleteness(profile),
    options: { jobTypes: JOB_TYPES, englishTests: Object.keys(ENGLISH_TESTS) },
  };
};

const studentOnly = (req, res) => {
  if (req.user.role === "student") return true;
  res.status(403).json({ success: false, message: "The career profile is for students" });
  return false;
};

// The subdocument has to exist before dotted $set paths can go into it.
const ensureProfile = (user) =>
  user.careerProfile
    ? null
    : User.updateOne({ _id: user._id, careerProfile: { $exists: false } }, { $set: { careerProfile: {} } });

// GET /api/career/profile
export const getCareerProfile = async (req, res) => {
  if (!studentOnly(req, res)) return;
  res.json({ success: true, ...view(req.user) });
};

// PUT /api/career/profile — partial update
export const updateCareerProfile = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    const { fields, error } = pickProfile(req.body, req.user.careerProfile?.englishTest);
    if (error) return res.status(400).json({ success: false, message: error });
    const set = { "careerProfile.updatedAt": new Date() };
    for (const [k, v] of Object.entries(fields)) set[`careerProfile.${k}`] = v;
    await ensureProfile(req.user);
    const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { new: true, runValidators: true });
    res.json({ success: true, ...view(user) });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ success: false, message: "Invalid profile value" });
    }
    console.error("updateCareerProfile error:", error);
    res.status(500).json({ success: false, message: "Failed to save your profile" });
  }
};

// POST /api/career/cv (multipart `cv`) — only the text and the skills found
// in it are kept, never the file.
export const uploadCv = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    if (!req.file) return res.status(400).json({ success: false, message: "Choose a CV file to upload" });
    const ext = { "application/pdf": "pdf", "text/plain": "txt" }[req.file.mimetype] || "docx";
    let text;
    try {
      text = await documentText(req.file.buffer, `cv.${ext}`);
    } catch (error) {
      return res.status(error.status || 502).json({ success: false, message: error.message });
    }
    const cvSkills = extractSkills(text, { strict: true, max: 40 });
    await ensureProfile(req.user);
    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: {
          "careerProfile.cvText": text.slice(0, MAX_CV_TEXT),
          "careerProfile.cvFileName": String(req.file.originalname || "CV").slice(0, 120),
          "careerProfile.cvSkills": cvSkills,
          "careerProfile.updatedAt": new Date(),
        },
      },
      { new: true }
    );
    res.json({ success: true, found: cvSkills, ...view(user) });
  } catch (error) {
    console.error("uploadCv error:", error);
    res.status(500).json({ success: false, message: "Failed to read your CV" });
  }
};

// DELETE /api/career/cv
export const deleteCv = async (req, res) => {
  try {
    if (!studentOnly(req, res)) return;
    await ensureProfile(req.user);
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { "careerProfile.cvText": null, "careerProfile.cvFileName": null, "careerProfile.cvSkills": [] } },
      { new: true }
    );
    res.json({ success: true, ...view(user) });
  } catch (error) {
    console.error("deleteCv error:", error);
    res.status(500).json({ success: false, message: "Failed to remove your CV" });
  }
};
