// Imports jobs and scholarships from official feeds (see models/ListingSource):
// company job boards' public APIs and the Erasmus Mundus catalogue RSS.
// Each sync creates new listings (drafts unless the source auto-publishes),
// records when each posting was last seen, and archives postings that have
// disappeared from the feed (the job closed).

import Listing, { LISTING_LIMITS } from "../models/Listing.js";
import ListingSource from "../models/ListingSource.js";
import { htmlToText, decodeEntities } from "../utils/html.js";
import { PROGRAM_CODES } from "../utils/programs.js";
import { withKeyLock } from "../utils/keyedLock.js";

const FETCH_TIMEOUT_MS = 25 * 1000;
const MAX_CREATE_PER_SYNC = 150;
const USER_AGENT = "UniAssist/1.0 (MAJU student portal; job board API client)";

// ------------------------------------------------------------ helpers

async function getJson(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (response.status === 404) throw new Error("Board not found (check the company name)");
  if (response.status === 429) throw new Error("The job board is rate-limiting us; try again later");
  if (!response.ok) throw new Error(`The job board returned HTTP ${response.status}`);
  return response.json();
}

async function getText(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`The feed returned HTTP ${response.status}`);
  return response.text();
}

// --- Link health -----------------------------------------------------------
// Students open these links, so a posting whose page is gone must not show.
// A browser User-Agent, because many sites answer scripts with 403.
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const LINK_TIMEOUT_MS = 10 * 1000;
const LINK_CHECKS_AT_ONCE = 5;

// "gone": the page answered 404/410 (the posting was removed). "down": no
// answer at all (DNS, refused, timeout). "ok": anything else, including
// 403/429, which sites send to scripts even when a browser gets the page.
async function linkState(url) {
  try {
    const r = await fetch(url, {
      redirect: "follow",
      headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
      signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
    });
    r.body?.cancel?.().catch(() => {});
    return r.status === 404 || r.status === 410 ? "gone" : "ok";
  } catch {
    return "down";
  }
}

async function eachLimited(items, limit, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// The Erasmus Mundus catalogue, where every programme can be looked up. A
// programme whose own website is gone links here instead; the #fragment
// keeps each listing's link unique.
const ERASMUS_CATALOGUE = "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en";
const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

// Job boards: drop postings whose page is gone (they're then archived as
// closed). Erasmus: point programmes with a dead website at the catalogue.
async function checkLinks(src, postings) {
  if (src.provider === "ical" || src.provider === "rss") return postings;
  const dead = new Set();
  await eachLimited(postings, LINK_CHECKS_AT_ONCE, async (p) => {
    const url = p.sourceUrl || p.applyUrl;
    if (!url) return;
    const state = await linkState(url);
    if (src.provider === "erasmus") {
      if (state !== "ok") {
        const link = `${ERASMUS_CATALOGUE}#${slug(p.title.replace(/^Erasmus Mundus:\s*/, ""))}`;
        p.sourceUrl = link;
        p.applyUrl = link;
      }
    } else if (state === "gone") {
      dead.add(p);
    }
  });
  return postings.filter((p) => !dead.has(p));
}

const cap = (value, key) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, LISTING_LIMITS[key]) : null;
};

const httpUrl = (u) => {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

const PK_RE = /\bpakistan\b|\bkarachi\b|\blahore\b|\bislamabad\b|\brawalpindi\b|\bfaisalabad\b|\bpeshawar\b|\bmultan\b|\bquetta\b|\bsialkot\b|\bhyderabad,?\s*(sindh|pk|pakistan)\b/i;
export const isPakistanLocation = (...parts) =>
  parts.flat().some((p) => (typeof p === "string" ? PK_RE.test(p) || /^pk$/i.test(p.trim()) : false));

// The Pakistan places of a multi-location posting, de-duplicated:
// ["Karachi, Pakistan; Lahore, Pakistan", "Karachi, Pakistan"] →
// "Karachi, Pakistan · Lahore, Pakistan".
const pakistanLocation = (locations, fallback) => {
  const parts = locations
    .filter((l) => typeof l === "string")
    .flatMap((l) => l.split(/\s*[;|/]\s*/))
    .map((l) => l.trim())
    .filter((l) => l && PK_RE.test(l));
  const unique = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (unique.some((u) => u.toLowerCase().includes(key))) continue;
    for (let i = unique.length - 1; i >= 0; i--) if (key.includes(unique[i].toLowerCase())) unique.splice(i, 1);
    unique.push(p);
  }
  return (unique.length ? unique.slice(0, 3).join(" · ") : fallback) || null;
};

