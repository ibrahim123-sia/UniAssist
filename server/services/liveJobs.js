// Live job search on outside job sites through their official APIs:
//   - Careerjet (search.api.careerjet.net/v4, Pakistan locale en_PK) — free
//     publisher key; results are shown, never stored (their terms).
//   - Jooble (POST https://<country>.jooble.org/api/<key>) — free key from the
//     Pakistan Jooble site; 100 requests/day, so results are cached briefly.
// Both are optional: without a key the feature reports itself as off.

import { appBaseUrl } from "./notify.js";

const TIMEOUT_MS = 12 * 1000;
const JOOBLE_CACHE_MS = 30 * 60 * 1000;
const joobleCache = new Map(); // "q|location" -> { at, jobs }

const careerjetKey = () => String(process.env.CAREERJET_API_KEY || "").trim();
const joobleKey = () => String(process.env.JOOBLE_API_KEY || "").trim();

// For the admin System Health page: which live-search APIs are set up
// (no request is made — Jooble's free plan has a daily limit).
export const liveSourcesInfo = () => [
  {
    name: "Careerjet",
    api: "https://search.api.careerjet.net/v4/query",
    page: "https://www.careerjet.com.pk/",
    configured: Boolean(careerjetKey()),
    detail: `Locale ${process.env.CAREERJET_LOCALE || "en_PK"} · results shown live, not stored`,
    setup: "Set CAREERJET_API_KEY in server/.env (free publisher key from careerjet.com/partners).",
  },
  {
    name: "Jooble",
    api: `https://${process.env.JOOBLE_HOST || "pk.jooble.org"}/api/<key>`,
    page: `https://${process.env.JOOBLE_HOST || "pk.jooble.org"}/`,
    configured: Boolean(joobleKey()),
    detail: "Free plan: 100 searches a day · results cached 30 minutes",
    setup: "Set JOOBLE_API_KEY in server/.env (free key from the Pakistan Jooble site's API page).",
  },
];

export const liveProviders = () =>
  [careerjetKey() && "careerjet", joobleKey() && "jooble"].filter(Boolean);

const stripHtml = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const httpUrl = (u) => {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

async function careerjetSearch({ q, location, page, userIp, userAgent }) {
  const params = new URLSearchParams({
    locale_code: process.env.CAREERJET_LOCALE || "en_PK",
    keywords: q || "",
    page: String(page),
    page_size: "20",
    sort: "date",
    fragment_size: "240",
    user_ip: userIp || "127.0.0.1",
    user_agent: userAgent || "Mozilla/5.0",
  });
  if (location) params.set("location", location);
  const response = await fetch(`https://search.api.careerjet.net/v4/query?${params}`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${careerjetKey()}:`).toString("base64")}`,
      Referer: `${appBaseUrl() || "http://localhost:5173"}/jobs`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Careerjet returned ${response.status}`);
  const data = await response.json();
  if (data.type === "LOCATIONS") {
    return { jobs: [], hint: data.locations?.length ? `Pick a location: ${data.locations.slice(0, 5).join(", ")}` : "No matching location" };
  }
  const jobs = (data.jobs || []).map((j) => ({
    title: stripHtml(j.title),
    company: stripHtml(j.company) || null,
    location: stripHtml(j.locations) || null,
    salary: j.salary || null,
    snippet: stripHtml(j.description),
    url: httpUrl(j.url),
    date: j.date || null,
    provider: "careerjet",
  }));
  return { jobs: jobs.filter((j) => j.url && j.title), total: data.hits ?? jobs.length };
}

async function joobleSearch({ q, location, page }) {
  const key = `${q}|${location}|${page}`.toLowerCase();
  const cached = joobleCache.get(key);
  if (cached && Date.now() - cached.at < JOOBLE_CACHE_MS) return cached.value;
  const host = process.env.JOOBLE_HOST || "pk.jooble.org";
  const response = await fetch(`https://${host}/api/${encodeURIComponent(joobleKey())}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keywords: q || "", location: location || "Pakistan", page: String(page), ResultOnPage: "20" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 429) throw new Error("Jooble's daily limit is used up");
  if (!response.ok) throw new Error(`Jooble returned ${response.status}`);
  const data = await response.json();
  const jobs = (data.jobs || []).map((j) => ({
    title: stripHtml(j.title),
    company: stripHtml(j.company) || null,
    location: stripHtml(j.location) || null,
    salary: j.salary || null,
    snippet: stripHtml(j.snippet),
    url: httpUrl(j.link),
    date: j.updated || null,
    type: j.type || null,
    provider: "jooble",
  }));
  const value = { jobs: jobs.filter((j) => j.url && j.title), total: data.totalCount ?? jobs.length };
  joobleCache.set(key, { at: Date.now(), value });
  if (joobleCache.size > 500) joobleCache.delete(joobleCache.keys().next().value);
  return value;
}

// → { enabled, providers, jobs, errors }
export async function searchLiveJobs({ q, location, page = 1, userIp, userAgent }) {
  const providers = liveProviders();
  if (!providers.length) return { enabled: false, providers, jobs: [], errors: [] };
  const results = await Promise.allSettled(
    providers.map((p) =>
      p === "careerjet"
        ? careerjetSearch({ q, location, page, userIp, userAgent })
        : joobleSearch({ q, location, page })
    )
  );
  const jobs = [];
  const errors = [];
  const seen = new Set();
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      errors.push(`${providers[i]}: ${r.reason?.message || "failed"}`);
      return;
    }
    for (const job of r.value.jobs) {
      const dedupe = `${job.title}|${job.company}`.toLowerCase();
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      jobs.push(job);
    }
  });
  if (errors.length) console.warn("live job search:", errors.join("; "));
  return { enabled: true, providers, jobs, errors };
}
