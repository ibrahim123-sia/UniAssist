import React, { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import toast from "react-hot-toast";
import moment from "moment";
import { Rss, Loader2, RefreshCw, Trash2, Plus, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, Plane, Search } from "lucide-react";
import axios from "../../utils/axios";
import ConfirmDialog from "./ConfirmDialog";
import { C } from "../../theme/palette";

// Official feeds jobs and scholarships are imported from — no scraping:
// companies' public job-board APIs (Greenhouse, Lever, Workable, Ashby,
// SmartRecruiters; only jobs in Pakistan) and the Erasmus Mundus catalogue.
// Also the one-click import of yearly MS-abroad scholarships.

const PROVIDERS = [
  { value: "greenhouse", label: "Greenhouse", hint: "boards.greenhouse.io/<name>" },
  { value: "lever", label: "Lever", hint: "jobs.lever.co/<name>" },
  { value: "workable", label: "Workable", hint: "apply.workable.com/<name>" },
  { value: "ashby", label: "Ashby", hint: "jobs.ashbyhq.com/<name>" },
  { value: "smartrecruiters", label: "SmartRecruiters", hint: "jobs.smartrecruiters.com/<name>" },
];
const PROVIDER_LABEL = Object.fromEntries([...PROVIDERS.map((p) => [p.value, p.label]), ["erasmus", "Erasmus Mundus RSS"]]);

const call = async (token, method, url, body) => {
  try {
    const { data } = await axios({ method, url, data: body, headers: { Authorization: token } });
    return data;
  } catch (error) {
    return { success: false, message: error.response?.data?.message || "Request failed" };
  }
};

const btn = "px-3 py-1.5 text-xs rounded-control border inline-flex items-center gap-1.5 transition-colors focus-ring disabled:opacity-50";
const btnPlain = `${btn} bg-surface border-border-strong text-label hover:bg-nav-hover`;
const btnPrimary = `${btn} font-bold text-on-primary bg-primary border-primary hover:bg-primary-hover`;
const inputClass = "px-3 py-1.5 text-sm rounded-control border focus:outline-none focus:border-primary focus-ring bg-input-bg border-input-border text-text";

const Toggle = ({ on, onChange, label, disabled }) => (
  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: C.muted }}>
    <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} disabled={disabled} className="accent-primary" />
    {label}
  </label>
);

