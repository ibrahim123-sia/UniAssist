import React from "react";
import { Link } from "react-router-dom";
import { Check, X, Sparkles, Lightbulb } from "lucide-react";
import { MatchBadge, EligibilityChip } from "./MatchBadge";

// "Why this matches you" box in a listing's detail view: the reasons, what's
// missing (skills to learn, eligibility gaps) and the skills the ad asks for.
const MatchDetails = ({ listing }) => {
  const { match } = listing;
  if (!match) {
    return (
      <div className="p-3 rounded-control border border-dashed border-border-strong text-sm text-muted flex items-start gap-2">
        <Lightbulb className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          Want to know how well this fits you?{" "}
          <Link to="/career-profile" className="text-link font-semibold">Fill in your career profile</Link> to see a match score and what you're missing.
        </span>
      </div>
    );
  }
  const eligibility = match.eligibility;
  return (
    <section className="p-3 rounded-control border border-border bg-surface-muted space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-bold text-heading inline-flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-primary dark:text-link" /> How well it fits you
        </h4>
        <MatchBadge match={match} />
        {eligibility && <EligibilityChip eligibility={eligibility} />}
      </div>
      {match.reasons?.length > 0 && (
        <ul className="space-y-1">
          {match.reasons.map((r) => (
            <li key={r} className="text-sm flex items-start gap-2 text-text">
              <Check className="w-4 h-4 mt-0.5 shrink-0 text-success" /> {r}
            </li>
          ))}
        </ul>
      )}
      {match.missing?.length > 0 && (
        <ul className="space-y-1">
          {match.missing.map((r) => (
            <li key={r} className="text-sm flex items-start gap-2 text-text">
              <X className="w-4 h-4 mt-0.5 shrink-0 text-danger" /> {r}
            </li>
          ))}
        </ul>
      )}
      {listing.skills?.length > 0 && listing.kind !== "event" && (
        <div>
          <p className="text-xs text-muted mb-1">Skills this asks for</p>
          <div className="flex flex-wrap gap-1.5">
            {listing.skills.map((s) => {
              const missing = match.missingSkills?.includes(s);
              return (
                <span
                  key={s}
                  className={`px-2 py-0.5 rounded-full border text-xs ${
                    missing ? "border-danger-border text-danger bg-danger-bg" : "border-border-strong text-pill bg-surface"
                  }`}
                  title={missing ? "You haven't listed this skill yet" : undefined}
                >
                  {s}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};

export default MatchDetails;
