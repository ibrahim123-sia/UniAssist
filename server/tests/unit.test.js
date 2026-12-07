// Pure functions: no database, no HTTP server.
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  parseMinCgpa,
  parseMinIelts,
  parseMinWorkYears,
  ieltsEquivalent,
  scholarshipEligibility,
  scholarshipTypeOf,
  scholarshipGroupOf,
  deriveListingCriteria,
  matchListing,
  profileCompleteness,
  nextWindow,
  buildMsPlan,
  topicsIn,
} from "../services/listingInsights.js";
import { cleanSources, buildHistoryPayload, decodeAudioDataUrl, internalHeaders } from "../services/pythonClient.js";
import { isPrivateUploadPath, uploadKey } from "../services/fileStore.js";
import { normalizeQuestion } from "../models/UnansweredQuestion.js";
import { encryptSecret, decryptSecret, escapeHtml, safeErrorMessage, formatFrom } from "../services/mailer.js";
import { verifyTurnstileToken, turnstileEnabled } from "../services/turnstile.js";
import { looksLikeComplaint } from "../services/departmentSuggestion.js";
import { detectListingQuery } from "../services/listingChat.js";
import { countriesIn, countryMatches } from "../utils/countries.js";
import { htmlToText } from "../utils/html.js";
import { fetchMock, json } from "./helpers/fetchMock.js";

process.env.JWT_SECRET ||= "unit-test-jwt-secret";

describe("listingInsights: criteria parsing", () => {
  test("parseMinCgpa", () => {
    assert.equal(parseMinCgpa("Minimum CGPA of 3.0/4.0 required"), 3);
    assert.equal(parseMinCgpa("GPA 2.8 or above"), 2.8);
    assert.equal(parseMinCgpa("Applicants need a 3.25 CGPA"), 3.25);
    assert.equal(parseMinCgpa("CGPA of 85%"), null, "out of the 1.5-4 range");
    assert.equal(parseMinCgpa(""), null);
    assert.equal(parseMinCgpa(null), null);
  });

  test("parseMinIelts / parseMinWorkYears", () => {
    assert.equal(parseMinIelts("IELTS 6.5 (no band below 6)"), 6.5);
    assert.equal(parseMinIelts("IELTS overall band score of 7.0"), 7);
    assert.equal(parseMinIelts("TOEFL 90"), null);
    assert.equal(parseMinWorkYears("2 years of work experience"), 2);
    assert.equal(parseMinWorkYears("minimum of two years' full-time experience"), 2);
    assert.equal(parseMinWorkYears("No experience needed"), null);
  });

  test("ieltsEquivalent maps TOEFL / PTE / Duolingo conservatively", () => {
    assert.equal(ieltsEquivalent("IELTS", 7), 7);
    assert.equal(ieltsEquivalent("TOEFL", 100), 7);
    assert.equal(ieltsEquivalent("PTE", 65), 7);
    assert.equal(ieltsEquivalent("Duolingo", 120), 7);
    assert.equal(ieltsEquivalent("TOEFL", 20), 4.5);
    assert.equal(ieltsEquivalent(null, 100), null);
    assert.equal(ieltsEquivalent("IELTS", null), null);
  });

  test("scholarship type / group / derived criteria", () => {
    assert.equal(scholarshipTypeOf({ title: "Erasmus Mundus MSc in AI", country: "Europe" }), "ms_abroad");
    assert.equal(scholarshipTypeOf({ title: "Need-based BS fee concession", country: "Pakistan" }), "bs_funding");
    assert.equal(scholarshipGroupOf({ organization: "Muhammad Ali Jinnah University" }), "maju");
    assert.equal(scholarshipGroupOf({ organization: "HEC Pakistan" }), "government");
    assert.equal(scholarshipGroupOf({ organization: "Acme Foundation" }), "other");

    const l = deriveListingCriteria({
      kind: "scholarship",
      title: "Chevening Masters Scholarship",
      country: "United Kingdom",
      eligibility: "IELTS 6.5 and a minimum CGPA of 3.0/4.0, with 2 years of work experience",
    });
    assert.equal(l.scholarshipType, "ms_abroad");
    assert.equal(l.scholarshipGroup, null);
    assert.equal(l.minCgpa, 3);
    assert.equal(l.minIelts, 6.5);
    assert.equal(l.minWorkYears, 2);

    const job = deriveListingCriteria({ kind: "job", title: "Junior Developer", requirements: "React, Node.js and MongoDB" });
    assert.deepEqual(job.skills.sort(), ["MongoDB", "Node.js", "React"]);
    const event = deriveListingCriteria({ kind: "event", title: "AI Hackathon 2026", description: "Build with machine learning" });
    assert.ok(event.skills.includes("AI") && event.skills.includes("Competitions"));
    assert.deepEqual(topicsIn("Career fair and CV clinic"), ["Career"]);
  });
});

