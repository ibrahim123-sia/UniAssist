import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Send, CheckCircle2, Briefcase, GraduationCap } from "lucide-react";
import ThemeToggle from "../components/ThemeToggle";
import { submitOpportunity } from "../utils/careerApi";

// Public form (no login) for employers and MAJU's career office to share a
// job/internship or scholarship. It arrives as a draft the admin reviews.

const inputClass =
  "w-full px-3 py-2.5 rounded-control border text-sm bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]";
const labelClass = "text-[13px] font-semibold block mb-1.5 text-label";

const EMPTY = {
  kind: "job",
  title: "",
  organization: "",
  location: "",
  employmentType: "",
  salary: "",
  fundingType: "",
  amount: "",
  degreeLevel: "",
  scholarshipType: "",
  eligibility: "",
  description: "",
  requirements: "",
  applyUrl: "",
  deadline: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  website: "", // honeypot
};

const Field = ({ id, label, required, children, hint }) => (
  <div>
    <label htmlFor={id} className={labelClass}>
      {label} {required && <span className="text-danger">*</span>}
    </label>
    {children}
    {hint && <p className="text-xs text-muted mt-1">{hint}</p>}
  </div>
);

const PostOpportunity = () => {
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const isJob = form.kind === "job";

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSending(true);
    const res = await submitOpportunity(form);
    setSending(false);
    if (res.success) setDone(true);
    else setError(res.message);
  };

  return (
    <div className="min-h-screen bg-bg text-text">
      <ThemeToggle className="fixed top-4 right-4 z-50" />
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-primary">
            <span className="text-on-primary font-extrabold text-2xl leading-none">M</span>
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-heading">Share an opportunity with MAJU students</h1>
            <p className="text-sm text-muted">For employers and the university's career office. The UniAssist team reviews it before students see it.</p>
          </div>
        </div>

        {done ? (
          <div className="rounded-panel border bg-surface border-border shadow-panel p-8 text-center">
            <CheckCircle2 className="w-12 h-12 mx-auto text-success mb-3" />
            <h2 className="text-xl font-extrabold text-heading">Thank you, it's been sent</h2>
            <p className="text-sm text-muted mt-2">
              The university will review it and publish it for the students it suits. They may contact you at {form.contactEmail}.
            </p>
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY);
                setDone(false);
              }}
              className="mt-5 px-4 py-2 rounded-control text-sm font-semibold bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring"
            >
              Share another
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="rounded-panel border bg-surface border-border shadow-panel p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type">
              {[
                { value: "job", label: "Job / internship", icon: Briefcase },
                { value: "scholarship", label: "Scholarship", icon: GraduationCap },
              ].map(({ value, label, icon }) => {
                const Icon = icon;
                return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={form.kind === value}
                  onClick={() => setForm((f) => ({ ...f, kind: value }))}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-control border text-sm font-semibold focus-ring ${
                    form.kind === value ? "bg-primary text-on-primary border-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
                  }`}
                >
                  <Icon className="w-4 h-4" /> {label}
                </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field id="po-title" label="Title" required>
                  <input id="po-title" value={form.title} onChange={set("title")} maxLength={200} required placeholder={isJob ? "e.g. Software Engineering Intern" : "e.g. Merit Scholarship for MS"} className={inputClass} />
                </Field>
              </div>
              <Field id="po-org" label="Organization" required>
                <input id="po-org" value={form.organization} onChange={set("organization")} maxLength={200} required className={inputClass} />
              </Field>
              <Field id="po-loc" label={isJob ? "Location" : "Country / city"}>
                <input id="po-loc" value={form.location} onChange={set("location")} maxLength={200} placeholder={isJob ? "e.g. Karachi, or Remote" : "e.g. Germany"} className={inputClass} />
              </Field>
              {isJob ? (
                <>
                  <Field id="po-type" label="Type">
                    <select id="po-type" value={form.employmentType} onChange={set("employmentType")} className={inputClass}>
                      <option value="">Choose</option>
                      {["Internship", "Full-time", "Part-time", "Contract"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </Field>
                  <Field id="po-sal" label="Salary / stipend">
                    <input id="po-sal" value={form.salary} onChange={set("salary")} maxLength={200} placeholder="e.g. PKR 40,000 / month" className={inputClass} />
                  </Field>
                </>
              ) : (
                <>
                  <Field id="po-fund" label="Funding">
                    <input id="po-fund" value={form.fundingType} onChange={set("fundingType")} maxLength={100} placeholder="e.g. Fully funded" className={inputClass} />
                  </Field>
                  <Field id="po-level" label="Degree level">
                    <input id="po-level" value={form.degreeLevel} onChange={set("degreeLevel")} maxLength={100} placeholder="e.g. Masters" className={inputClass} />
                  </Field>
                  <Field id="po-stype" label="Scholarship for">
                    <select id="po-stype" value={form.scholarshipType} onChange={set("scholarshipType")} className={inputClass}>
                      <option value="">Choose</option>
                      <option value="ms_abroad">A Master's / PhD abroad</option>
                      <option value="bs_funding">Current BS students (fee / funding)</option>
                    </select>
                  </Field>
                </>
              )}
              <Field id="po-dl" label="Application deadline">
                <input id="po-dl" type="date" value={form.deadline} onChange={set("deadline")} className={inputClass} />
              </Field>
              <Field id="po-url" label="Link to apply" required>
                <input id="po-url" type="url" value={form.applyUrl} onChange={set("applyUrl")} maxLength={2000} required placeholder="https://..." className={inputClass} />
              </Field>
            </div>

            <Field id="po-desc" label="Description" required hint="What the role or scholarship is, who it's for, and what it offers.">
              <textarea id="po-desc" value={form.description} onChange={set("description")} maxLength={5000} required rows={6} className={inputClass} />
            </Field>
            <Field id="po-req" label={isJob ? "Requirements" : "Requirements / documents"}>
              <textarea id="po-req" value={form.requirements} onChange={set("requirements")} maxLength={3000} rows={4} placeholder={isJob ? "Skills, degree, experience..." : "Documents, tests..."} className={inputClass} />
            </Field>
            {!isJob && (
              <Field id="po-elig" label="Eligibility" hint="e.g. minimum CGPA, IELTS score, years of experience.">
                <textarea id="po-elig" value={form.eligibility} onChange={set("eligibility")} maxLength={3000} rows={3} className={inputClass} />
              </Field>
            )}

            <div className="pt-2 border-t border-border">
              <p className="text-sm font-bold text-heading mb-3">Your contact details (not shown to students)</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field id="po-cn" label="Name" required>
                  <input id="po-cn" value={form.contactName} onChange={set("contactName")} maxLength={120} required className={inputClass} />
                </Field>
                <Field id="po-ce" label="Email" required>
                  <input id="po-ce" type="email" value={form.contactEmail} onChange={set("contactEmail")} maxLength={200} required className={inputClass} />
                </Field>
                <Field id="po-cp" label="Phone">
                  <input id="po-cp" value={form.contactPhone} onChange={set("contactPhone")} maxLength={40} className={inputClass} />
                </Field>
              </div>
            </div>
            {/* Honeypot: hidden from people, filled by bots. */}
            <input type="text" name="website" value={form.website} onChange={set("website")} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

            {error && <p className="text-sm text-danger" role="alert">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link to="/" className="text-sm text-link font-semibold focus-ring rounded">Back to UniAssist</Link>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-control font-bold text-sm bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-60 focus-ring"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send for review
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default PostOpportunity;