// "FullTime" → "Full-time"; interns win over everything.
function employmentType(raw, title) {
  if (/\bintern(ship)?\b/i.test(title || "")) return "Internship";
  const s = String(raw || "").toLowerCase().replace(/[_\s-]/g, "");
  if (!s) return null;
  if (s.includes("intern")) return "Internship";
  if (s.includes("fulltime") || s.includes("permanent")) return "Full-time";
  if (s.includes("parttime")) return "Part-time";
  if (s.includes("contract") || s.includes("temporary") || s.includes("freelance")) return "Contract";
  return String(raw).slice(0, 100);
}

// Split "…About the role… Requirements: …" into description + requirements.
const REQ_HEADING = /\n\s*(requirements|qualifications|what you(?:'|’)ll need|what we(?:'|’)re looking for|who you are|you have|skills (?:and|&) experience|must have|minimum qualifications)\s*:?\s*\n/i;
function splitRequirements(text) {
  const m = text.match(REQ_HEADING);
  if (!m || m.index < 200) return { description: text, requirements: null };
  const rest = text.slice(m.index + m[0].length);
  // Requirements end at the next obvious section.
  const end = rest.search(/\n\s*(benefits|perks|what we offer|why join|about us|nice to have|bonus points)\b[^\n]{0,40}\n/i);
  return {
    description: text.slice(0, m.index).trim(),
    requirements: (end > 0 ? rest.slice(0, end) : rest).trim(),
  };
}

// Programs a job is for, from its title/department (empty = everyone).
const AI_RE = /\b(data|machine learning|ml|ai|artificial intelligence|analytics|scientist|nlp|computer vision|llm)\b/i;
const SOFTWARE_RE = /\b(software|developer|engineer|engineering|devops|sre|qa|quality|test|frontend|front-end|backend|back-end|full[- ]?stack|mobile|android|ios|cloud|security|infrastructure|platform|web|it\b|network|systems)\b/i;
const BUSINESS_RE = /\b(finance|financial|account|sales|marketing|business|operations|product manager|product owner|hr|human resources|talent|recruit|customer|supply|procurement|growth|strategy|analyst|commercial|billing|erp)\b/i;
export function programsFor(text) {
  const s = String(text || "");
  const out = new Set();
  if (AI_RE.test(s)) ["bsai", "bscs"].forEach((c) => out.add(PROGRAM_CODES[c]));
  if (SOFTWARE_RE.test(s)) ["bscs", "bsse", "bsai"].forEach((c) => out.add(PROGRAM_CODES[c]));
  if (BUSINESS_RE.test(s)) out.add(PROGRAM_CODES.bsbc);
  return out.size === 4 ? [] : [...out];
}

// ------------------------------------------------------------ endpoints

const ERASMUS_RSS = "https://www.eacea.ec.europa.eu/node/253/rss_en";

