import React from "react";
import { Link } from "react-router-dom";
import moment from "moment";
import { Rss, Globe, CheckCircle2, XCircle, PauseCircle, MinusCircle, ExternalLink } from "lucide-react";
import { C } from "../../theme/palette";

// System Health → "Data sources": where jobs, scholarships and events come
// from. Every official feed with the public API it's read from and how its
// last sync went, the optional live-search APIs, and a count of listings by
// how they were added.

const STATUS = {
  ok: { label: "Working", color: C.success, bg: C.successBg, border: C.successBorder, Icon: CheckCircle2 },
  failed: { label: "Last sync failed", color: C.danger, bg: C.dangerBg, border: C.dangerBorder, Icon: XCircle },
  paused: { label: "Paused", color: C.muted, bg: C.surfaceMuted, border: C.border, Icon: PauseCircle },
  waiting: { label: "Not synced yet", color: C.warning, bg: C.warningBg, border: C.warningBorder, Icon: MinusCircle },
  off: { label: "Not set up", color: C.muted, bg: C.surfaceMuted, border: C.border, Icon: MinusCircle },
};

const feedStatus = (f) => (!f.enabled ? "paused" : !f.lastSyncAt ? "waiting" : f.lastResult?.ok === false ? "failed" : "ok");

const StatusPill = ({ status }) => {
  const { label, color, bg, border, Icon } = STATUS[status];
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap"
      style={{ color, backgroundColor: bg, borderColor: border }}
    >
      <Icon className="w-3 h-3" /> {label}
    </span>
  );
};

const ApiLink = ({ href, children }) =>
  href && !href.includes("<") ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-mono text-[11px] break-all hover:underline inline-flex items-center gap-1"
      style={{ color: C.link }}
    >
      {children || href} <ExternalLink className="w-3 h-3 shrink-0" />
    </a>
  ) : (
    <span className="font-mono text-[11px] break-all" style={{ color: C.muted }}>{children || href}</span>
  );

const DataSourcesSection = ({ data, checking }) => {
  if (checking && !data) {
    return (
      <p className="text-sm px-3 py-2 rounded-control border" style={{ borderColor: C.border, backgroundColor: C.surface, color: C.muted }}>
        Checking data sources…
      </p>
    );
  }
  if (!data) return null;
  const feeds = data.feeds || [];
  const working = feeds.filter((f) => feedStatus(f) === "ok").length;
  const failing = feeds.filter((f) => feedStatus(f) === "failed").length;
  const origins = (data.origins || []).filter((o) => o.published || o.draft);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-base font-bold" style={{ color: C.heading }}>
          Data sources
        </h3>
        <span className="text-xs" style={{ color: C.muted }}>
          Jobs, scholarships and events come from official public APIs and feeds, not from scraping.
          {feeds.length > 0 && ` ${working} of ${feeds.length} feeds working${failing ? `, ${failing} failing` : ""}.`}
          {data.syncEnabled ? ` Synced every ${data.syncEveryHours} hours.` : " Automatic sync is off on this server."}
        </span>
        <Link to="/admin/listings?tab=sources" className="ml-auto text-xs font-semibold hover:underline" style={{ color: C.link }}>
          Manage feeds →
        </Link>
      </div>

      {data.ok === false && (
        <p className="text-sm px-3 py-2 rounded-control border" role="alert" style={{ borderColor: C.dangerBorder, backgroundColor: C.dangerBg, color: C.text }}>
          {data.error}
        </p>
      )}

      {origins.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {origins.map((o) => (
            <div key={o.key} className="p-3 rounded-card border" style={{ borderColor: C.border, backgroundColor: C.surface }}>
              <p className="text-xl font-extrabold" style={{ color: C.heading }}>{o.published}</p>
              <p className="text-xs font-medium" style={{ color: C.text }}>{o.label}</p>
              <p className="text-[11px]" style={{ color: C.muted }}>published{o.draft ? ` · ${o.draft} draft${o.draft === 1 ? "" : "s"}` : ""}</p>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-card border overflow-x-auto" style={{ borderColor: C.border, backgroundColor: C.surface }}>
        <table className="w-full text-sm min-w-[720px]">
          <thead>
            <tr style={{ backgroundColor: C.tableHeader || C.surfaceMuted }}>
              {["Source", "Official API", "Status", "Last sync", "Listings"].map((h) => (
                <th key={h} className="text-left text-xs font-semibold px-3 py-2" style={{ color: C.muted }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {feeds.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-sm" style={{ color: C.muted }}>
                  No feeds yet. Add them from Listings → Official job feeds → "Add recommended sources".
                </td>
              </tr>
            )}
            {feeds.map((f) => {
              const status = feedStatus(f);
              const r = f.lastResult;
              return (
                <tr key={f.id} className="border-t align-top" style={{ borderColor: C.border }}>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <Rss className="w-3.5 h-3.5 shrink-0" style={{ color: C.primary }} />
                      <span className="font-semibold" style={{ color: C.text }}>{f.name}</span>
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: C.muted }}>
                      {f.kind === "job" ? "Jobs (Pakistan only)" : "Scholarships"} · {f.label}
                    </div>
                    {f.page && (
                      <a href={f.page} target="_blank" rel="noopener noreferrer" className="text-xs hover:underline" style={{ color: C.link }}>
                        Careers page
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-2.5 max-w-[320px]">
                    <ApiLink href={f.api} />
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusPill status={status} />
                    {status === "failed" && r?.error && (
                      <p className="text-xs mt-1" style={{ color: C.danger }}>{r.error}</p>
                    )}
                    {f.autoPublish && <p className="text-[11px] mt-1" style={{ color: C.muted }}>Publishes automatically</p>}
                  </td>
                  <td className="px-3 py-2.5 text-xs whitespace-nowrap" style={{ color: C.muted }}>
                    {f.lastSyncAt ? (
                      <>
                        <span style={{ color: C.text }}>{moment(f.lastSyncAt).fromNow()}</span>
                        {r?.ok && (
                          <div>
                            {r.matched} of {r.fetched} kept · {r.created} new
                            {r.archived ? ` · ${r.archived} closed` : ""}
                          </div>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs whitespace-nowrap" style={{ color: C.muted }}>
                    <span style={{ color: C.text }}>{f.counts.published} published</span>
                    <div>{f.counts.draft} drafts · {f.counts.archived} archived</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(data.live || []).map((l) => (
          <div key={l.name} className="p-3 rounded-card border space-y-1.5" style={{ borderColor: C.border, backgroundColor: C.surface }}>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold text-sm" style={{ color: C.text }}>
                <Globe className="w-4 h-4" style={{ color: C.primary }} /> {l.name} live search
              </span>
              {l.configured ? (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold"
                  style={{ color: C.success, backgroundColor: C.successBg, borderColor: C.successBorder }}
                >
                  <CheckCircle2 className="w-3 h-3" /> Key set
                </span>
              ) : (
                <StatusPill status="off" />
              )}
            </div>
            <ApiLink href={l.api} />
            <p className="text-xs" style={{ color: C.muted }}>{l.configured ? l.detail : l.setup}</p>
          </div>
        ))}
      </div>
    </section>
  );
};

export default DataSourcesSection;