// `collapsible={false}` (the Sources tab): always open, no toggle header.
const ListingSourcesPanel = ({ kind, onChanged, collapsible = true }) => {
  const token = useSelector((s) => s.auth.token);
  const [expanded, setExpanded] = useState(false);
  const open = !collapsible || expanded;
  const [sources, setSources] = useState(null);
  const [busy, setBusy] = useState(null); // id | "all" | "add" | "defaults" | "catalog" | "preview"
  const [confirm, setConfirm] = useState(null);
  const [form, setForm] = useState({ provider: "greenhouse", slug: "", name: "" });
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    const res = await call(token, "get", "/api/admin/listing-sources");
    if (res.success) setSources(res.sources);
    else toast.error(res.message);
  }, [token]);

  useEffect(() => {
    if (open && !sources) load();
  }, [open, sources, load]);

  const mine = (sources || []).filter((s) => s.kind === kind);
  const totals = mine.reduce((a, s) => ({ draft: a.draft + s.counts.draft, published: a.published + s.counts.published }), { draft: 0, published: 0 });

  const replace = (src) => setSources((list) => list.map((s) => (s._id === src._id ? src : s)));

  const syncOne = async (src) => {
    setBusy(src._id);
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
    toast.success(`Synced: ${res.created} new listing${res.created === 1 ? "" : "s"}${failed ? `, ${failed} feed(s) failed` : ""}. New ones are drafts.`);
    load();
    onChanged?.();
  };

  const patch = async (src, changes) => {
    const res = await call(token, "patch", `/api/admin/listing-sources/${src._id}`, changes);
    if (res.success) replace(res.source);
    else toast.error(res.message);
  };

  const remove = async (src) => {
    const res = await call(token, "delete", `/api/admin/listing-sources/${src._id}`);
    setConfirm(null);
    if (!res.success) return toast.error(res.message);
    setSources((list) => list.filter((s) => s._id !== src._id));
    toast.success(`${src.name} removed. Its listings stay; they just stop syncing.`);
  };

  const addDefaults = async () => {
    setBusy("defaults");
    const res = await call(token, "post", "/api/admin/listing-sources/defaults");
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    toast.success(
      res.added
        ? `Added ${res.added} recommended sources. Press "Sync all" to import.`
        : res.removed
          ? "The other recommended sources are ones you removed. Add them again by name to bring them back."
          : "All recommended sources are already added."
    );
    load();
  };

  const importCatalog = async () => {
    setBusy("catalog");
    const res = await call(token, "post", "/api/admin/listings/import-ms-catalog");
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    toast.success(res.created ? `Imported ${res.created} Master's scholarships as drafts. Check their dates, then publish.` : "They're all imported already.");
    onChanged?.();
  };

  const check = async () => {
    setPreview(null);
    setBusy("preview");
    const res = await call(token, "post", "/api/admin/listing-sources/preview", form);
    setBusy(null);
    if (res.success) setPreview(res);
    else toast.error(res.message);
  };

  const addErasmus = async () => {
    setBusy("erasmus");
    const res = await call(token, "post", "/api/admin/listing-sources", { provider: "erasmus", slug: "", name: "Erasmus Mundus catalogue" });
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    setSources((list) => [...(list || []), res.source]);
    toast.success(`Erasmus Mundus feed added: ${res.result.created} new scholarships (drafts).`);
    onChanged?.();
  };

  const add = async (e) => {
    e.preventDefault();
    setBusy("add");
    const res = await call(token, "post", "/api/admin/listing-sources", form);
    setBusy(null);
    if (!res.success) return toast.error(res.message);
    setSources((list) => [...(list || []), res.source]);
    setForm({ provider: form.provider, slug: "", name: "" });
    setPreview(null);
    toast.success(`${res.source.name} added: ${res.result.created} new listing${res.result.created === 1 ? "" : "s"} (drafts).`);
    onChanged?.();
  };

  return (
    <section className="rounded-card border shadow-card" style={{ backgroundColor: C.surface, borderColor: C.border }}>
      <button
        type="button"
        onClick={() => collapsible && setExpanded((o) => !o)}
        className={`w-full flex items-center justify-between gap-3 p-4 text-left rounded-card ${collapsible ? "focus-ring" : "cursor-default"}`}
        aria-expanded={collapsible ? open : undefined}
        tabIndex={collapsible ? 0 : -1}
      >
        <span className="flex items-start gap-3">
          <Rss className="w-4 h-4 mt-0.5" style={{ color: C.primary }} />
          <span>
            <span className="block text-sm font-semibold" style={{ color: C.heading }}>
              {kind === "job" ? "Official job feeds (no scraping)" : "Scholarship feeds and MS-abroad list"}
            </span>
            <span className="block text-xs mt-0.5" style={{ color: C.muted }}>
              {kind === "job"
                ? "Jobs in Pakistan, imported from companies' own public job-board APIs. Synced every 6 hours; closed jobs are archived."
                : "Erasmus Mundus Master's programmes from the EU's own feed, plus well-known yearly MS scholarships abroad."}
              {sources && ` ${mine.length} source${mine.length === 1 ? "" : "s"} · ${totals.published} published · ${totals.draft} waiting for review.`}
            </span>
          </span>
        </span>
        {collapsible &&
          (open ? <ChevronDown className="w-4 h-4" style={{ color: C.muted }} /> : <ChevronRight className="w-4 h-4" style={{ color: C.muted }} />)}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={syncAll} disabled={!!busy || !sources?.length} className={btnPrimary}>
              {busy === "all" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Sync all now
            </button>
            <button type="button" onClick={addDefaults} disabled={!!busy} className={btnPlain}>
              {busy === "defaults" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Add recommended sources
            </button>
            {kind === "scholarship" && sources && !mine.some((s) => s.provider === "erasmus") && (
              <button type="button" onClick={addErasmus} disabled={!!busy} className={btnPlain}>
                {busy === "erasmus" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rss className="w-3.5 h-3.5" />} Add Erasmus Mundus feed
              </button>
            )}
            {kind === "scholarship" && (
              <button type="button" onClick={importCatalog} disabled={!!busy} className={btnPlain}>
                {busy === "catalog" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plane className="w-3.5 h-3.5" />} Import MS-abroad scholarships
              </button>
            )}
          </div>

          {!sources ? (
            <p className="text-xs inline-flex items-center gap-1.5" style={{ color: C.muted }}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading sources...
            </p>
          ) : mine.length === 0 ? (
            <p className="text-xs" style={{ color: C.muted }}>No sources yet. Add the recommended ones, or a company below.</p>
          ) : (
            <ul className="divide-y rounded-control border" style={{ borderColor: C.border }}>
              {mine.map((src) => {
                const r = src.lastResult;
                return (
                  <li key={src._id} className="p-3 flex flex-wrap items-center gap-x-4 gap-y-2" style={{ borderColor: C.border }}>
                    <div className="min-w-[200px] flex-1">
                      <p className="text-sm font-semibold" style={{ color: src.enabled ? C.text : C.muted }}>
                        {src.name} <span className="font-normal text-xs" style={{ color: C.muted }}>· {PROVIDER_LABEL[src.provider]}{src.slug ? ` / ${src.slug}` : ""}</span>
                      </p>
                      <p className="text-xs mt-0.5 inline-flex items-center gap-1" style={{ color: r && !r.ok ? C.danger : C.muted }}>
                        {r ? (r.ok ? <CheckCircle2 className="w-3 h-3" style={{ color: C.success }} /> : <AlertTriangle className="w-3 h-3" />) : null}
                        {!src.lastSyncAt
                          ? "Not synced yet"
                          : r?.ok
                            ? `Synced ${moment(src.lastSyncAt).fromNow()}: ${r.matched} of ${r.fetched} kept${src.kind === "job" && src.pakistanOnly ? " (in Pakistan)" : ""}`
                            : `Last sync failed ${moment(src.lastSyncAt).fromNow()}: ${r?.error}`}
                        {` · ${src.counts.published} published, ${src.counts.draft} drafts`}
                      </p>
                    </div>
                    <Toggle on={src.enabled} onChange={(v) => patch(src, { enabled: v })} label="Active" />
                    <Toggle on={src.autoPublish} onChange={(v) => patch(src, { autoPublish: v })} label="Publish automatically" />
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => syncOne(src)} disabled={!!busy} className={btnPlain} title="Sync now">
                        {busy === src._id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        <span className="sr-only">Sync {src.name}</span>
                      </button>
                      <button type="button" onClick={() => setConfirm(src)} disabled={!!busy} className={btnPlain} title="Remove">
                        <Trash2 className="w-3.5 h-3.5" style={{ color: C.danger }} />
                        <span className="sr-only">Remove {src.name}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {kind === "job" && (
            <form onSubmit={add} className="rounded-control border p-3 space-y-2" style={{ borderColor: C.border, backgroundColor: C.surfaceMuted }}>
              <p className="text-xs font-semibold" style={{ color: C.label }}>
                Add a company: open its careers page and copy the board name from the link (e.g. careem in boards.greenhouse.io/careem).
              </p>
              <div className="flex flex-wrap gap-2">
                <select value={form.provider} onChange={(e) => { setForm((f) => ({ ...f, provider: e.target.value })); setPreview(null); }} className={inputClass} aria-label="Job board system">
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
                <input
                  value={form.slug}
                  onChange={(e) => { setForm((f) => ({ ...f, slug: e.target.value.trim() })); setPreview(null); }}
                  placeholder={PROVIDERS.find((p) => p.value === form.provider)?.hint}
                  aria-label="Board name"
                  className={`${inputClass} flex-1 min-w-[160px]`}
                />
                <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Company name" aria-label="Company name" className={`${inputClass} flex-1 min-w-[140px]`} />
                <button type="button" onClick={check} disabled={!!busy || !form.slug} className={btnPlain}>
                  {busy === "preview" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />} Check
                </button>
                <button type="submit" disabled={!!busy || !form.slug || !form.name.trim()} className={btnPrimary}>
                  {busy === "add" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Add
                </button>
              </div>
              {preview && (
                <p className="text-xs" style={{ color: preview.matched ? C.text : C.warning }}>
                  Found {preview.fetched} job{preview.fetched === 1 ? "" : "s"}, {preview.matched} in Pakistan
                  {preview.sample.length > 0 && `: ${preview.sample.map((s) => s.title).join("; ")}`}
                </p>
              )}
            </form>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={`Remove ${confirm?.name}?`}
        message="Its listings stay (you can delete drafts from the list); they just stop syncing."
        confirmLabel="Remove"
        destructive
        onConfirm={() => remove(confirm)}
        onClose={() => setConfirm(null)}
      />
    </section>
  );
};

export default ListingSourcesPanel;
