import React, { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import { Sparkles, X, Send, Loader2, RotateCcw, Check, Target, Mic, FileSearch, Compass } from "lucide-react";
import MarkdownContent from "../../../components/MarkdownContent";
import { askAssistant, setSaved, saveApplication, askAssist, downloadCalendar, getListing } from "../../../utils/careerApi";
import { safeHref } from "../../../utils/listings";

// Career Assistant on the jobs / scholarships / events pages. The student
// talks to it; it recommends, prepares (plans, mock interviews, reviews) and
// suggests actions. Actions are buttons — nothing happens until the student
// presses one, and applying itself always happens on the organisation's site.

const MODES = [
  { value: "chat", label: "Find & decide", icon: Compass },
  { value: "prepare", label: "Prepare me", icon: Target },
  { value: "interview", label: "Mock interview", icon: Mic },
  { value: "review", label: "Review my text", icon: FileSearch },
];

const STARTERS = {
  job: {
    chat: ["Which jobs or internships fit me best right now?", "Karachi mein meri skills ke hisaab se internship batao"],
    prepare: ["Make me a plan to get ready for my best match", "Which skills should I learn first, and how?"],
    interview: ["Start a mock interview for this job"],
    review: ["Review my cover letter (I'll paste it next)"],
  },
  scholarship: {
    chat: ["Which scholarships should I go for?", "MS ke liye kaun si scholarships mere liye sahi hain?"],
    prepare: ["Make my timeline: IELTS, SOP, recommendation letters", "What documents do I need and by when?"],
    interview: ["Start a mock scholarship interview"],
    review: ["Review my SOP (I'll paste it next)"],
  },
  event: {
    chat: ["Which events should I attend?", "Is hafte kaunse events mere kaam ke hain?"],
    prepare: ["How should I prepare for this event?", "Help me form a hackathon plan"],
    interview: ["Practise my 1-minute introduction for the job fair"],
    review: ["Review my elevator pitch (I'll paste it next)"],
  },
};

const ACTION_LABELS = {
  open_listing: "Open",
  save: "Save",
  track: "Track",
  draft: "Draft",
  calendar: "Add to calendar",
  apply_link: "Open apply page",
  start_interview: "Start mock interview",
};

const storeKey = (kind) => `uniassist-assistant-${kind}`;
const loadThread = (kind) => {
  try {
    return JSON.parse(sessionStorage.getItem(storeKey(kind)) || "null");
  } catch {
    return null;
  }
};

const AssistantDrawer = ({ kind, scholarshipType, open, onClose, focus, onOpenListing, onListingChanged }) => {
  const token = useSelector((s) => s.auth.token);
  const saved = loadThread(kind);
  const [messages, setMessages] = useState(saved?.messages || []);
  const [mode, setMode] = useState(saved?.mode || "chat");
  const [listing, setListing] = useState(saved?.listing || null); // { id, title }
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState({});
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(storeKey(kind), JSON.stringify({ messages: messages.slice(-30), mode, listing }));
    } catch {
      // private mode / storage blocked: the thread just isn't kept
    }
  }, [kind, messages, mode, listing]);

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView,
    // and an effect may only return a cleanup function.
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  // Opened from a listing ("Prepare me" / "Mock interview") or a reminder link.
  // Each request runs once: closing and reopening keeps the conversation.
  const handledFocusRef = useRef(null);
  useEffect(() => {
    if (!open || !focus || handledFocusRef.current === focus.at) return;
    handledFocusRef.current = focus.at;
    setListing(focus.listingId ? { id: focus.listingId, title: focus.title } : null);
    if (focus.mode) setMode(focus.mode);
    if (focus.prompt) send(focus.prompt, focus.mode, focus.listingId ? { id: focus.listingId, title: focus.title } : null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focus]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  const send = async (text, modeArg = mode, listingArg = listing, fresh = false) => {
    const content = (text || "").trim();
    if (!content || busy) return;
    const history = fresh ? [] : messages;
    const next = [...history, { role: "user", content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    const res = await askAssistant(token, {
      tab: kind,
      mode: modeArg,
      listingId: listingArg?.id,
      scholarshipType,
      messages: next.map((m) => ({ role: m.role, content: m.content })),
    });
    setBusy(false);
    if (!res.success) {
      setMessages([...next, { role: "assistant", content: res.message || "Something went wrong. Please try again.", error: true }]);
      return;
    }
    setMessages([...next, { role: "assistant", content: res.reply, actions: res.actions }]);
  };

  const runAction = async (a, key) => {
    const id = a.listingId;
    try {
      if (a.type === "open_listing") return onOpenListing?.(id);
      if (a.type === "start_interview") {
        setMode("interview");
        const l = { id, title: a.listingTitle };
        setListing(l);
        return send("Start the mock interview", "interview", l);
      }
      if (a.type === "save") {
        const res = await setSaved(token, id, true);
        if (!res.success) throw new Error(res.message);
        onListingChanged?.(id, { saved: true });
        toast.success("Saved. You'll get a deadline reminder.");
      } else if (a.type === "track") {
        const res = await saveApplication(token, id, { status: a.status || "preparing" });
        if (!res.success) throw new Error(res.message);
        onListingChanged?.(id, { application: { status: res.application.status } });
        toast.success("Added to My Applications");
      } else if (a.type === "calendar") {
        const res = await downloadCalendar(token, { _id: id, title: a.listingTitle });
        if (res?.success === false) throw new Error(res.message);
      } else if (a.type === "apply_link") {
        const res = await getListing(token, id);
        const href = safeHref(res.listing?.applyUrl) || safeHref(res.listing?.sourceUrl);
        if (!href) throw new Error("No apply link for this one");
        window.open(href, "_blank", "noopener,noreferrer");
      } else if (a.type === "draft") {
        setBusy(true);
        const language = /\b(kya|hai|mujhe|batao|kaise)\b/i.test(messages.filter((m) => m.role === "user").slice(-1)[0]?.content || "") ? "roman_urdu" : "english";
        const res = await askAssist(token, id, a.task || "cover_letter", language);
        setBusy(false);
        if (!res.success) throw new Error(res.message);
        setMessages((m) => [...m, { role: "assistant", content: res.text, draft: true }]);
      }
      setDone((d) => ({ ...d, [key]: true }));
    } catch (error) {
      setBusy(false);
      toast.error(error.message || "That didn't work");
    }
  };

  const reset = () => {
    setMessages([]);
    setDone({});
    setListing(null);
    setMode("chat");
  };

  if (!open) return null;
  const starters = STARTERS[kind]?.[mode] || [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Career Assistant">
      <button type="button" className="absolute inset-0 bg-overlay" aria-label="Close" onClick={onClose} />
      <aside className="relative w-full sm:w-[440px] h-full bg-surface border-l border-border shadow-panel flex flex-col">
        <header className="p-3 border-b border-border flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-accent-soft text-accent-strong flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-heading text-sm">Career Assistant</p>
            <p className="text-[11px] text-muted truncate">
              {listing?.title ? `About: ${listing.title}` : "Finds, prepares and helps you apply. You stay in control."}
            </p>
          </div>
          <button type="button" onClick={reset} className="p-1.5 rounded-control text-muted hover:bg-nav-hover focus-ring" title="New conversation" aria-label="New conversation">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button type="button" onClick={onClose} className="p-1.5 rounded-control text-muted hover:bg-nav-hover focus-ring" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="px-3 pt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="What to do">
          {MODES.map(({ value, label, icon }) => {
            const Icon = icon;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border focus-ring ${
                  mode === value ? "bg-primary text-on-primary border-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
                }`}
              >
                <Icon className="w-3 h-3" /> {label}
              </button>
            );
          })}
          {listing && (
            <button type="button" onClick={() => setListing(null)} className="text-[11px] text-link underline self-center ml-1">
              clear listing
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {messages.length === 0 && (
            <div className="text-sm text-muted space-y-2">
              <p>
                {mode === "interview"
                  ? "Open a listing and press “Mock interview”, or ask for one here. I'll ask one question at a time and score your answers."
                  : mode === "review"
                    ? "Paste your cover letter, SOP or CV text and I'll tell you what to fix."
                    : mode === "prepare"
                      ? "I'll make a step-by-step plan: skills to learn, documents, dates."
                      : "Tell me what you're looking for. I use your career profile and the listings here."}
              </p>
              <div className="flex flex-col gap-1.5">
                {starters.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="text-left px-3 py-2 rounded-control border border-border-strong text-sm text-label hover:bg-nav-hover focus-ring"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
              <div
                className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm ${
                  m.role === "user" ? "bg-primary text-on-primary rounded-br-[4px]" : m.error ? "bg-danger-bg text-danger" : "bg-ai-bubble text-ai-bubble-text rounded-tl-[4px]"
                }`}
              >
                {m.role === "user" ? <p className="whitespace-pre-wrap">{m.content}</p> : <MarkdownContent content={m.content} />}
                {m.draft && <p className="text-[11px] opacity-70 mt-1">AI draft: check it and add your own details.</p>}
                {m.actions?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.actions.map((a, j) => {
                      const key = `${i}-${j}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={done[key] || busy}
                          onClick={() => runAction(a, key)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border border-primary text-primary dark:text-link bg-surface hover:bg-nav-hover disabled:opacity-60 focus-ring"
                          title={a.listingTitle}
                        >
                          {done[key] && <Check className="w-3 h-3" />}
                          {a.label || ACTION_LABELS[a.type]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <p className="text-xs text-muted inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Thinking…
            </p>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="p-3 border-t border-border flex items-end gap-2"
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={mode === "review" ? 4 : 2}
            maxLength={4000}
            placeholder={mode === "review" ? "Paste your text here…" : mode === "interview" ? "Type your answer…" : "Ask in English or Roman Urdu…"}
            className="flex-1 resize-none px-3 py-2 rounded-control border text-sm bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none"
          />
          <button type="submit" disabled={busy || !input.trim()} className="p-2.5 rounded-control bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-50 focus-ring" aria-label="Send">
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
};

export default AssistantDrawer;
