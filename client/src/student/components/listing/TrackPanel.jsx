import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { ClipboardList, Loader2 } from "lucide-react";
import { saveApplication, removeApplication } from "../../../utils/careerApi";
import { APPLICATION_STEPS } from "../../../utils/applications";

// "Track your application" in a job/scholarship's detail view: where the
// student is (preparing → applied → interview → offer/rejected), the
// interview date and their notes. Reminders follow from these.
const toLocalInput = (d) => {
  if (!d) return "";
  const date = new Date(d);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const TrackPanel = ({ listing, onChange }) => {
  const token = useSelector((s) => s.auth.token);
  const app = listing.application;
  const [status, setStatus] = useState(app?.status || "");
  const [interviewAt, setInterviewAt] = useState(toLocalInput(app?.interviewAt));
  const [notes, setNotes] = useState(app?.notes || "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStatus(listing.application?.status || "");
    setInterviewAt(toLocalInput(listing.application?.interviewAt));
    setNotes(listing.application?.notes || "");
  }, [listing._id, listing.application]);

  const save = async (changes) => {
    setBusy(true);
    const res = await saveApplication(token, listing._id, changes);
    setBusy(false);
    if (!res.success) return toast.error(res.message);
    onChange?.({ status: res.application.status, interviewAt: res.application.interviewAt, notes: res.application.notes || "" });
    toast.success(changes.status === "applied" ? "Marked as applied. We'll remind you to follow up in a week." : "Tracker updated");
  };

  const pick = async (value) => {
    if (!value) {
      setBusy(true);
      const res = await removeApplication(token, listing._id);
      setBusy(false);
      if (!res.success) return toast.error(res.message);
      setStatus("");
      onChange?.(null);
      return;
    }
    setStatus(value);
    await save({ status: value });
  };

  return (
    <section className="p-3 rounded-control border border-border space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-heading inline-flex items-center gap-1.5">
          <ClipboardList className="w-4 h-4 text-primary dark:text-link" /> Track your application
        </h4>
        <Link to="/applications" className="text-xs font-semibold text-link focus-ring rounded">My Applications</Link>
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Application status">
        {[{ value: "", label: "Not tracking" }, ...APPLICATION_STEPS].map((s) => (
          <button
            key={s.value || "none"}
            type="button"
            role="radio"
            aria-checked={status === s.value}
            disabled={busy}
            onClick={() => pick(s.value)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold border focus-ring disabled:opacity-60 ${
              status === s.value ? "bg-primary text-on-primary border-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
            }`}
          >
            {s.label}
          </button>
        ))}
        {busy && <Loader2 className="w-4 h-4 animate-spin text-muted self-center" />}
      </div>
      {status && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="text-xs text-muted">
            Interview date (optional)
            <input
              type="datetime-local"
              value={interviewAt}
              onChange={(e) => setInterviewAt(e.target.value)}
              onBlur={() => interviewAt !== toLocalInput(app?.interviewAt) && save({ interviewAt: interviewAt ? new Date(interviewAt).toISOString() : null })}
              className="mt-1 w-full px-2 py-1.5 rounded-control border text-sm bg-input-bg border-input-border text-text"
            />
          </label>
          <label className="text-xs text-muted">
            Notes
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes.trim() !== (app?.notes || "") && save({ notes: notes.trim() })}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              placeholder="e.g. Sent CV to HR on 5 Dec"
              maxLength={2000}
              className="mt-1 w-full px-2 py-1.5 rounded-control border text-sm bg-input-bg border-input-border text-text placeholder:text-placeholder"
            />
          </label>
        </div>
      )}
    </section>
  );
};

export default TrackPanel;