// The official public API each source is read from, and the human page it
// belongs to (shown to the admin on the System Health page).
export const PROVIDER_INFO = {
  greenhouse: { label: "Greenhouse Job Board API", api: (s) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(s)}/jobs`, page: (s) => `https://boards.greenhouse.io/${encodeURIComponent(s)}` },
  lever: { label: "Lever Postings API", api: (s) => `https://api.lever.co/v0/postings/${encodeURIComponent(s)}?mode=json`, page: (s) => `https://jobs.lever.co/${encodeURIComponent(s)}` },
  workable: { label: "Workable Jobs Widget API", api: (s) => `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(s)}`, page: (s) => `https://apply.workable.com/${encodeURIComponent(s)}/` },
  ashby: { label: "Ashby Job Posting API", api: (s) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(s)}`, page: (s) => `https://jobs.ashbyhq.com/${encodeURIComponent(s)}` },
  smartrecruiters: { label: "SmartRecruiters Posting API", api: (s) => `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(s)}/postings`, page: (s) => `https://jobs.smartrecruiters.com/${encodeURIComponent(s)}` },
  erasmus: { label: "EU Erasmus Mundus catalogue (RSS)", api: () => ERASMUS_RSS, page: () => "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en" },
  rss: { label: "RSS feed", api: (_s, src) => src?.url || null, page: (_s, src) => src?.url || null },
  ical: { label: "Calendar feed (iCal)", api: (_s, src) => src?.url || null, page: (_s, src) => src?.url || null },
};

export const sourceEndpoints = (src) => {
  const info = PROVIDER_INFO[src.provider];
  return info ? { label: info.label, api: info.api(src.slug, src), page: info.page(src.slug, src) } : { label: src.provider, api: null, page: null };
};

// ------------------------------------------------------------ providers
// Each returns normalised postings:
// { externalId, title, organization, location, locations[], employmentType,
//   description, requirements, applyUrl, sourceUrl, department, deadline? }