describe("listingInsights: eligibility + match score", () => {
  const scholarship = { kind: "scholarship", scholarshipType: "ms_abroad", title: "MS in Germany", country: "Germany", minCgpa: 3, minIelts: 6.5 };

  test("scholarshipEligibility: eligible / not eligible / check", () => {
    const ok = scholarshipEligibility({ cgpa: 3.4, englishTest: "TOEFL", englishScore: 100 }, scholarship);
    assert.equal(ok.status, "eligible");
    assert.equal(ok.reasons.every((r) => r.ok), true);

    const low = scholarshipEligibility({ cgpa: 2.5, englishTest: "IELTS", englishScore: 7 }, scholarship);
    assert.equal(low.status, "not_eligible");
    assert.match(low.reasons.find((r) => !r.ok).text, /Needs CGPA 3.00; you have 2.50/);

    const unknown = scholarshipEligibility({}, scholarship);
    assert.equal(unknown.status, "check");
    assert.equal(unknown.missing.length, 2);

    assert.equal(scholarshipEligibility({}, { kind: "scholarship" }).label, "No fixed criteria");
  });

  test("job match: more matching skills and the right city score higher; seniority is penalised", () => {
    const job = { kind: "job", title: "Junior MERN Developer", location: "Karachi", employmentType: "Full-time", skills: ["React", "Node.js", "MongoDB", "Docker"] };
    const strong = { careerProfile: { skills: ["react", "nodejs", "mongodb"], preferredCities: ["Karachi"], jobTypes: ["Full-time"] } };
    const weak = { careerProfile: { skills: ["Photoshop"], preferredCities: ["Lahore"], jobTypes: ["Internship"] } };
    const a = matchListing(strong, job);
    const b = matchListing(weak, job);
    assert.ok(a.score > b.score, `${a.score} > ${b.score}`);
    assert.ok(a.score >= 0 && a.score <= 100 && b.score >= 0);
    assert.match(a.reasons[0], /You know React, Node.js, MongoDB/);
    assert.deepEqual(a.missingSkills, ["Docker"]);
    assert.ok(b.missing.some((m) => /Not in your preferred cities/.test(m)));
    assert.equal(a.label, a.score >= 75 ? "Great match" : a.score >= 55 ? "Good match" : a.score >= 35 ? "Partial match" : "Low match");

    const senior = matchListing(strong, { ...job, title: "Senior MERN Developer" });
    assert.ok(senior.score < a.score);
    assert.ok(senior.missing.some((m) => /senior role/i.test(m)));

    // A high semantic similarity raises the score.
    assert.ok(matchListing(weak, job, 0.6).score > b.score);
  });

  test("scholarship match uses eligibility and target countries", () => {
    const fits = { careerProfile: { cgpa: 3.5, englishTest: "IELTS", englishScore: 7, targetCountries: ["Germany"], planningMsAbroad: true } };
    const fails = { careerProfile: { cgpa: 2.2, englishTest: "IELTS", englishScore: 5, targetCountries: ["Japan"], planningMsAbroad: true } };
    const good = matchListing(fits, scholarship);
    const bad = matchListing(fails, scholarship);
    assert.equal(good.eligibility.status, "eligible");
    assert.equal(bad.eligibility.status, "not_eligible");
    assert.ok(good.score > bad.score);
    assert.ok(good.reasons.some((r) => /where you want to study/.test(r)));
  });

  test("profileCompleteness asks for MS details only when planning an MS", () => {
    assert.equal(profileCompleteness({}).percent, 0);
    const full = { semester: 6, skills: ["React", "Node.js", "Python"], interests: ["AI"], preferredCities: ["Karachi"], cgpa: 3.2 };
    assert.equal(profileCompleteness(full).percent, 100);
    const ms = profileCompleteness({ ...full, planningMsAbroad: true });
    assert.ok(ms.percent < 100);
    assert.equal(ms.missing.length, 2);
  });

  test("nextWindow + buildMsPlan (fixed clock)", () => {
    const now = new Date(Date.UTC(2026, 0, 15)); // 15 Jan 2026
    // Yearly cycle Aug → Nov: next window closes 30 Nov 2026.
    const cyc = nextWindow({ cycleOpens: 8, cycleCloses: 11 }, now);
    assert.equal(cyc.exact, false);
    assert.equal(cyc.closes.toISOString().slice(0, 10), "2026-11-30");
    assert.equal(cyc.opens.toISOString().slice(0, 10), "2026-08-01");
    // A past exact deadline falls back to the cycle; none → null.
    assert.equal(nextWindow({ deadline: new Date(Date.UTC(2025, 5, 1)) }, now), null);
    const exact = nextWindow({ deadline: new Date(Date.UTC(2026, 2, 31)), cycleOpens: 10 }, now);
    assert.equal(exact.exact, true);
    assert.equal(exact.opens.toISOString().slice(0, 10), "2025-10-01");

    const plan = buildMsPlan({ careerProfile: {} }, [
      { _id: "late", title: "Late", cycleOpens: 8, cycleCloses: 11, minIelts: 6.5, kind: "scholarship" },
      { _id: "soon", title: "Soon", deadline: new Date(Date.UTC(2026, 2, 31)), kind: "scholarship" },
      { _id: "none", title: "No dates", kind: "scholarship" },
    ], now);
    assert.deepEqual(plan.map((p) => p.listing._id), ["soon", "late"]);
    const late = plan[1];
    // Window opens 1 Aug; IELTS due 3 months before the 30 Nov close; documents 1 month before.
    assert.match(late.steps[0].text, /Applications open August 2026/);
    assert.match(late.steps[1].text, /Take IELTS \(needs 6.5\) by August 2026/);
    assert.match(late.steps[2].text, /SOP, CV.*by October 2026/);
    assert.ok(late.steps.every((s, i, all) => i === 0 || all[i - 1].by <= s.by), "steps sorted by date");
  });
});

