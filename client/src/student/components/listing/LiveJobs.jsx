import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Globe, Search, ExternalLink, Loader2, MapPin, Building2 } from "lucide-react";
import { liveStatus, liveSearch } from "../../../utils/careerApi";
import { safeHref } from "../../../utils/listings";

// "More jobs across Pakistan": live results from job sites' official APIs
// (Careerjet Pakistan, Jooble). Shown only when the server has a key; the
// results aren't stored, they link straight to the job site.
const LiveJobs = ({ initialQuery = "" }) => {
  const token = useSelector((s) => s.auth.token);
  const [enabled, setEnabled] = useState(false);
  const [q, setQ] = useState(initialQuery);
  const [location, setLocation] = useState("Karachi");
  const [state, setState] = useState({ loading: false, jobs: null, error: null });

  useEffect(() => {
    liveStatus(token).then((res) => setEnabled(Boolean(res?.enabled)));
  }, [token]);

  if (!enabled) return null;

  const search = async (e) => {
    e?.preventDefault();
    setState({ loading: true, jobs: null, error: null });
    const res = await liveSearch(token, { q, location });
    setState({ loading: false, jobs: res.success ? res.jobs : null, error: res.success ? null : res.message });
  };

  return (
    <section className="mt-8 p-4 rounded-card border border-border bg-surface shadow-card">
      <h2 className="font-bold text-heading inline-flex items-center gap-2">
        <Globe className="w-4 h-4 text-primary dark:text-link" /> More jobs across Pakistan
      </h2>
      <p className="text-xs text-muted mt-0.5">Live search on job sites (not checked by the university). Opens on the job site.</p>
      <form onSubmit={search} className="mt-3 flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="e.g. React intern, data analyst"
          maxLength={100}
          className="flex-1 min-w-[180px] px-3 py-2 text-sm rounded-control border bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none"
        />
        <input
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="City"
          maxLength={60}
          className="w-36 px-3 py-2 text-sm rounded-control border bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none"
        />
        <button type="submit" disabled={state.loading} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control text-sm font-bold bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-60 focus-ring">
          {state.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Search
        </button>
      </form>
      {state.error && <p className="text-sm text-danger mt-3">{state.error}</p>}
      {state.jobs && state.jobs.length === 0 && <p className="text-sm text-muted mt-3">No results. Try other words or another city.</p>}
      {state.jobs?.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {state.jobs.map((j) => {
            const href = safeHref(j.url);
            return (
              <li key={`${j.provider}-${j.url}`} className="py-2.5">
                <a href={href || undefined} target="_blank" rel="noopener noreferrer" className="font-semibold text-heading hover:text-link inline-flex items-center gap-1.5">
                  {j.title} <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <p className="text-xs text-muted flex flex-wrap gap-x-3 mt-0.5">
                  {j.company && <span className="inline-flex items-center gap-1"><Building2 className="w-3 h-3" />{j.company}</span>}
                  {j.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{j.location}</span>}
                  {j.salary && <span>{j.salary}</span>}
                  <span className="capitalize">via {j.provider}</span>
                </p>
                {j.snippet && <p className="text-sm text-muted mt-1 line-clamp-2">{j.snippet}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default LiveJobs;
