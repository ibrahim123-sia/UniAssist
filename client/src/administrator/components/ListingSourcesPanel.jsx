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
} from "lucide-react";
import axios from "../../utils/axios";
import ConfirmDialog from "./ConfirmDialog";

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

// What can be connected, per kind. `field`: what the admin types.
const CONNECTORS = {
  job: [
    { provider: "greenhouse", label: "Greenhouse job board", field: "slug", hint: "Board name, e.g. careem from boards.greenhouse.io/careem" },
    { provider: "lever", label: "Lever job board", field: "slug", hint: "Board name, e.g. educative from jobs.lever.co/educative" },
    { provider: "workable", label: "Workable job board", field: "slug", hint: "Board name, e.g. jazzcash from apply.workable.com/jazzcash" },
    { provider: "ashby", label: "Ashby job board", field: "slug", hint: "Board name from jobs.ashbyhq.com/<name>" },
    { provider: "smartrecruiters", label: "SmartRecruiters job board", field: "slug", hint: "Company name from jobs.smartrecruiters.com/<name>" },
    { provider: "rss", label: "RSS feed of jobs", field: "url", hint: "Feed address, e.g. https://example.org/jobs/feed" },
  ],
  scholarship: [
    { provider: "erasmus", label: "Erasmus Mundus catalogue (EU)", field: null, hint: "The EU's official feed of fully funded Master's programmes" },
    { provider: "rss", label: "RSS feed of scholarships", field: "url", hint: "Feed address, e.g. https://example.org/scholarships/rss" },
  ],
  event: [{ provider: "ical", label: "Calendar feed (.ics)", field: "url", hint: "Calendar address ending in .ics, e.g. from Google Calendar's public link" }],
};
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

const SourceRow = ({ src, busy, onToggle, onSync, onAutoPublish, onRemove }) => {
  const kind = KIND[src.kind] || KIND.job;
  const r = src.lastResult;
  const live = src.counts?.published ?? 0;
  const drafts = src.counts?.draft ?? 0;
  const hidden = src.counts?.hidden ?? 0;
  return (
    <li className="p-4 flex flex-wrap items-center gap-x-4 gap-y-3">
      <span
        className={`w-10 h-10 shrink-0 rounded-control flex items-center justify-center ${
          src.enabled ? "bg-icon-box text-nav-active-text" : "bg-surface-muted text-muted"
        }`}
        aria-hidden="true"
      >
        <kind.Icon className="w-5 h-5" />
      </span>
      <div className="min-w-[220px] flex-1">
        <p className={`text-sm font-semibold ${src.enabled ? "text-heading" : "text-muted"}`}>
          {src.name}
          <span className="ml-2 font-normal text-xs text-muted">
            {kind.one} · {PROVIDER_LABEL[src.provider] || src.provider}
          </span>
        </p>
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
  const [form, setForm] = useState({ kind: "job", provider: "greenhouse", slug: "", url: "", name: "" });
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

  const connectors = CONNECTORS[form.kind];
  const connector = connectors.find((c) => c.provider === form.provider) || connectors[0];
  const body = () => ({
    provider: connector.provider,
    kind: form.kind,
    name: connector.provider === "erasmus" ? "Erasmus Mundus catalogue" : form.name,
    ...(connector.field === "slug" && { slug: form.slug }),
    ...(connector.field === "url" && { url: form.url }),
  });
  const ready = (connector.field === null || (connector.field === "slug" ? form.slug : form.url)) && (connector.provider === "erasmus" || form.name.trim());

  const check = async () => {
    setPreview(null);
    setBusy("preview");
    const res = await call(token, "post", "/api/admin/listing-sources/preview", body());
    setBusy(null);
    if (res.success) setPreview(res);
    else toast.error(res.message);
  };

  const connect = async (e) => {
    e.preventDefault();
    setBusy("add");
    const res = await call(token, "post", "/api/admin/listing-sources", body());
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    setSources((list) => [...(list || []).filter((s) => s._id !== res.source._id), res.source]);
    setForm((f) => ({ ...f, slug: "", url: "", name: "" }));
    setPreview(null);
    toast.success(`${res.source.name} connected: ${res.result.created} new listing${res.result.created === 1 ? "" : "s"}.`);
    onChanged?.();
  };

  const setKind = (kind) => {
    setForm((f) => ({ ...f, kind, provider: CONNECTORS[kind][0].provider }));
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

      {/* Connect a new source */}
      <form onSubmit={connect} className="rounded-card border border-border bg-surface shadow-card p-4 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-heading inline-flex items-center gap-2">
            <PlugZap className="w-4 h-4 text-nav-active-text" /> Connect a source
          </h2>
          <p className="text-xs text-muted mt-0.5">Pick what it brings in, then where it comes from.</p>
        </div>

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

        <div className="grid gap-3 md:grid-cols-2">
          <label className="block">
            <span className="block text-xs font-semibold text-label mb-1">Source</span>
            <select
              value={connector.provider}
              onChange={(e) => {
                setForm((f) => ({ ...f, provider: e.target.value }));
                setPreview(null);
              }}
              className={`${field} w-full`}
            >
              {connectors.map((c) => (
                <option key={c.provider} value={c.provider}>
                  {c.label}
                </option>
              ))}
            </select>
            <span className="block text-xs text-muted mt-1">{connector.hint}</span>
          </label>
          {connector.provider !== "erasmus" && (
            <label className="block">
              <span className="block text-xs font-semibold text-label mb-1">Name shown to you</span>
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={form.kind === "event" ? "e.g. MAJU events calendar" : "e.g. Careem"}
                className={`${field} w-full`}
              />
            </label>
          )}
          {connector.field && (
            <label className="block md:col-span-2">
              <span className="block text-xs font-semibold text-label mb-1">{connector.field === "url" ? "Feed address" : "Board name"}</span>
              <input
                value={connector.field === "url" ? form.url : form.slug}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setForm((f) => (connector.field === "url" ? { ...f, url: v } : { ...f, slug: v }));
                  setPreview(null);
                }}
                placeholder={connector.field === "url" ? "https://…" : "board-name"}
                className={`${field} w-full`}
              />
            </label>
          )}
        </div>

        {preview && (
          <p className={`text-sm ${preview.matched ? "text-text" : "text-warning"}`}>
            Found {preview.fetched}, {preview.matched} would be added
            {preview.sample.length > 0 && `: ${preview.sample.map((s) => s.title).join("; ")}`}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={check} disabled={!!busy || !ready} className={btnPlain}>
            {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Check first
          </button>
          <button type="submit" disabled={!!busy || !ready} className={btnPrimary}>
            {busy === "add" ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />} Connect
          </button>
        </div>

        {form.kind === "job" && (
          <p className="text-xs text-muted border-t border-border pt-3">
            Indeed and LinkedIn don't offer a public job API, so they can't be connected. For wider job search, the Careerjet
            and Jooble APIs can be switched on with a free key in the server settings (see System Health).
          </p>
        )}
      </form>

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
