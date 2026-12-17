import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import moment from "moment";
import {
  Briefcase,
  GraduationCap,
  CalendarDays,
  Loader2,
  RefreshCw,
  Trash2,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Plane,
  Search,
  PlugZap,
  HeartPulse,
  Info,
  ExternalLink,
  Copy,
  Globe,
  Filter,
  Activity,
} from "lucide-react";
import axios from "../../utils/axios";
import ConfirmDialog from "./ConfirmDialog";
import AdminModal from "./AdminModal";

// Sources = official APIs and feeds that jobs, scholarships and events come
// from. Each one is a connection the admin turns on or off:
//   connected    → new listings arrive on every sync (every 6 hours);
//   disconnected → nothing new arrives and its listings leave the student
//                  pages (reconnecting brings them back).

const KINDS = [
  { value: "job", label: "Jobs", one: "Job", Icon: Briefcase },
  { value: "scholarship", label: "Scholarships", one: "Scholarship", Icon: GraduationCap },
  { value: "event", label: "Events", one: "Event", Icon: CalendarDays },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.value, k]));

const PROVIDER_LABEL = {
  greenhouse: "Greenhouse API",
  lever: "Lever API",
  workable: "Workable API",
  ashby: "Ashby API",
  smartrecruiters: "SmartRecruiters API",
  erasmus: "EU RSS feed",
  rss: "RSS feed",
  ical: "Calendar feed",
};

// Who runs each kind of API, in plain words (shown in the source details).
const PROVIDER_ABOUT = {
  greenhouse: "Greenhouse is the hiring system this company uses. Its Job Board API is public: it lists every job the company has open, as JSON.",
  lever: "Lever is the hiring system this company uses. Its Postings API is public and lists the company's open jobs as JSON.",
  workable: "Workable is the hiring system this company uses. Its Jobs Widget API is public and lists the company's open jobs as JSON.",
  ashby: "Ashby is the hiring system this company uses. Its Job Posting API is public and lists the company's open jobs as JSON.",
  smartrecruiters: "SmartRecruiters is the hiring system this company uses. Its Posting API is public; each job's full details come from the same API.",
  erasmus: "The European Commission's official RSS feed of the Erasmus Mundus catalogue: fully funded joint Master's programmes.",
  rss: "An RSS feed: a standard list of new items that a website publishes for apps to read.",
  ical: "A calendar feed (iCalendar, .ics): the format calendar apps and university event pages export. Only upcoming events are added.",
};

