import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import { Wand2, Loader2, Copy, FileText, ListChecks, PenLine } from "lucide-react";
import MarkdownContent from "../../../components/MarkdownContent";
import { askAssist } from "../../../utils/careerApi";

// "Help me apply": AI drafts for one listing, based on the student's career
// profile and CV — a cover letter, CV tips, an SOP outline or a checklist.
const TASKS = {
  job: [
    { task: "cover_letter", label: "Cover letter", icon: PenLine },
    { task: "cv_tips", label: "Tailor my CV", icon: FileText },
    { task: "checklist", label: "Checklist", icon: ListChecks },
  ],
  scholarship: [
    { task: "sop", label: "SOP outline", icon: PenLine },
    { task: "checklist", label: "Documents checklist", icon: ListChecks },
    { task: "cv_tips", label: "Tailor my CV", icon: FileText },
  ],
};

const AssistPanel = ({ listing }) => {
  const token = useSelector((s) => s.auth.token);
  const [language, setLanguage] = useState("english");
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null); // { task, text }

  useEffect(() => {
    setResult(null);
    setBusy(null);
  }, [listing?._id]);

  const tasks = TASKS[listing?.kind];
  if (!tasks) return null;

  const run = async (task) => {
    setBusy(task);
    const res = await askAssist(token, listing._id, task, language);
    setBusy(null);
    if (res.success) setResult({ task, text: res.text });
    else toast.error(res.message);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.text);
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
  };

  return (
    <section className="p-3 rounded-control border border-border space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-heading inline-flex items-center gap-1.5">
          <Wand2 className="w-4 h-4 text-primary dark:text-link" /> Help me apply
        </h4>
        <div className="inline-flex rounded-control border border-border-strong p-0.5 text-xs" role="radiogroup" aria-label="Language">
          {[
            { v: "english", l: "English" },
            { v: "roman_urdu", l: "Roman Urdu" },
          ].map(({ v, l }) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={language === v}
              onClick={() => setLanguage(v)}
              className={`px-2 py-0.5 rounded-[7px] font-semibold focus-ring ${language === v ? "bg-primary text-on-primary" : "text-label hover:bg-nav-hover"}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {tasks.map(({ task, label, icon }) => {
          const Icon = icon;
          return (
          <button
            key={task}
            type="button"
            onClick={() => run(task)}
            disabled={!!busy}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border focus-ring disabled:opacity-60 ${
              result?.task === task ? "bg-icon-box border-primary text-primary dark:text-link" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
            }`}
          >
            {busy === task ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Icon className="w-3.5 h-3.5" />}
            {label}
          </button>
          );
        })}
      </div>
      {busy && <p className="text-xs text-muted">Writing a draft from your profile...</p>}
      {result && !busy && (
        <div className="relative rounded-control bg-surface-muted border border-border p-3 text-sm max-h-80 overflow-y-auto">
          <button
            type="button"
            onClick={copy}
            className="absolute top-2 right-2 p-1.5 rounded-control bg-surface border border-border text-label hover:bg-nav-hover focus-ring"
            aria-label="Copy"
            title="Copy"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <MarkdownContent content={result.text} />
          <p className="text-[11px] text-muted mt-2">AI draft: check it and add your own details before sending.</p>
        </div>
      )}
    </section>
  );
};

export default AssistPanel;
