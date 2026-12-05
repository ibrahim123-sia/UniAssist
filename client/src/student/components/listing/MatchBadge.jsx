import React from "react";
import { Sparkles, CheckCircle2, AlertCircle, XCircle } from "lucide-react";

// "82% match" pill on a listing card, coloured by how good the fit is.
const TONES = {
  great: "bg-success-bg text-success border-success-border",
  good: "bg-info-bg text-info border-info-border",
  partial: "bg-warning-bg text-warning border-warning-border",
  low: "bg-surface-muted text-muted border-border-strong",
};
const matchTone = (score) => (score >= 75 ? "great" : score >= 55 ? "good" : score >= 35 ? "partial" : "low");

export const MatchBadge = ({ match, className = "" }) => {
  if (!match) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-bold whitespace-nowrap ${TONES[matchTone(match.score)]} ${className}`}
      title={match.label}
    >
      <Sparkles className="w-3 h-3" />
      {match.score}% match
    </span>
  );
};

const ELIGIBILITY = {
  eligible: { cls: "bg-success-bg text-success border-success-border", Icon: CheckCircle2 },
  check: { cls: "bg-warning-bg text-warning border-warning-border", Icon: AlertCircle },
  not_eligible: { cls: "bg-danger-bg text-danger border-danger-border", Icon: XCircle },
};

export const EligibilityChip = ({ eligibility }) => {
  if (!eligibility) return null;
  const { cls, Icon } = ELIGIBILITY[eligibility.status] || ELIGIBILITY.check;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${cls}`}>
      <Icon className="w-3 h-3" />
      {eligibility.label}
    </span>
  );
};

export default MatchBadge;