const PROVIDERS = {
  async greenhouse(src) {
    const data = await getJson(`${PROVIDER_INFO.greenhouse.api(src.slug)}?content=true`);
    return (data.jobs || []).map((j) => {
      const text = htmlToText(j.content);
      const { description, requirements } = splitRequirements(text);
      const locations = [j.location?.name, ...(j.offices || []).map((o) => o.location || o.name)].filter(Boolean);
      const department = (j.departments || []).map((d) => d.name).join(", ");
      return {
        externalId: String(j.id),
        title: j.title,
        organization: j.company_name || src.name,
        locations,
        location: pakistanLocation(locations, j.location?.name),
        employmentType: employmentType(null, j.title),
        description,
        requirements,
        applyUrl: httpUrl(j.absolute_url),
        sourceUrl: httpUrl(j.absolute_url),
        department,
        deadline: j.application_deadline || null,
      };
    });
  },

  async lever(src) {
    const data = await getJson(PROVIDER_INFO.lever.api(src.slug));
    return (Array.isArray(data) ? data : []).map((j) => {
      const lists = (j.lists || []).map((l) => ({ heading: htmlToText(l.text), body: htmlToText(l.content) }));
      const reqList = lists.find((l) => /require|qualif|looking for|you have|skills|experience/i.test(l.heading));
      const other = lists.filter((l) => l !== reqList).map((l) => `${l.heading}\n${l.body}`);
      const locations = [j.categories?.location, ...(j.categories?.allLocations || []), j.country].filter(Boolean);
      return {
        externalId: j.id,
        title: j.text,
        organization: src.name,
        locations,
        location: pakistanLocation(locations, j.categories?.location),
        employmentType: employmentType(j.categories?.commitment, j.text),
        description: [j.descriptionPlain || htmlToText(j.description), ...other].filter(Boolean).join("\n\n"),
        requirements: reqList ? reqList.body : null,
        applyUrl: httpUrl(j.applyUrl) || httpUrl(j.hostedUrl),
        sourceUrl: httpUrl(j.hostedUrl),
        department: [j.categories?.team, j.categories?.department].filter(Boolean).join(", "),
      };
    });
  },

  async workable(src) {
    const data = await getJson(`${PROVIDER_INFO.workable.api(src.slug)}?details=true`);
    return (data.jobs || []).map((j) => {
      const locations = [
        [j.city, j.state, j.country].filter(Boolean).join(", "),
        ...(j.locations || []).map((l) => [l.city, l.region, l.country || l.countryCode].filter(Boolean).join(", ")),
      ].filter(Boolean);
      const text = htmlToText(j.description || "");
      const { description, requirements } = splitRequirements(text);
      return {
        externalId: j.shortcode,
        title: j.title,
        organization: data.name || src.name,
        locations,
        location: pakistanLocation(locations, locations[0]),
        employmentType: employmentType(j.employment_type, j.title),
        description: description || `${j.title} at ${data.name || src.name}.`,
        requirements,
        applyUrl: httpUrl(j.application_url) || httpUrl(j.url),
        sourceUrl: httpUrl(j.url) || httpUrl(j.shortlink),
        department: [j.department, j.function].filter(Boolean).join(", "),
      };
    });
  },

  async ashby(src) {
    const data = await getJson(`${PROVIDER_INFO.ashby.api(src.slug)}?includeCompensation=true`);
    return (data.jobs || [])
      .filter((j) => j.isListed !== false)
      .map((j) => {
        const addr = j.address?.postalAddress || {};
        const locations = [
          j.location,
          ...(j.secondaryLocations || []).map((l) => l.location),
          [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(", "),
        ].filter(Boolean);
        const { description, requirements } = splitRequirements(j.descriptionPlain || htmlToText(j.descriptionHtml));
        return {
          externalId: j.id,
          title: j.title,
          organization: src.name,
          locations,
          location: pakistanLocation(locations, j.location),
          employmentType: employmentType(j.employmentType, j.title),
          description,
          requirements,
          salary: j.compensation?.compensationTierSummary || null,
          applyUrl: httpUrl(j.applyUrl) || httpUrl(j.jobUrl),
          sourceUrl: httpUrl(j.jobUrl),
          department: [j.department, j.team].filter(Boolean).join(", "),
        };
      });
  },

  async smartrecruiters(src) {
    const list = await getJson(`${PROVIDER_INFO.smartrecruiters.api(src.slug)}?limit=100`);
    const postings = list.content || [];
    const out = [];
    for (const p of postings) {
      const locations = [p.location?.fullLocation, p.location?.city, p.location?.country].filter(Boolean);
      // Details (the ad text) only for postings we'll keep, to stay light.
      if (src.pakistanOnly && !isPakistanLocation(locations)) {
        out.push({ externalId: p.id, title: p.name, locations, skipDetails: true });
        continue;
      }
      let detail = {};
      try {
        detail = await getJson(`${PROVIDER_INFO.smartrecruiters.api(src.slug)}/${encodeURIComponent(p.id)}`);
      } catch {
        // Keep the posting with what the list gave us.
      }
      const sections = detail.jobAd?.sections || {};
      const url = httpUrl(detail.postingUrl) || `https://jobs.smartrecruiters.com/${encodeURIComponent(src.slug)}/${encodeURIComponent(p.id)}`;
      out.push({
        externalId: p.id,
        title: p.name,
        organization: p.company?.name || src.name,
        locations,
        location: pakistanLocation(locations, p.location?.fullLocation),
        employmentType: employmentType(p.typeOfEmployment?.label, p.name),
        description: [htmlToText(sections.jobDescription?.text), htmlToText(sections.companyDescription?.text)].filter(Boolean).join("\n\n"),
        requirements: htmlToText(sections.qualifications?.text) || null,
        // The posting page (it has the Apply button). detail.applyUrl
        // ("...?oga=true") answers 403 to anyone without SmartRecruiters
        // cookies, so it would open an error page.
        applyUrl: url,
        sourceUrl: url,
        department: [p.department?.label, p.function?.label].filter(Boolean).join(", "),
      });
    }
    return out;
  },

  // Erasmus Mundus Joint Masters — the EU's own catalogue feed (newest
  // programmes). Fully funded Master's open to Pakistani students; calls
  // usually run October–January.
  async erasmus() {
    const xml = await getText(ERASMUS_RSS);
    const items = xml.split(/<item>/).slice(1).map((chunk) => chunk.split(/<\/item>/)[0]);
    const tag = (s, name) => decodeEntities((s.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)) || [])[1] || "").trim();
    return items.map((item) => {
      const categories = {};
      for (const m of item.matchAll(/<category domain="([^"]+)">([^<]*)<\/category>/g)) {
        (categories[m[1]] ||= []).push(decodeEntities(m[2]).trim());
      }
      const title = tag(item, "title").replace(/\s+/g, " ");
      const link = httpUrl(tag(item, "link"));
      const studies = categories.Studies || [];
      const universities = categories["EMJMD Universities"] || [];
      const duration = (categories["ECTS Duration"] || [])[0];
      const description = [
        `${title} is an Erasmus Mundus Joint Master's programme funded by the European Union, taught jointly by universities in several European countries.`,
        studies.length ? `Field: ${studies.join(", ")}.` : null,
        duration ? `Duration: ${duration}.` : null,
        universities.length ? `Universities: ${universities.slice(0, 6).map((u) => u.replace(/\s+/g, " ")).join("; ")}${universities.length > 6 ? "; …" : ""}.` : null,
        "Erasmus Mundus scholarships cover tuition, travel and a monthly allowance. Students apply directly to the programme; most calls run from October to January. Check the programme's website for its exact deadline and requirements.",
      ]
        .filter(Boolean)
        .join("\n\n");
      return {
        externalId: tag(item, "atom:id") || link || title,
        // Many programme names already start with "Erasmus Mundus".
        title: (/^Erasmus Mundus\b/i.test(title) ? title : `Erasmus Mundus: ${title}`).slice(0, 200),
        organization: "Erasmus Mundus (European Union)",
        locations: ["Europe"],
        location: "Europe (multiple countries)",
        description,
        requirements: "A Bachelor's degree (final-year students can usually apply). English language proficiency (IELTS/TOEFL) as set by the programme.",
        eligibility: "Open to students from any country, including Pakistan. Each programme sets its own academic and English requirements.",
        applyUrl: link,
        sourceUrl: link,
        department: studies.join(", "),
        scholarship: {
          degreeLevel: "Masters",
          fundingType: "Fully funded",
          amount: "Tuition, travel and a monthly allowance",
          country: "Europe",
          cycleOpens: 10,
          cycleCloses: 1,
        },
      };
    });
  },

  // Any RSS 2.0 / Atom feed of jobs or scholarships (e.g. a university's or
  // an organisation's "opportunities" feed). One item = one listing.
  async rss(src) {
    const xml = await getText(src.url);
    const blocks = xml.includes("<item") ? xml.split(/<item[\s>]/).slice(1) : xml.split(/<entry[\s>]/).slice(1);
    const tag = (b, name) => decodeEntities(((b.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)) || [])[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim();
    const linkOf = (b) => httpUrl(tag(b, "link")) || httpUrl((b.match(/<link[^>]*href="([^"]+)"/) || [])[1]);
    return blocks.slice(0, 200).map((b) => {
      const link = linkOf(b);
      const title = htmlToText(tag(b, "title")).replace(/\s+/g, " ");
      return {
        externalId: tag(b, "guid") || tag(b, "id") || link || title,
        title,
        organization: src.name,
        location: null,
        locations: [],
        description: htmlToText(tag(b, "description") || tag(b, "summary") || tag(b, "content")) || null,
        applyUrl: link,
        sourceUrl: link,
        department: "",
      };
    });
  },

  // An iCalendar (.ics) feed of events, the format most calendar apps and
  // university event pages export. One VEVENT = one event.
  async ical(src) {
    const text = (await getText(src.url)).replace(/\r?\n[ \t]/g, ""); // unfold long lines
    const events = text.split("BEGIN:VEVENT").slice(1).map((b) => b.split("END:VEVENT")[0]);
    const field = (b, name) => {
      const m = b.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, "m"));
      return m ? m[1].trim().replace(/\\n/g, "\n").replace(/\\([,;\\])/g, "$1") : "";
    };
    const date = (v) => {
      const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
      if (!m) return null;
      const [, y, mo, d, h = "00", mi = "00", se = "00", z] = m;
      const iso = `${y}-${mo}-${d}T${h}:${mi}:${se}${z ? "Z" : ""}`;
      const out = new Date(iso);
      return Number.isNaN(out.getTime()) ? null : out;
    };
    const now = Date.now();
    return events
      .map((b) => {
        const start = date(field(b, "DTSTART"));
        const end = date(field(b, "DTEND"));
        const url = httpUrl(field(b, "URL"));
        return {
          externalId: field(b, "UID") || `${field(b, "SUMMARY")}@${field(b, "DTSTART")}`,
          title: field(b, "SUMMARY"),
          organization: src.name,
          location: field(b, "LOCATION") || null,
          locations: [],
          description: field(b, "DESCRIPTION") || null,
          applyUrl: url,
          sourceUrl: url || src.url,
          department: "",
          eventDate: start,
          eventEndDate: end && start && end.getTime() >= start.getTime() ? end : null,
        };
      })
      // Upcoming (or still running) events only.
      .filter((e) => e.title && e.eventDate && (e.eventEndDate || e.eventDate).getTime() >= now - 24 * 3600 * 1000)
      .slice(0, 200);
  },
};