// Details of one source: whose API it is, its address, filters and the last check.
const SourceDetails = ({ src, onClose }) => {
  if (!src) return null;
  const kind = KIND[src.kind] || KIND.job;
  const r = src.lastResult;
  const api = src.endpoints?.api;
  const page = src.endpoints?.page;
  const row = "flex items-start justify-between gap-4 py-2 text-sm";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(api);
      toast.success("API address copied");
    } catch {
      toast.error("Couldn't copy");
    }
  };
  return (
    <AdminModal open onClose={onClose} title={src.name} size="md">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 shrink-0 rounded-control bg-icon-box text-nav-active-text flex items-center justify-center" aria-hidden="true">
            <kind.Icon className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-heading">
              {src.endpoints?.label || PROVIDER_LABEL[src.provider]} · {kind.label}
            </p>
            <p className="text-sm text-muted mt-0.5">{PROVIDER_ABOUT[src.provider]}</p>
          </div>
        </div>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted mb-1.5">API address</h3>
          {api ? (
            <div className="flex items-center gap-2 p-2.5 rounded-control border border-border bg-surface-muted">
              <code className="flex-1 min-w-0 text-xs break-all text-text">{api}</code>
              <button type="button" onClick={copy} className={`${btnPlain} !h-8 !px-2`} title="Copy">
                <Copy className="w-3.5 h-3.5" />
                <span className="sr-only">Copy the API address</span>
              </button>
              <a href={api} target="_blank" rel="noopener noreferrer" className={`${btnPlain} !h-8 !px-2`} title="Open the raw API response">
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="sr-only">Open the API</span>
              </a>
            </div>
          ) : (
            <p className="text-sm text-muted">—</p>
          )}
          <p className="text-xs text-muted mt-1.5">
            Open it to see exactly what UniAssist reads. No password or key is needed; it's a public API.
          </p>
          {page && page !== api && (
            <a href={page} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-link hover:text-link-hover rounded-sm focus-ring">
              <Globe className="w-4 h-4" /> Public careers page
            </a>
          )}
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted mb-1 inline-flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5" /> What gets added
          </h3>
          <div className="divide-y divide-border">
            {src.kind === "job" && (
              <div className={row}>
                <span className="text-muted">Location</span>
                <span className="text-right text-heading">{src.pakistanOnly ? "Only jobs in Pakistan (or remote for Pakistan)" : "All locations"}</span>
              </div>
            )}
            <div className={row}>
              <span className="text-muted">Keywords</span>
              <span className="text-right text-heading">{src.keywords?.length ? src.keywords.join(", ") : "None (everything)"}</span>
            </div>
            <div className={row}>
              <span className="text-muted">New ones</span>
              <span className="text-right text-heading">{src.autoPublish ? "Published straight away" : "Saved as drafts for your review"}</span>
            </div>
            <div className={row}>
              <span className="text-muted">Checked</span>
              <span className="text-right text-heading">{src.enabled ? "Every 6 hours" : "Not checked (disconnected)"}</span>
            </div>
          </div>
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted mb-1 inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5" /> Last check
          </h3>
          {!src.lastSyncAt ? (
            <p className="text-sm text-muted">Not checked yet.</p>
          ) : r?.ok ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                ["In the API", r.fetched],
                ["Kept", r.matched],
                ["New", r.created],
                ["Closed", r.archived],
              ].map(([label, n]) => (
                <div key={label} className="p-2.5 rounded-control border border-border bg-surface-muted">
                  <p className="text-lg font-extrabold text-heading">{n ?? 0}</p>
                  <p className="text-xs text-muted">{label}</p>
                </div>
              ))}
              <p className="col-span-full text-xs text-muted">
                {moment(src.lastSyncAt).format("D MMM YYYY, h:mm A")} ({moment(src.lastSyncAt).fromNow()}).
                "Kept" are the ones that passed the filters above.
              </p>
            </div>
          ) : (
            <p className="text-sm text-danger">
              Failed {moment(src.lastSyncAt).fromNow()}: {r?.error}
            </p>
          )}
        </section>

        <section className="grid grid-cols-3 gap-2">
          {[
            ["Live for students", src.counts?.published ?? 0],
            ["Waiting review", src.counts?.draft ?? 0],
            ["Hidden", src.counts?.hidden ?? 0],
          ].map(([label, n]) => (
            <div key={label} className="p-2.5 rounded-control border border-border">
              <p className="text-lg font-extrabold text-heading">{n}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </section>

        <p className="text-xs text-muted">Added {moment(src.createdAt).format("D MMM YYYY")}.</p>
      </div>
    </AdminModal>
  );
};

// A link the admin pastes -> which kind of source it is.
// Company job boards on hiring systems (the link a careers page's "Apply"
// buttons go to), RSS feeds, and calendar (.ics) feeds.
const BOARD_PATTERNS = [
  ["greenhouse", /(?:job-)?boards(?:-api)?\.greenhouse\.io\/(?:v1\/boards\/)?([A-Za-z0-9._-]+)/i],
  ["greenhouse", /greenhouse\.io\/embed\/job_board\?for=([A-Za-z0-9._-]+)/i],
  ["lever", /(?:jobs|api)\.lever\.co\/(?:v0\/postings\/)?([A-Za-z0-9._-]+)/i],
  ["workable", /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?([A-Za-z0-9._-]+)/i],
  ["ashby", /(?:jobs|api)\.ashbyhq\.com\/(?:posting-api\/job-board\/)?([A-Za-z0-9._-]+)/i],
  ["smartrecruiters", /(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9._-]+)/i],
  ["smartrecruiters", /api\.smartrecruiters\.com\/v1\/companies\/([A-Za-z0-9._-]+)/i],
];
const SYSTEM_NAME = { greenhouse: "Greenhouse", lever: "Lever", workable: "Workable", ashby: "Ashby", smartrecruiters: "SmartRecruiters" };
const titleCase = (t) => t.replace(/[-_.]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();

// -> { provider, slug?, url?, label, suggestedName } | { error } | null
const detectLink = (raw, kind) => {
  let link = String(raw || "").trim();
  if (!link) return null;
  if (/^webcal:\/\//i.test(link)) link = link.replace(/^webcal:/i, "https:");
  if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
  let url;
  try {
    url = new URL(link);
  } catch {
    return { error: "That doesn't look like a web link." };
  }
  const isCalendar = /\.ics($|\?)/i.test(url.pathname + url.search) || /calendar\.google\.com\/calendar\/ical/i.test(link);
  const board = BOARD_PATTERNS.map(([provider, re]) => [provider, link.match(re)]).find(([, m]) => m);
  if (kind === "event") {
    return {
      provider: "ical",
      url: link,
      label: isCalendar ? "Calendar feed (.ics)" : "Calendar feed: make sure this link ends in .ics",
      suggestedName: `${titleCase(url.hostname.replace(/^www\./, "").split(".")[0])} events`,
    };
  }
  if (isCalendar) return { error: "That's a calendar (.ics) link. Choose Events above to connect it." };
  if (board) {
    if (kind !== "job") return { error: "That's a company job board. Choose Jobs above to connect it." };
    const [provider, m] = board;
    return { provider, slug: m[1], label: `${SYSTEM_NAME[provider]} job board · ${m[1]}`, suggestedName: titleCase(m[1]) };
  }
  return {
    provider: "rss",
    url: link,
    label: "RSS feed (use \u201cCheck first\u201d to make sure it lists items)",
    suggestedName: titleCase(url.hostname.replace(/^www\./, "").split(".")[0]),
  };
};

const call = async (token, method, url, body) => {
  try {
    const { data } = await axios({ method, url, data: body, headers: { Authorization: token } });
    return data;
  } catch (error) {
    return { success: false, message: error.response?.data?.message || "Request failed" };
  }
};

const btn =
  "h-9 px-3 text-sm rounded-control border inline-flex items-center gap-1.5 transition-colors focus-ring disabled:opacity-50";
const btnPlain = `${btn} bg-surface border-border-strong text-label hover:bg-nav-hover`;
const btnPrimary = `${btn} font-bold text-on-primary bg-primary border-primary hover:bg-primary-hover`;
const field =
  "h-10 px-3 text-sm rounded-control border bg-input-bg border-input-border text-text placeholder:text-placeholder focus:outline-none focus:border-primary focus:shadow-[var(--focus-ring)]";

// The connect / disconnect switch.
const ConnectSwitch = ({ on, busy, onChange, name }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={`${name}: ${on ? "connected" : "disconnected"}`}
    disabled={busy}
    onClick={() => onChange(!on)}
    className={`shrink-0 inline-flex items-center gap-2 h-9 pl-1 pr-3 rounded-full border text-sm font-semibold transition-colors focus-ring disabled:opacity-60 ${
      on ? "bg-success-bg border-success-border text-success" : "bg-surface-muted border-border-strong text-muted"
    }`}
  >
    <span className={`relative w-9 h-6 rounded-full transition-colors ${on ? "bg-success" : "bg-border-strong"}`} aria-hidden="true">
      <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${on ? "translate-x-3" : ""}`} />
    </span>
    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : on ? "Connected" : "Disconnected"}
  </button>
);

const SourceRow = ({ src, busy, onToggle, onSync, onAutoPublish, onRemove, onOpen }) => {
  const kind = KIND[src.kind] || KIND.job;
  const r = src.lastResult;
  const live = src.counts?.published ?? 0;
  const drafts = src.counts?.draft ?? 0;
  const hidden = src.counts?.hidden ?? 0;
  return (
    <li
      onClick={(e) => {
        if (e.target.closest("button, a, input, label")) return;
        onOpen();
      }}
      className="p-4 flex flex-wrap items-center gap-x-4 gap-y-3 cursor-pointer hover:bg-row-hover transition-colors"
    >
      <span
        className={`w-10 h-10 shrink-0 rounded-control flex items-center justify-center ${
          src.enabled ? "bg-icon-box text-nav-active-text" : "bg-surface-muted text-muted"
        }`}
        aria-hidden="true"
      >
        <kind.Icon className="w-5 h-5" />
      </span>
      <div className="min-w-[220px] flex-1">
        <button
          type="button"
          onClick={onOpen}
          className={`text-left text-sm font-semibold hover:underline underline-offset-2 rounded-sm focus-ring ${src.enabled ? "text-heading" : "text-muted"}`}
          title="See the API and details"
        >
          {src.name}
          <span className="ml-2 font-normal text-xs text-muted">
            {kind.one} · {PROVIDER_LABEL[src.provider] || src.provider}
          </span>
        </button>
        {src.enabled ? (
          <p className={`text-xs mt-0.5 flex flex-wrap items-center gap-1 ${r && !r.ok ? "text-danger" : "text-muted"}`}>
            {r && (r.ok ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : <AlertTriangle className="w-3.5 h-3.5" />)}
            <span>
              {live} live for students{drafts ? ` · ${drafts} waiting for your review` : ""}
              {" · "}
              {!src.lastSyncAt
                ? "not synced yet"
                : r?.ok
                  ? `checked ${moment(src.lastSyncAt).fromNow()}`
                  : `last check failed ${moment(src.lastSyncAt).fromNow()}: ${r?.error}`}
            </span>
          </p>
        ) : (
          <p className="text-xs mt-0.5 text-muted">
            Nothing new comes from it{hidden ? ` · ${hidden} listing${hidden === 1 ? "" : "s"} hidden from students` : ""}.
          </p>
        )}
        {src.enabled && (
          <label className="mt-1.5 flex w-fit items-center gap-1.5 text-xs text-label cursor-pointer">
            <input type="checkbox" checked={!!src.autoPublish} onChange={(e) => onAutoPublish(e.target.checked)} className="accent-primary" />
            Publish new {kind.label.toLowerCase()} straight away (otherwise they wait as drafts)
          </label>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <ConnectSwitch on={src.enabled} busy={busy === src._id} onChange={onToggle} name={src.name} />
        {src.enabled && (
          <button type="button" onClick={onSync} disabled={!!busy} className={`${btnPlain} !px-2.5`} title="Check for new listings now">
            {busy === `sync:${src._id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span className="sr-only">Check {src.name} now</span>
          </button>
        )}
        <button type="button" onClick={onRemove} disabled={!!busy} className={`${btnPlain} !px-2.5`} title="Remove this source">
          <Trash2 className="w-4 h-4 text-danger" />
          <span className="sr-only">Remove {src.name}</span>
        </button>
      </div>
    </li>
  );
};

