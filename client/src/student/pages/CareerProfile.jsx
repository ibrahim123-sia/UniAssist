import React, { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { FileText, Upload, X, Save, Loader2, Plane, Briefcase, Sparkles, Trash2 } from "lucide-react";
import { getCareerProfile, saveCareerProfile, uploadCv, removeCv } from "../../utils/careerApi";

// What the jobs/scholarships match score, eligibility check and MS-abroad
// plan are worked out from. Every field is optional.

const CITY_OPTIONS = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Hyderabad", "Remote"];
const COUNTRY_OPTIONS = ["USA", "United Kingdom", "Germany", "Europe", "Canada", "Australia", "China", "Turkey", "South Korea", "Japan", "Hungary", "Sweden", "France", "Netherlands"];
const SKILL_SUGGESTIONS = ["Python", "Java", "JavaScript", "React", "Node.js", "SQL", "Machine Learning", "Data Analysis", "Power BI", "Excel", "Flutter", "Django", "Git", "Docker", "AWS", "UI/UX Design", "Communication", "Digital Marketing", "Finance", "Project Management"];
const INTEREST_SUGGESTIONS = ["AI", "Web development", "Mobile apps", "Data science", "Cybersecurity", "Cloud", "Game development", "Fintech", "Entrepreneurship", "Research", "Marketing"];
const SCORE_HINT = { IELTS: "0 – 9 (e.g. 6.5)", TOEFL: "0 – 120", PTE: "10 – 90", Duolingo: "10 – 160" };

const inputClass =
  "w-full px-3 py-2 rounded-control border text-sm bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]";
const labelClass = "text-[13px] font-semibold block mb-1.5 text-label";

const Card = ({ icon, title, subtitle, children }) => {
  const Icon = icon;
  return (
  <section className="p-5 rounded-card border bg-surface border-border shadow-card space-y-4">
    <div className="flex items-start gap-3">
      <span className="w-9 h-9 rounded-control bg-icon-box text-primary dark:text-link flex items-center justify-center shrink-0">
        <Icon className="w-4.5 h-4.5" />
      </span>
      <div>
        <h2 className="font-bold text-heading">{title}</h2>
        {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
      </div>
    </div>
    {children}
  </section>
  );
};

// Free-text tags: Enter or comma adds one; suggestions add with one click.
const TagInput = ({ id, values, onChange, placeholder, suggestions = [], max = 30 }) => {
  const [text, setText] = useState("");
  const add = (raw) => {
    const v = raw.trim().replace(/\s+/g, " ");
    if (!v || values.length >= max || values.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    onChange([...values, v.slice(0, 40)]);
  };
  const remaining = suggestions.filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase())).slice(0, 10);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5 p-2 rounded-control border bg-input-bg border-input-border focus-within:border-primary">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full text-xs font-medium bg-icon-box text-primary dark:text-link">
            {v}
            <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="p-0.5 rounded-full hover:bg-nav-hover focus-ring" aria-label={`Remove ${v}`}>
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(text);
              setText("");
            } else if (e.key === "Backspace" && !text && values.length) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={() => {
            if (text.trim()) {
              add(text);
              setText("");
            }
          }}
          placeholder={values.length ? "" : placeholder}
          className="flex-1 min-w-[140px] bg-transparent text-sm text-text placeholder:text-placeholder focus:outline-none px-1"
        />
      </div>
      {remaining.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {remaining.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="px-2 py-0.5 rounded-full border border-dashed border-border-strong text-xs text-muted hover:text-text hover:bg-nav-hover focus-ring"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const ChipGroup = ({ options, values, onChange, label }) => (
  <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
    {options.map((o) => {
      const on = values.includes(o);
      return (
        <button
          key={o}
          type="button"
          aria-pressed={on}
          onClick={() => onChange(on ? values.filter((v) => v !== o) : [...values, o])}
          className={`px-3 py-1 rounded-full border text-sm font-medium transition-colors focus-ring ${
            on ? "bg-primary text-on-primary border-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
          }`}
        >
          {o}
        </button>
      );
    })}
  </div>
);

const toForm = (p) => ({
  semester: p.semester ?? "",
  cgpa: p.cgpa ?? "",
  workExperienceYears: p.workExperienceYears ?? "",
  skills: p.skills || [],
  interests: p.interests || [],
  preferredCities: p.preferredCities || [],
  jobTypes: p.jobTypes || [],
  planningMsAbroad: !!p.planningMsAbroad,
  msField: p.msField || "",
  targetCountries: p.targetCountries || [],
  englishTest: p.englishTest || "",
  englishScore: p.englishScore ?? "",
});

const CareerProfile = () => {
  const token = useSelector((s) => s.auth.token);
  const user = useSelector((s) => s.auth.user);
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const fileRef = useRef(null);

  const load = async () => {
    setError(null);
    const res = await getCareerProfile(token);
    if (res.success) {
      setData(res);
      setForm(toForm(res.profile));
    } else setError(res.message);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const onSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    const body = {
      ...form,
      semester: form.semester === "" ? null : Number(form.semester),
      cgpa: form.cgpa === "" ? null : Number(form.cgpa),
      workExperienceYears: form.workExperienceYears === "" ? null : Number(form.workExperienceYears),
      englishTest: form.englishTest || null,
      englishScore: form.englishTest && form.englishScore !== "" ? Number(form.englishScore) : null,
      msField: form.msField.trim() || null,
    };
    const res = await saveCareerProfile(token, body);
    setSaving(false);
    if (res.success) {
      setData(res);
      setForm(toForm(res.profile));
      toast.success("Profile saved. Your matches are updated.");
    } else toast.error(res.message);
  };

  const onPickCv = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error("CV must be under 5MB.");
    setUploading(true);
    const res = await uploadCv(token, file);
    setUploading(false);
    if (res.success) {
      setData(res);
      toast.success(res.found?.length ? `Read your CV: found ${res.found.length} skills.` : "Read your CV, but found no skills we know. Add them below.");
    } else toast.error(res.message);
  };

  const onRemoveCv = async () => {
    const res = await removeCv(token);
    if (res.success) {
      setData(res);
      toast.success("CV removed");
    } else toast.error(res.message);
  };

  if (error) {
    return (
      <div className="h-full overflow-y-auto bg-bg text-text p-6">
        <p className="text-danger text-sm">{error}</p>
        <button onClick={load} className="mt-2 text-sm font-semibold text-link focus-ring rounded">Try again</button>
      </div>
    );
  }
  if (!form) {
    return (
      <div className="h-full flex items-center justify-center bg-bg text-muted">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }

  const { completeness, profile } = data;
  const pct = completeness.percent;

  return (
    <div className="h-full overflow-y-auto bg-bg text-text">
      <form onSubmit={onSave} className="max-w-3xl mx-auto p-4 md:p-6 space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-heading">Career profile</h1>
            <p className="text-sm mt-1 text-muted">
              Used to match you to jobs, scholarships and events, and to check your eligibility. Only you and the AI helper see it.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-control font-bold text-sm bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-60 focus-ring"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save profile
          </button>
        </header>

        <div className="p-4 rounded-card border bg-surface border-border shadow-card">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-semibold text-heading">Profile {pct}% complete</span>
            <span className="text-muted">{user?.program}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-muted overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          {completeness.missing.length > 0 ? (
            <p className="text-xs text-muted mt-2">To get better matches, add {completeness.missing.join(", ")}.</p>
          ) : (
            <p className="text-xs text-muted mt-2">
              All set. See your matches on <Link to="/jobs" className="text-link font-semibold">Jobs</Link> and{" "}
              <Link to="/scholarships" className="text-link font-semibold">Scholarships</Link>.
            </p>
          )}
        </div>

        <Card icon={FileText} title="Your CV" subtitle="Upload a PDF or Word file. We read the skills from it; the file itself isn't stored.">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-control text-sm font-semibold bg-surface border border-border-strong text-label hover:bg-nav-hover disabled:opacity-60 focus-ring"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploading ? "Reading your CV..." : profile.cvFileName ? "Upload a new CV" : "Upload CV"}
            </button>
            <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" className="hidden" onChange={onPickCv} />
            {profile.cvFileName && (
              <span className="inline-flex items-center gap-2 text-sm text-muted">
                <FileText className="w-4 h-4" /> {profile.cvFileName}
                <button type="button" onClick={onRemoveCv} className="p-1 rounded hover:bg-nav-hover text-danger focus-ring" aria-label="Remove CV">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>
          {profile.cvSkills?.length > 0 && (
            <div>
              <p className="text-xs text-muted mb-1.5">Skills found in your CV (counted automatically):</p>
              <div className="flex flex-wrap gap-1.5">
                {profile.cvSkills.map((s) => (
                  <span key={s} className="px-2 py-0.5 rounded-full border border-border-strong text-xs text-pill">{s}</span>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card icon={Briefcase} title="Studies and skills" subtitle="For jobs, internships and events.">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cp-sem" className={labelClass}>Semester</label>
              <select id="cp-sem" value={form.semester} onChange={(e) => set("semester")(e.target.value)} className={inputClass}>
                <option value="">Not set</option>
                {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
                <option value="9">Graduated</option>
              </select>
            </div>
            <div>
              <label htmlFor="cp-cgpa" className={labelClass}>CGPA (out of 4)</label>
              <input id="cp-cgpa" type="number" step="0.01" min="0" max="4" value={form.cgpa} onChange={(e) => set("cgpa")(e.target.value)} placeholder="e.g. 3.2" className={inputClass} />
            </div>
            <div>
              <label htmlFor="cp-exp" className={labelClass}>Work experience (years)</label>
              <input id="cp-exp" type="number" step="0.5" min="0" max="40" value={form.workExperienceYears} onChange={(e) => set("workExperienceYears")(e.target.value)} placeholder="0 if none" className={inputClass} />
            </div>
          </div>
          <div>
            <label htmlFor="cp-skills" className={labelClass}>Skills</label>
            <TagInput id="cp-skills" values={form.skills} onChange={set("skills")} placeholder="Type a skill and press Enter" suggestions={SKILL_SUGGESTIONS} max={40} />
          </div>
          <div>
            <label htmlFor="cp-int" className={labelClass}>Interests</label>
            <TagInput id="cp-int" values={form.interests} onChange={set("interests")} placeholder="e.g. AI, fintech, game development" suggestions={INTEREST_SUGGESTIONS} max={20} />
          </div>
          <div>
            <span className={labelClass}>Where you'd work</span>
            <ChipGroup label="Preferred cities" options={[...new Set([...CITY_OPTIONS, ...form.preferredCities])]} values={form.preferredCities} onChange={set("preferredCities")} />
          </div>
          <div>
            <span className={labelClass}>What you're looking for</span>
            <ChipGroup label="Job types" options={data.options.jobTypes} values={form.jobTypes} onChange={set("jobTypes")} />
          </div>
        </Card>

        <Card icon={Plane} title="Master's abroad" subtitle="For the scholarship eligibility check and your MS plan.">
          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input type="checkbox" checked={form.planningMsAbroad} onChange={(e) => set("planningMsAbroad")(e.target.checked)} className="w-4 h-4 accent-primary" />
            I'm planning a Master's abroad
          </label>
          {form.planningMsAbroad && (
            <>
              <div>
                <label htmlFor="cp-field" className={labelClass}>Field you want to study</label>
                <input id="cp-field" value={form.msField} onChange={(e) => set("msField")(e.target.value)} maxLength={120} placeholder="e.g. Data Science, Computer Science, MBA" className={inputClass} />
              </div>
              <div>
                <span className={labelClass}>Countries you're interested in</span>
                <ChipGroup label="Target countries" options={COUNTRY_OPTIONS} values={form.targetCountries} onChange={set("targetCountries")} />
              </div>
            </>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cp-test" className={labelClass}>English test</label>
              <select id="cp-test" value={form.englishTest} onChange={(e) => setForm((f) => ({ ...f, englishTest: e.target.value, englishScore: "" }))} className={inputClass}>
                <option value="">Not taken yet</option>
                {data.options.englishTests.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            {form.englishTest && (
              <div>
                <label htmlFor="cp-score" className={labelClass}>Overall score</label>
                <input id="cp-score" type="number" step="0.5" value={form.englishScore} onChange={(e) => set("englishScore")(e.target.value)} placeholder={SCORE_HINT[form.englishTest]} className={inputClass} />
              </div>
            )}
          </div>
        </Card>

        <div className="flex items-center justify-between gap-3 pb-6">
          <p className="text-xs text-muted inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Matches update as soon as you save.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-control font-bold text-sm bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-60 focus-ring"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save profile
          </button>
        </div>
      </form>
    </div>
  );
};

export default CareerProfile;