// ------------------------------------------------------------ connect / disconnect

// Disconnect: every live listing from the source leaves the student pages
// (archived), remembering the status it had so a reconnect can restore it.
// → number taken down
export async function takeDownSourceListings(sourceId) {
  let n = 0;
  for (const status of ["published", "draft"]) {
    const r = await Listing.updateMany(
      { "source.sourceId": sourceId, status },
      { $set: { status: "archived", "source.pausedFrom": status } }
    );
    n += r.modifiedCount || 0;
  }
  return n;
}

// Reconnect: put back what the disconnect took down. → number restored
export async function restoreSourceListings(sourceId) {
  let n = 0;
  for (const status of ["published", "draft"]) {
    const r = await Listing.updateMany(
      { "source.sourceId": sourceId, status: "archived", "source.pausedFrom": status },
      { $set: { status, "source.pausedFrom": null } }
    );
    n += r.modifiedCount || 0;
  }
  return n;
}

// ------------------------------------------------------------ sync

// Short keywords ("AI", "IT") must be whole words; longer ones match as a
// word prefix ("comput" → "computer", "computing").
const keywordRegex = (w) => {
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(w.length <= 3 ? `\\b${esc}\\b` : `\\b${esc}`, "i");
};
const keywordMatch = (src, posting) => {
  const words = (src.keywords || []).map((k) => k.trim()).filter(Boolean);
  if (!words.length) return true;
  const hay = `${posting.title} ${posting.department || ""}`;
  return words.some((w) => keywordRegex(w).test(hay));
};