const ListingSourcesPanel = ({ onChanged }) => {
  const token = useSelector((s) => s.auth.token);
  const [sources, setSources] = useState(null);
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null); // { src, action: "disconnect" | "remove" }
  const [detailsId, setDetailsId] = useState(null);
  const [form, setForm] = useState({ kind: "job", link: "", name: "" });
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    const res = await call(token, "get", "/api/admin/listing-sources");
    if (res.success) setSources(res.sources);
    else toast.error(res.message);
  }, [token]);
  useEffect(() => {
    load();
  }, [load]);

  const replace = (src) => setSources((list) => list.map((s) => (s._id === src._id ? src : s)));
  const shown = useMemo(() => (sources || []).filter((s) => filter === "all" || s.kind === filter), [sources, filter]);
  const countOf = (k) => (sources || []).filter((s) => k === "all" || s.kind === k).length;
  const connected = (sources || []).filter((s) => s.enabled).length;

  const setConnected = async (src, on) => {
    setBusy(src._id);
    const res = await call(token, "patch", `/api/admin/listing-sources/${src._id}`, { enabled: on });
    setBusy(null);
    setConfirm(null);
    if (!res.success) return toast.error(res.message);
    replace(res.source);
    toast.success(
      on
        ? `${src.name} connected${res.restored ? `: ${res.restored} listing${res.restored === 1 ? "" : "s"} back for students` : ""}. Checking for new ones…`
        : `${src.name} disconnected${res.hidden ? `: ${res.hidden} listing${res.hidden === 1 ? "" : "s"} hidden from students` : ""}.`
    );
    onChanged?.();
    if (on) setTimeout(load, 4000);
  };

  const syncOne = async (src) => {
    setBusy(`sync:${src._id}`);
    const res = await call(token, "post", `/api/admin/listing-sources/${src._id}/sync`);
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    replace(res.source);
    const r = res.result;
    if (r.ok) toast.success(`${src.name}: ${r.created} new, ${r.archived} closed`);
    else toast.error(`${src.name}: ${r.error}`);
    onChanged?.();
  };

  const syncAll = async () => {
    setBusy("all");
    const res = await call(token, "post", "/api/admin/listing-sources/sync");
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    const failed = res.results.filter((r) => !r.ok).length;
    toast.success(`Checked every connected source: ${res.created} new${failed ? `, ${failed} failed` : ""}.`);
    load();
    onChanged?.();
  };

  const patch = async (src, changes) => {
    const res = await call(token, "patch", `/api/admin/listing-sources/${src._id}`, changes);
    if (res.success) replace(res.source);
    else toast.error(res.message);
  };

  const remove = async (src) => {
    setBusy(src._id);
    const res = await call(token, "delete", `/api/admin/listing-sources/${src._id}`);
    setBusy(null);
    setConfirm(null);
    if (!res.success) return toast.error(res.message);
    setSources((list) => list.filter((s) => s._id !== src._id));
    toast.success(`${src.name} removed${res.hidden ? `; ${res.hidden} listing${res.hidden === 1 ? "" : "s"} hidden from students` : ""}.`);
    onChanged?.();
  };

  const addDefaults = async () => {
    setBusy("defaults");
    const res = await call(token, "post", "/api/admin/listing-sources/defaults");
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    toast.success(res.added ? `Added ${res.added} recommended sources.` : "All recommended sources are already added.");
    load();
  };

  const importCatalog = async () => {
    setBusy("catalog");
    const res = await call(token, "post", "/api/admin/listings/import-ms-catalog");
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    toast.success(res.created ? `Imported ${res.created} Master's scholarships as drafts.` : "They're all imported already.");
    onChanged?.();
  };

  const detected = detectLink(form.link, form.kind);
  const name = form.name || (detected && !detected.error ? detected.suggestedName : "");
  const body = () => ({
    provider: detected.provider,
    kind: form.kind,
    name: name.trim(),
    ...(detected.slug && { slug: detected.slug }),
    ...(detected.url && { url: detected.url }),
  });
  const ready = detected && !detected.error && name.trim();
  const hasErasmus = (sources || []).some((x) => x.provider === "erasmus");

  const check = async () => {
    setPreview(null);
    setBusy("preview");
    const res = await call(token, "post", "/api/admin/listing-sources/preview", body());
    setBusy(null);
    if (res.success) setPreview(res);
    else toast.error(res.message);
  };

  const connectWith = async (payload) => {
    setBusy("add");
    const res = await call(token, "post", "/api/admin/listing-sources", payload);
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    setSources((list) => [...(list || []).filter((x) => x._id !== res.source._id), res.source]);
    setForm((f) => ({ ...f, link: "", name: "" }));
    setPreview(null);
    toast.success(`${res.source.name} connected: ${res.result.created} new listing${res.result.created === 1 ? "" : "s"}.`);
    onChanged?.();
  };
  const connect = (e) => {
    e.preventDefault();
    if (ready) connectWith(body());
  };

  const setKind = (kind) => {
    setForm((f) => ({ ...f, kind }));
    setPreview(null);
  };

  return (
    <div className="space-y-4">
      {/* What this page does */}
      <section className="rounded-card border border-border bg-surface p-4 shadow-card flex flex-wrap items-start gap-3">
        <Info className="w-5 h-5 mt-0.5 shrink-0 text-info" aria-hidden="true" />
        <div className="flex-1 min-w-[240px] text-sm text-text space-y-1">
          <p>
            <b>Each source is an official API or feed</b> that jobs, scholarships or events come from. While a source is{" "}
            <b className="text-success">connected</b>, UniAssist checks it every 6 hours and adds what's new.
          </p>
          <p className="text-muted">
            <b>Disconnect</b> a source and nothing new comes from it, and its listings are hidden from students. Connect
            it again to bring them back.
          </p>
        </div>
        <Link to="/admin/health" className="text-xs font-semibold inline-flex items-center gap-1.5 text-link hover:underline rounded-sm focus-ring">
          <HeartPulse className="w-3.5 h-3.5" /> Status on System Health
        </Link>
      </section>

      {/* Your sources */}
      <section className="rounded-card border border-border bg-surface shadow-card">
        <div className="p-4 flex flex-wrap items-center gap-3 border-b border-border">
          <div className="flex-1 min-w-[200px]">
            <h2 className="text-sm font-bold text-heading">Your sources</h2>
            <p className="text-xs text-muted">{sources ? `${connected} of ${sources.length} connected` : "Loading…"}</p>
          </div>
          <div role="tablist" aria-label="Type" className="flex flex-wrap gap-1">
            {[{ value: "all", label: "All" }, ...KINDS].map((k) => (
              <button
                key={k.value}
                role="tab"
                aria-selected={filter === k.value}
                onClick={() => setFilter(k.value)}
                className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors focus-ring ${
                  filter === k.value ? "bg-primary border-primary text-on-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
                }`}
              >
                {k.label} <span className="opacity-75">{countOf(k.value)}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={syncAll} disabled={!!busy || !connected} className={btnPlain}>
            {busy === "all" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Check all now
          </button>
        </div>

        {!sources ? (
          <p className="p-4 text-sm text-muted inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading sources…
          </p>
        ) : shown.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted">
            {filter === "event"
              ? "No event sources yet. Connect a calendar feed below."
              : "No sources here yet. Connect one below, or add the recommended ones."}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((src) => (
              <SourceRow
                key={src._id}
                src={src}
                busy={busy}
                onToggle={(on) => (on ? setConnected(src, true) : setConfirm({ src, action: "disconnect" }))}
                onSync={() => syncOne(src)}
                onAutoPublish={(v) => patch(src, { autoPublish: v })}
                onRemove={() => setConfirm({ src, action: "remove" })}
                onOpen={() => setDetailsId(src._id)}
              />
            ))}
          </ul>
        )}

        <div className="p-4 flex flex-wrap gap-2 border-t border-border">
          <button type="button" onClick={addDefaults} disabled={!!busy} className={btnPlain}>
            {busy === "defaults" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add recommended sources
          </button>
          <button type="button" onClick={importCatalog} disabled={!!busy} className={btnPlain}>
            {busy === "catalog" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plane className="w-4 h-4" />} Import MS-abroad scholarship list
          </button>
        </div>
      </section>

      {/* Connect a new source: pick what it brings, paste one link */}
      <form onSubmit={connect} className="rounded-card border border-border bg-surface shadow-card p-4 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-heading inline-flex items-center gap-2">
            <PlugZap className="w-4 h-4 text-nav-active-text" /> Connect a new source
          </h2>
          <p className="text-xs text-muted mt-0.5">Two steps: choose what it brings in, then paste one link. UniAssist works out the rest.</p>
        </div>

        <div>
          <p className="text-xs font-semibold text-label mb-1.5">1. What will it bring in?</p>
          <div role="radiogroup" aria-label="What it brings in" className="grid grid-cols-3 gap-2 max-w-md">
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="radio"
                aria-checked={form.kind === k.value}
                onClick={() => setKind(k.value)}
                className={`h-16 rounded-card border flex flex-col items-center justify-center gap-1 text-sm font-semibold transition-colors focus-ring ${
                  form.kind === k.value ? "bg-nav-active-bg border-primary text-nav-active-text" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
                }`}
              >
                <k.Icon className="w-5 h-5" aria-hidden="true" />
                {k.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <label className="block">
            <span className="block text-xs font-semibold text-label mb-1">2. Paste the link</span>
            <input
              value={form.link}
              onChange={(e) => {
                setForm((f) => ({ ...f, link: e.target.value }));
                setPreview(null);
              }}
              placeholder={
                form.kind === "job"
                  ? "e.g. boards.greenhouse.io/careem"
                  : form.kind === "scholarship"
                    ? "e.g. https://example.org/scholarships/feed"
                    : "e.g. https://calendar.google.com/…/basic.ics"
              }
              className={`${field} w-full`}
            />
            {detected && (
              <span className={`mt-1.5 flex items-center gap-1.5 text-xs ${detected.error ? "text-warning" : "text-success"}`}>
                {detected.error ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {detected.error || `Recognised: ${detected.label}`}
              </span>
            )}
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-label mb-1">Name</span>
            <input
              value={name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Shown in your list"
              className={`${field} w-full`}
            />
          </label>
        </div>

        <details className="rounded-control border border-border bg-surface-muted px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-label">Where do I find this link?</summary>
          {form.kind === "job" && (
            <ul className="mt-2 space-y-1.5 text-muted list-disc pl-5">
              <li>
                Open the company's careers page and click any job. If the address goes to <b className="text-text">boards.greenhouse.io</b>,{" "}
                <b className="text-text">jobs.lever.co</b>, <b className="text-text">apply.workable.com</b>, <b className="text-text">jobs.ashbyhq.com</b> or{" "}
                <b className="text-text">jobs.smartrecruiters.com</b>, copy it and paste it here.
              </li>
              <li>
                Examples: <code className="text-text">boards.greenhouse.io/careem</code> · <code className="text-text">jobs.lever.co/educative</code> ·{" "}
                <code className="text-text">apply.workable.com/jazzcash</code>
              </li>
              <li>A website's own RSS feed of jobs works too.</li>
              <li>Rozee.pk, Indeed and LinkedIn don't offer a public API, so they can't be connected.</li>
            </ul>
          )}
          {form.kind === "scholarship" && (
            <ul className="mt-2 space-y-1.5 text-muted list-disc pl-5">
              <li>Paste the RSS feed of a scholarships page (often a link with "feed" or "rss" in it, or an orange RSS icon).</li>
              <li>For EU Master's scholarships, use the Erasmus Mundus button below.</li>
            </ul>
          )}
          {form.kind === "event" && (
            <ul className="mt-2 space-y-1.5 text-muted list-disc pl-5">
              <li>Paste a calendar link ending in <b className="text-text">.ics</b> (an iCal / "subscribe" link).</li>
              <li>
                Google Calendar: calendar settings → "Integrate calendar" → <b className="text-text">Public address in iCal format</b>.
              </li>
              <li>Only upcoming events are added; past ones are skipped.</li>
            </ul>
          )}
        </details>

        {preview && (
          <p className={`text-sm ${preview.matched ? "text-text" : "text-warning"}`}>
            Found {preview.fetched}, {preview.matched} would be added
            {preview.sample.length > 0 && `: ${preview.sample.map((x) => x.title).join("; ")}`}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={check} disabled={!!busy || !ready} className={btnPlain}>
            {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Check first
          </button>
          <button type="submit" disabled={!!busy || !ready} className={btnPrimary}>
            {busy === "add" ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />} Connect
          </button>
          {form.kind === "scholarship" && !hasErasmus && (
            <button
              type="button"
              onClick={() => connectWith({ provider: "erasmus", name: "Erasmus Mundus catalogue" })}
              disabled={!!busy}
              className={btnPlain}
            >
              <GraduationCap className="w-4 h-4" /> Add the Erasmus Mundus catalogue (EU)
            </button>
          )}
        </div>
      </form>

      <SourceDetails src={(sources || []).find((x) => x._id === detailsId)} onClose={() => setDetailsId(null)} />

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.action === "remove" ? `Remove ${confirm?.src.name}?` : `Disconnect ${confirm?.src.name}?`}
        message={
          confirm?.action === "remove"
            ? `It stops sending listings, and its ${confirm?.src.counts?.published ?? 0} live listing(s) are hidden from students. Connecting the same source again brings them back.`
            : `Nothing new will come from it, and its ${confirm?.src.counts?.published ?? 0} live listing(s) will be hidden from students. You can connect it again any time.`
        }
        confirmLabel={confirm?.action === "remove" ? "Remove" : "Disconnect"}
        destructive
        loading={!!busy}
        onConfirm={() => (confirm.action === "remove" ? remove(confirm.src) : setConnected(confirm.src, false))}
        onClose={() => !busy && setConfirm(null)}
      />
    </div>
  );
};

export default ListingSourcesPanel;
