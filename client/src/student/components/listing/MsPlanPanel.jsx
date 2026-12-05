import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import moment from "moment";
import { Plane, ChevronDown, ChevronUp, CalendarClock, CircleDot, Loader2 } from "lucide-react";
import { getMsPlan } from "../../../utils/careerApi";
import { MatchBadge, EligibilityChip } from "./MatchBadge";

// "Your MS-abroad plan": the Master's scholarships open now or coming up,
// each with its next window, the student's eligibility and dated steps.
const MAX_SHOWN = 6;

const MsPlanPanel = ({ onOpen }) => {
  const token = useSelector((s) => s.auth.token);
  const [plan, setPlan] = useState(null);
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    getMsPlan(token).then((res) => alive && setPlan(res.success ? res : { items: [], error: res.message }));
    return () => {
      alive = false;
    };
  }, [token]);

  if (!plan) {
    return (
      <div className="mb-4 p-4 rounded-card border border-border bg-surface shadow-card text-sm text-muted inline-flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Building your MS-abroad plan...
      </div>
    );
  }
  if (plan.error || !plan.items.length) return null;

  const items = [...plan.items].sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0) || new Date(a.closes) - new Date(b.closes));
  const shown = all ? items : items.slice(0, MAX_SHOWN);
  const today = moment().startOf("day");

  return (
    <section className="mb-5 rounded-card border border-border bg-surface shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-3 p-4 text-left focus-ring rounded-card"
        aria-expanded={open}
      >
        <span className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-control bg-icon-box text-primary dark:text-link flex items-center justify-center shrink-0">
            <Plane className="w-4.5 h-4.5" />
          </span>
          <span>
            <span className="block font-bold text-heading">Your MS-abroad plan</span>
            <span className="block text-xs text-muted mt-0.5">
              {plan.planning
                ? `${items.length} Master's scholarships, best fit first, with what to do by when.`
                : "Planning a Master's abroad? Turn it on in your career profile for a personal plan."}
            </span>
          </span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3">
          {!plan.planning && (
            <p className="text-sm text-muted">
              <Link to="/career-profile" className="text-link font-semibold">Add your CGPA, English test and target countries</Link> to see which of these you're eligible for.
            </p>
          )}
          <ol className="space-y-2.5">
            {shown.map((it) => {
              const closes = moment.utc(it.closes);
              const daysLeft = moment(closes.format("YYYY-MM-DD")).diff(today, "days");
              return (
                <li key={it.listing._id} className="p-3 rounded-control border border-border bg-surface-muted">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <button type="button" onClick={() => onOpen?.(it.listing._id)} className="text-left font-semibold text-heading hover:text-link focus-ring rounded">
                      {it.listing.title}
                    </button>
                    <div className="flex flex-wrap gap-1.5">
                      <MatchBadge match={it.match} />
                      <EligibilityChip eligibility={it.match?.eligibility} />
                    </div>
                  </div>
                  <p className="text-xs text-muted mt-1 inline-flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5" />
                    {it.opens && moment.utc(it.opens).isAfter(moment()) ? `Opens ${moment.utc(it.opens).format("MMM YYYY")} · ` : ""}
                    {it.exact ? `Deadline ${closes.format("D MMM YYYY")}` : `Usually closes ${closes.format("MMMM YYYY")}`}
                    {daysLeft >= 0 && daysLeft <= 60 && <span className="font-semibold text-warning"> · {daysLeft} days left</span>}
                    {it.listing.country && ` · ${it.listing.country}`}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {it.steps.map((s) => {
                      const late = moment(s.by).isBefore(today);
                      return (
                        <li key={s.text} className="text-xs flex items-start gap-1.5 text-text">
                          <CircleDot className={`w-3 h-3 mt-0.5 shrink-0 ${late ? "text-danger" : "text-primary dark:text-link"}`} />
                          <span>
                            {s.text}
                            {late && <span className="text-danger font-semibold"> (do this now)</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {it.match?.missing?.length > 0 && (
                    <p className="text-xs text-danger mt-1.5">{it.match.missing.slice(0, 2).join(" · ")}</p>
                  )}
                </li>
              );
            })}
          </ol>
          {items.length > MAX_SHOWN && (
            <button type="button" onClick={() => setAll((a) => !a)} className="text-sm font-semibold text-link focus-ring rounded">
              {all ? "Show fewer" : `Show all ${items.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export default MsPlanPanel;