// Default keywords for the Erasmus feed: fields MAJU's programs lead into.
export const ERASMUS_DEFAULT_KEYWORDS = ["information", "computer", "ICT", "IT", "AI", "artificial intelligence", "data", "software", "economic", "business", "management", "mathematics", "cyber", "robot"];

function toListing(src, posting, adminId) {
  const kind = src.kind;
  const base = {
    kind,
    title: cap(posting.title, "title") || "Untitled",
    organization: cap(posting.organization, "organization"),
    location: cap(posting.location, "location"),
    description: cap(posting.description, "description"),
    requirements: cap(posting.requirements, "requirements"),
    applyUrl: cap(posting.applyUrl || posting.sourceUrl, "applyUrl"),
    sourceUrl: cap(posting.sourceUrl || posting.applyUrl, "sourceUrl"),
    deadline: posting.deadline ? new Date(posting.deadline) : null,
    programs: programsFor(`${posting.title} ${posting.department || ""}`),
    status: src.autoPublish ? "published" : "draft",
    publishedAt: src.autoPublish ? new Date() : null,
    extractedBy: "feed",
    createdBy: adminId || null,
    source: { sourceId: src._id, provider: src.provider, externalId: String(posting.externalId), lastSeenAt: new Date() },
  };
  if (kind === "event") {
    base.eventDate = posting.eventDate || null;
    base.eventEndDate = posting.eventEndDate || null;
  } else if (kind === "job") {
    base.employmentType = cap(posting.employmentType, "employmentType");
    base.salary = cap(posting.salary, "salary");
  } else {
    const s = posting.scholarship || {};
    Object.assign(base, {
      eligibility: cap(posting.eligibility, "eligibility"),
      degreeLevel: cap(s.degreeLevel, "degreeLevel"),
      fundingType: cap(s.fundingType, "fundingType"),
      amount: cap(s.amount, "amount"),
      country: cap(s.country, "country"),
      scholarshipType: "ms_abroad",
      cycleOpens: s.cycleOpens ?? null,
      cycleCloses: s.cycleCloses ?? null,
    });
  }
  if (base.deadline && Number.isNaN(base.deadline.getTime())) base.deadline = null;
  return base;
}

