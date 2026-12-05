import Listing, { LISTING_LIMITS, isHttpUrl } from "../models/Listing.js";
import User, { EMAIL_REGEX } from "../models/User.js";
import { notify } from "../services/notify.js";

// Public "Post an opportunity" form: an employer or MAJU's career office
// sends a job/internship or scholarship without an account. It becomes a
// draft the admin reviews; nothing is shown to students until published.

const KINDS = ["job", "scholarship"];
const TEXT = ["title", "organization", "location", "description", "requirements", "employmentType", "salary", "eligibility", "fundingType", "amount", "degreeLevel"];

const clean = (value, max) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  const s = value.trim();
  return s ? s.slice(0, max) : null;
};

// POST /api/public/opportunities
export const submitOpportunity = async (req, res) => {
  try {
    const b = req.body || {};
    // Honeypot: real people never fill this hidden field.
    if (b.website) return res.status(201).json({ success: true });
    if (!KINDS.includes(b.kind)) return res.status(400).json({ success: false, message: "Choose job or scholarship" });

    const fields = {};
    for (const key of TEXT) {
      const v = clean(b[key], LISTING_LIMITS[key]);
      if (v === undefined) return res.status(400).json({ success: false, message: `${key} must be text` });
      fields[key] = v;
    }
    if (!fields.title || fields.title.length < 4) return res.status(400).json({ success: false, message: "Enter a title" });
    if (!fields.organization) return res.status(400).json({ success: false, message: "Enter the organization's name" });
    if (!fields.description || fields.description.length < 40) {
      return res.status(400).json({ success: false, message: "Describe the opportunity (at least a few lines)" });
    }
    const applyUrl = clean(b.applyUrl, LISTING_LIMITS.applyUrl);
    if (!applyUrl || !isHttpUrl(applyUrl)) {
      return res.status(400).json({ success: false, message: "Add the link where students apply (http/https)" });
    }
    let deadline = null;
    if (b.deadline) {
      const m = String(b.deadline).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      deadline = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
      if (!deadline || Number.isNaN(deadline.getTime())) return res.status(400).json({ success: false, message: "Deadline must be a date" });
    }
    const contact = {
      name: clean(b.contactName, 120),
      email: clean(b.contactEmail, 200),
      organization: fields.organization,
      phone: clean(b.contactPhone, 40),
    };
    if (!contact.name) return res.status(400).json({ success: false, message: "Enter your name" });
    if (!contact.email || !EMAIL_REGEX.test(contact.email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email so the university can reach you" });
    }

    if (await Listing.exists({ kind: b.kind, sourceUrl: applyUrl, status: { $ne: "archived" } })) {
      return res.status(409).json({ success: false, message: "This opportunity has already been shared with the university" });
    }

    const listing = await Listing.create({
      kind: b.kind,
      ...(b.kind === "job"
        ? { employmentType: fields.employmentType, salary: fields.salary }
        : {
            eligibility: fields.eligibility,
            fundingType: fields.fundingType,
            amount: fields.amount,
            degreeLevel: fields.degreeLevel,
            scholarshipType: ["ms_abroad", "bs_funding"].includes(b.scholarshipType) ? b.scholarshipType : null,
          }),
      title: fields.title,
      organization: fields.organization,
      location: fields.location,
      description: fields.description,
      requirements: fields.requirements,
      deadline,
      applyUrl,
      sourceUrl: applyUrl,
      status: "draft",
      extractedBy: "submission",
      submittedBy: contact,
    });

    const admins = await User.find({ role: "admin" }).select("_id email name");
    const what = b.kind === "job" ? "job" : "scholarship";
    await Promise.all(
      admins.map((admin) =>
        notify(admin, {
          type: "listing_submitted",
          message: `${contact.organization} shared a ${what}: "${listing.title}". Review it in Listings.`,
          link: "/admin/listings",
          sendEmail: false,
        })
      )
    );
    res.status(201).json({ success: true });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: Object.values(error.errors || {})[0]?.message || "Invalid submission" });
    }
    console.error("submitOpportunity error:", error);
    res.status(500).json({ success: false, message: "Could not send it. Please try again." });
  }
};
