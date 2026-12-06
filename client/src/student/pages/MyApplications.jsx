import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import moment from "moment";
import { ClipboardList, Briefcase, GraduationCap, ExternalLink, Loader2, CalendarClock, Bell } from "lucide-react";
import { listApplications, saveApplication } from "../../utils/careerApi";
import { APPLICATION_STEPS, applicationLabel } from "../../utils/applications";
import { safeHref } from "../../utils/listings";

// The student's application tracker: everything they're preparing for or
// have applied to, grouped by stage, with interview dates and follow-ups.

const STAGES = [
  { key: "preparing", hint: "Getting ready to apply" },
  { key: "applied", hint: "Waiting to hear back" },
  { key: "interview", hint: "Interview stage" },
  { key: "offer", hint: "Offers" },
  { key: "closed", hint: "Not selected or withdrawn" },
];
const stageOf = (status) => (["rejected", "withdrawn"].includes(status) ? "closed" : status);

const TONE = {
  preparing: "bg-surface-muted text-muted border-border-strong",
  applied: "bg-info-bg text-info border-info-border",
  interview: "bg-warning-bg text-warning border-warning-border",
  offer: "bg-success-bg text-success border-success-border",
  rejected: "bg-danger-bg text-danger border-danger-border",
  withdrawn: "bg-surface-muted text-muted border-border-strong",
};

const MyApplications = () => {
  const token = useSelector((s) => s.auth.token);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    const res = await listApplications(token);
    if (res.success) setData(res);
    else setError(res.message);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const move = async (app, status) => {
    const res = await saveApplication(token, app.listingId, { status });
    if (!res.success) return toast.error(res.message);
    toast.success(`Moved to ${applicationLabel(status)}`);
    load();
  };

  if (error) return <div className="p-6 text-sm text-danger">{error}</div>;
  if (!data) {
    return (
      <div className="h-full flex items-center justify-center bg-bg text-muted">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }

  const apps = data.applications;
  const upcoming = apps
    .filter((a) => a.interviewAt && moment(a.interviewAt).isAfter(moment()))
    .sort((a, b) => new Date(a.interviewAt) - new Date(b.interviewAt));

  return (
    <div className="h-full overflow-y-auto bg-bg text-text">
      <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-5">
        <header>
          <h1 className="text-2xl font-extrabold text-heading">My Applications</h1>
          <p className="text-sm mt-1 text-muted">
            Jobs, internships and scholarships you're preparing for or have applied to. You apply on the organisation's site; track it here and we'll remind you to follow up.
          </p>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STAGES.map((s) => {
            const n = apps.filter((a) => stageOf(a.status) === s.key).length;
            return (
              <div key={s.key} className="p-3 rounded-card border border-border bg-surface shadow-card">
                <p className="text-2xl font-extrabold text-heading">{n}</p>
                <p className="text-xs font-semibold text-label">{s.key === "closed" ? "Closed" : applicationLabel(s.key)}</p>
                <p className="text-[11px] text-muted">{s.hint}</p>
              </div>
            );
          })}
        </div>

        {upcoming.length > 0 && (
          <section className="p-4 rounded-card border border-warning-border bg-warning-bg">
            <h2 className="text-sm font-bold text-heading inline-flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-warning" /> Upcoming interviews
            </h2>
            <ul className="mt-2 space-y-1">
              {upcoming.map((a) => (
                <li key={a._id} className="text-sm text-text">
                  <b>{moment(a.interviewAt).format("ddd, D MMM, h:mm A")}</b>: {a.listing?.title}
                  {a.listing?.organization ? ` (${a.listing.organization})` : ""}{" "}
                  <Link
                    to={`${a.listing?.kind === "scholarship" ? "/scholarships" : "/jobs"}?id=${a.listingId}&assistant=interview`}
                    className="text-link font-semibold"
                  >
                    Practise with a mock interview
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {apps.length === 0 ? (
          <div className="text-center py-16 border border-border bg-surface rounded-card shadow-card">
            <ClipboardList className="w-12 h-12 mx-auto mb-3 text-muted" />
            <p className="text-base font-bold text-heading">Nothing tracked yet</p>
            <p className="text-sm mt-1 text-muted">
              Open a <Link to="/jobs" className="text-link font-semibold">job</Link> or{" "}
              <Link to="/scholarships" className="text-link font-semibold">scholarship</Link> and use "Track your application".
            </p>
          </div>
        ) : (
          <div className="rounded-card border border-border bg-surface shadow-card divide-y divide-border">
            {apps.map((a) => {
              const Icon = a.listing?.kind === "scholarship" ? GraduationCap : Briefcase;
              const page = a.listing?.kind === "scholarship" ? "/scholarships" : "/jobs";
              const href = safeHref(a.listing?.applyUrl);
              const followDue = a.status === "applied" && a.followUpAt && moment(a.followUpAt).isBefore(moment());
              return (
                <div key={a._id} className="p-4 flex flex-wrap items-start gap-3">
                  <span className="w-9 h-9 rounded-control bg-icon-box text-primary dark:text-link flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link to={`${page}?id=${a.listingId}`} className="font-bold text-heading hover:text-link">
                      {a.listing?.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {[a.listing?.organization, a.deadline ? `deadline ${moment.utc(a.deadline).format("D MMM YYYY")}` : null, a.listingStatus !== "published" ? "listing closed" : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {a.notes && <p className="text-xs text-text mt-1">Note: {a.notes}</p>}
                    {followDue && (
                      <p className="text-xs text-warning mt-1 inline-flex items-center gap-1">
                        <Bell className="w-3 h-3" /> A week since you applied: worth a short follow-up email.
                      </p>
                    )}
                    <p className="text-[11px] text-muted mt-1">
                      {a.timeline.map((t) => `${applicationLabel(t.status)} ${moment(t.at).format("D MMM")}`).join(" → ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${TONE[a.status]}`}>{applicationLabel(a.status)}</span>
                    <select
                      value={a.status}
                      onChange={(e) => move(a, e.target.value)}
                      aria-label={`Status of ${a.listing?.title}`}
                      className="px-2 py-1 rounded-control border text-xs bg-input-bg border-input-border text-text"
                    >
                      {APPLICATION_STEPS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                    {href && (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-link inline-flex items-center gap-1">
                        Apply page <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default MyApplications;