// Sync one source. → lastResult. Runs of the same source queue behind each
// other (admin "Sync" clicks, "Sync all" and the scheduler can overlap), or the
// find-then-create below would add the same posting twice.
export function syncSource(src, { adminId = null } = {}) {
  return withKeyLock(`listing-source:${src._id}`, () => runSync(src, adminId));
}

async function runSync(src, adminId) {
  const startedAt = new Date();
  const result = { ok: true, fetched: 0, matched: 0, created: 0, updated: 0, archived: 0, error: null };
  try {
    const fetcher = PROVIDERS[src.provider];
    if (!fetcher) throw new Error(`Unknown provider ${src.provider}`);
    const postings = await fetcher(src);
    result.fetched = postings.length;
    const keep = postings.filter(
      (p) =>
        !p.skipDetails &&
        p.title &&
        (p.sourceUrl || p.applyUrl) &&
        (src.kind !== "job" || !src.pakistanOnly || isPakistanLocation(p.locations || [], p.location)) &&
        keywordMatch(src, p)
    );
    const live = await checkLinks(src, keep);
    result.matched = live.length;

    for (const posting of live) {
      const externalId = String(posting.externalId);
      const existing = await Listing.findOne({ "source.sourceId": src._id, "source.externalId": externalId });
      if (existing) {
        // Seen again: refresh the bookkeeping, and reopen one we archived
        // because it had vanished. Admin edits to the text are kept.
        if (existing.status === "archived" && existing.source.autoArchived && !existing.source.pausedFrom) existing.status = "draft";
        existing.source.lastSeenAt = startedAt;
        existing.source.autoArchived = false;
        existing.markModified("source");
        // Links come from the feed: keep them current (the text an admin
        // edited is left alone).
        const fresh = toListing(src, posting, adminId);
        if (fresh.sourceUrl) existing.sourceUrl = fresh.sourceUrl;
        if (fresh.applyUrl) existing.applyUrl = fresh.applyUrl;
        await existing.save();
        result.updated++;
        continue;
      }
      if (result.created >= MAX_CREATE_PER_SYNC) continue;
      const doc = toListing(src, posting, adminId);
      // The same posting added by hand / scraped earlier: adopt it instead of
      // making a duplicate.
      const dup = await Listing.findOne({ kind: doc.kind, sourceUrl: doc.sourceUrl, status: { $ne: "archived" } });
      if (dup) {
        dup.source = doc.source;
        await dup.save();
        result.updated++;
        continue;
      }
      try {
        await Listing.create(doc);
        result.created++;
      } catch (error) {
        console.warn(`listing source ${src.provider}/${src.slug}: skipped "${doc.title}": ${error.message}`);
      }
    }

    // Gone from the feed → the job closed. Only when the fetch clearly worked.
    if (postings.length > 0) {
      const gone = await Listing.updateMany(
        { "source.sourceId": src._id, "source.lastSeenAt": { $lt: startedAt }, status: { $ne: "archived" } },
        // (an archived listing a disconnect paused keeps its pausedFrom)
        { $set: { status: "archived", "source.autoArchived": true } }
      );
      result.archived = gone.modifiedCount || 0;
    }
  } catch (error) {
    result.ok = false;
    result.error = String(error.message || error).slice(0, 300);
  }
  await ListingSource.updateOne({ _id: src._id }, { $set: { lastSyncAt: new Date(), lastResult: result } });
  return result;
}