describe("pythonClient helpers", () => {
  test("cleanSources keeps at most 3 well-formed {title,url} with http(s) urls", () => {
    assert.equal(cleanSources(undefined), undefined);
    assert.equal(cleanSources("x"), undefined);
    assert.equal(cleanSources([]), undefined);
    assert.equal(cleanSources([null, 1, {}, { title: " ", url: "javascript:x" }]), undefined);
    assert.deepEqual(cleanSources([{ url: "https://a.b/c" }]), [{ title: "https://a.b/c", url: "https://a.b/c" }]);
    assert.deepEqual(cleanSources([{ title: "T", url: "HTTP://A.B" }]), [{ title: "T", url: "HTTP://A.B" }]);
    assert.deepEqual(cleanSources([{ title: "T", url: `https://a.b/${"x".repeat(2100)}` }]), [{ title: "T", url: null }]);
    assert.deepEqual(cleanSources([{ title: "T", url: "data:text/html,<b>" }]), [{ title: "T", url: null }]);
    assert.deepEqual(cleanSources([{ title: { evil: 1 }, url: 5 }]), undefined);
    assert.equal(cleanSources(Array.from({ length: 10 }, (_, i) => ({ title: `S${i}` }))).length, 3);
  });

  test("buildHistoryPayload keeps the last 6 turns, trimmed", () => {
    const msgs = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}`, extra: 1 }));
    msgs.push({ role: "user" }); // no content → dropped
    const out = buildHistoryPayload(msgs);
    assert.equal(out.length, 5);
    // The last 6 stored messages (m5..m9 + the empty one), empty ones dropped.
    assert.deepEqual(out[0], { role: "assistant", content: "m5" });
    assert.equal(buildHistoryPayload([{ role: "user", content: "x".repeat(5000) }])[0].content.length, 2000);
    assert.deepEqual(buildHistoryPayload(null), []);
  });

  test("decodeAudioDataUrl validates format and size", () => {
    assert.match(decodeAudioDataUrl("").error, /required/);
    assert.match(decodeAudioDataUrl("data:text/plain;base64,AAAA").error, /Invalid audio/);
    assert.match(decodeAudioDataUrl(`data:audio/webm;base64,${Buffer.alloc(10).toString("base64")}`).error, /too small/);
    const ok = decodeAudioDataUrl(`data:audio/mpeg;codecs=x;base64,${Buffer.alloc(2048).toString("base64")}`);
    assert.equal(ok.extension, "mp3");
    assert.equal(ok.buffer.length, 2048);
    const big = decodeAudioDataUrl(`data:audio/wav;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64")}`);
    assert.match(big.error, /too large/);
  });

  test("internalHeaders only when INTERNAL_SECRET is set", () => {
    const saved = process.env.INTERNAL_SECRET;
    try {
      process.env.INTERNAL_SECRET = "s3cret";
      assert.deepEqual(internalHeaders(), { "X-Internal-Secret": "s3cret" });
      delete process.env.INTERNAL_SECRET;
      assert.deepEqual(internalHeaders(), {});
    } finally {
      if (saved === undefined) delete process.env.INTERNAL_SECRET;
      else process.env.INTERNAL_SECRET = saved;
    }
  });
});