let syncing = false;

// Sync every enabled source (scheduler + admin "Sync all"). One at a time,
// politely; a run already in progress is skipped.
export async function syncAllSources({ adminId = null } = {}) {
  if (syncing) return { skipped: true };
  syncing = true;
  try {
    const sources = await ListingSource.find({ enabled: true, removed: { $ne: true } }).sort({ createdAt: 1 });
    const results = [];
    for (const src of sources) {
      results.push({ id: src._id, name: src.name, ...(await syncSource(src, { adminId })) });
    }
    return { skipped: false, results };
  } finally {
    syncing = false;
  }
}

// Sources a fresh install starts with: companies that publish Pakistan jobs
// through a public job-board API (checked December 2026), and the Erasmus
// Mundus catalogue. The admin can add, pause or remove any of them.
export const DEFAULT_SOURCES = [
  { provider: "greenhouse", slug: "gomotive", name: "Motive", kind: "job" },
  { provider: "greenhouse", slug: "careem", name: "Careem", kind: "job" },
  { provider: "greenhouse", slug: "flipdish", name: "Flipdish", kind: "job" },
  { provider: "greenhouse", slug: "digitalocean98", name: "DigitalOcean", kind: "job" },
  { provider: "lever", slug: "educative", name: "Educative", kind: "job" },
  { provider: "lever", slug: "smart-working-solutions", name: "Smart Working Solutions", kind: "job" },
  { provider: "workable", slug: "pakistan-single-window", name: "Pakistan Single Window", kind: "job" },
  { provider: "workable", slug: "jazzcash", name: "JazzCash", kind: "job" },
  { provider: "workable", slug: "remotebase", name: "RemoteBase", kind: "job" },
  { provider: "smartrecruiters", slug: "devsinc", name: "Devsinc", kind: "job" },
  { provider: "smartrecruiters", slug: "deliveryhero", name: "Delivery Hero (foodpanda)", kind: "job" },
  { provider: "erasmus", slug: "", name: "Erasmus Mundus catalogue", kind: "scholarship", pakistanOnly: false, keywords: ERASMUS_DEFAULT_KEYWORDS },
];

// Adds any default source not there yet (one the admin removed stays
// removed). → number added
export async function seedDefaultSources() {
  let added = 0;
  for (const s of DEFAULT_SOURCES) {
    const res = await ListingSource.updateOne(
      { provider: s.provider, slug: s.slug },
      { $setOnInsert: { ...s, enabled: true, autoPublish: false, pakistanOnly: s.pakistanOnly ?? true } },
      { upsert: true }
    );
    added += res.upsertedCount || 0;
  }
  return added;
}

// Fetch a source without saving anything (admin "Check" before adding one).
// → { fetched, matched, sample: [{ title, location }] }
export async function previewSource(src) {
  const postings = await PROVIDERS[src.provider](src);
  const keep = postings.filter(
    (p) =>
      !p.skipDetails &&
      p.title &&
      (src.kind !== "job" || src.pakistanOnly === false || isPakistanLocation(p.locations || [], p.location)) &&
      keywordMatch(src, p)
  );
  return {
    fetched: postings.length,
    matched: keep.length,
    sample: keep.slice(0, 5).map((p) => ({ title: p.title, location: p.location })),
  };
}