describe("fileStore path guards", () => {
  test("isPrivateUploadPath catches encoded / normalised / case variants", () => {
    for (const p of ["/issues/a.pdf", "/ISSUES/a.pdf", "/%69ssues/a.pdf", "//issues/a.pdf", "/avatars/../issues/a.pdf", "/./issues/a.pdf", "/issues%2fa.pdf", "\\issues\\a.pdf", "/%E0%A4%A"]) {
      assert.equal(isPrivateUploadPath(p), true, p);
    }
    for (const p of ["/avatars/a.png", "/listings/p.jpg", "/issuesX/a.pdf", "/avatars/issues.png"]) {
      assert.equal(isPrivateUploadPath(p), false, p);
    }
  });

  test("uploadKey confines keys to uploads/", () => {
    assert.equal(uploadKey("/uploads/issues/a.pdf"), "uploads/issues/a.pdf");
    assert.equal(uploadKey("uploads\\avatars\\b.png"), "uploads/avatars/b.png");
    assert.equal(uploadKey("/uploads/../server.js"), null);
    assert.equal(uploadKey("uploads/avatars/../../.env"), null);
    assert.equal(uploadKey("/etc/passwd"), null);
    assert.equal(uploadKey(""), null);
  });
});

describe("misc helpers", () => {
  test("normalizeQuestion collapses case, punctuation and spacing (unicode aware)", () => {
    assert.equal(normalizeQuestion("  What's the FEE?? "), "what s the fee");
    assert.equal(normalizeQuestion("فیس کتنی ہے؟"), "فیس کتنی ہے");
    assert.equal(normalizeQuestion(null), "");
  });

  test("mailer: secrets round-trip, tampering is detected, HTML/headers are escaped", () => {
    const enc = encryptSecret("app-password");
    assert.match(enc, /^v1:/);
    assert.notEqual(encryptSecret("app-password"), enc, "random IV");
    assert.equal(decryptSecret(enc), "app-password");
    const parts = enc.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    assert.throws(() => decryptSecret(parts.join(":")));
    assert.throws(() => decryptSecret("plain"));
    assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
    assert.equal(safeErrorMessage(new Error("auth failed for bob@x.com at smtp://u:p@host")), "auth failed for [address] at [uri]");
    assert.equal(formatFrom('Evil"\r\nBcc: x', "a@b.c"), '"EvilBcc: x" <a@b.c>');
  });

  test("looksLikeComplaint / detectListingQuery", () => {
    assert.equal(looksLikeComplaint("My portal is not working"), true);
    assert.equal(looksLikeComplaint("I want a refund"), true);
    assert.equal(looksLikeComplaint("When does the semester start?"), false);
    assert.equal(detectListingQuery("Karachi mein internship batao").kind, "job");
    assert.equal(detectListingQuery("Karachi mein internship batao").city, "karachi");
    assert.equal(detectListingQuery("show me scholarships for MS in Germany").scholarshipType, "ms_abroad");
    assert.equal(detectListingQuery("What is the internship credit hours policy?"), null);
    assert.equal(detectListingQuery("What is the fee?"), null);
  });

  test("countries + html helpers", () => {
    assert.deepEqual(countriesIn("Study in the UK or Germany"), ["United Kingdom", "Germany"]);
    assert.equal(countryMatches("Europe", "Hungary"), true);
    assert.equal(countryMatches("Germany", "Erasmus Mundus (Europe)"), true);
    assert.equal(countryMatches("Japan", "Germany"), false);
    assert.equal(htmlToText("<p>Hello&nbsp;<b>world</b></p><ul><li>One</li></ul><script>x()</script>"), "Hello world\n\n• One");
    assert.equal(htmlToText("&lt;p&gt;Escaped&lt;/p&gt;"), "Escaped");
  });
});

describe("Turnstile verification", () => {
  beforeEach(() => {
    fetchMock.reset();
    fetchMock.install();
    process.env.TURNSTILE_SECRET_KEY = "ts-secret";
  });
  afterEach(() => {
    fetchMock.uninstall();
    delete process.env.TURNSTILE_SECRET_KEY;
  });

  test("enabled only with a secret", () => {
    assert.equal(turnstileEnabled(), true);
    delete process.env.TURNSTILE_SECRET_KEY;
    assert.equal(turnstileEnabled(), false);
  });

  test("bad tokens are rejected without calling Cloudflare", async () => {
    for (const token of [undefined, "", 42, "x".repeat(2049)]) {
      assert.deepEqual(await verifyTurnstileToken(token), { ok: false });
    }
    assert.equal(fetchMock.calls.length, 0);
  });

  test("success, failure, Cloudflare errors and our misconfiguration", async () => {
    fetchMock.on("POST", () => true, () => json({ success: true }));
    assert.deepEqual(await verifyTurnstileToken("tok", "1.2.3.4"), { ok: true });
    const sent = new URLSearchParams(fetchMock.calls[0].body);
    assert.deepEqual(Object.fromEntries(sent), { secret: "ts-secret", response: "tok", remoteip: "1.2.3.4" });

    fetchMock.on("POST", () => true, () => json({ success: false, "error-codes": ["timeout-or-duplicate"] }));
    assert.deepEqual(await verifyTurnstileToken("tok"), { ok: false });
    fetchMock.on("POST", () => true, () => json({ success: false, "error-codes": ["invalid-input-secret"] }));
    assert.deepEqual(await verifyTurnstileToken("tok"), { ok: false, unavailable: true });
    fetchMock.on("POST", () => true, () => json({}, 500));
    assert.deepEqual(await verifyTurnstileToken("tok"), { ok: false, unavailable: true });
    fetchMock.on("POST", () => true, () => new TypeError("network down"));
    assert.deepEqual(await verifyTurnstileToken("tok"), { ok: false, unavailable: true });
  });
});
