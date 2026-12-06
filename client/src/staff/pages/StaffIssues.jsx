import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import { FileText, Clock, RefreshCw, Building2, Search } from "lucide-react";
import moment from "moment";
import { fetchDeptIssues } from "../../redux/slices/issueSlice";
import OverdueBadge from "../../components/OverdueBadge";
import { isOverdue, statusStyle, OPEN_STATUSES } from "../../utils/issues";

const STATUSES = ["All", "Pending", "In Progress", "Resolved", "Closed", "Rejected"];

// The student wrote last (or nobody has replied yet) on an open issue.
const waitingOnStaff = (issue) => {
  if (!OPEN_STATUSES.includes(issue.status)) return false;
  const last = issue.replies?.[issue.replies.length - 1];
  return !last || last.authorRole === "student";
};

// Quick views over the loaded issues (?view= from the dashboard links).
const VIEWS = [
  { key: "all", label: "Everything" },
  { key: "mine", label: "Assigned to me", test: (i, me) => i.assignedTo?._id === me && OPEN_STATUSES.includes(i.status) },
  { key: "unassigned", label: "Unassigned", test: (i) => !i.assignedTo && OPEN_STATUSES.includes(i.status) },
  { key: "waiting", label: "Waiting for a reply", test: (i) => waitingOnStaff(i) },
  { key: "overdue", label: "Overdue", test: (i) => isOverdue(i) },
];

const StaffIssues = () => {
  const dispatch = useDispatch();
  const issues = useSelector((s) => s.issue.deptIssues);
  const loading = useSelector((s) => s.issue.loading);
  const user = useSelector((s) => s.auth.user);
  const [filter, setFilter] = useState("All");
  const [params, setParams] = useSearchParams();
  const view = VIEWS.some((v) => v.key === params.get("view")) ? params.get("view") : "all";
  const setView = (key) => setParams(key === "all" ? {} : { view: key }, { replace: true });
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  useEffect(() => {
    dispatch(fetchDeptIssues(filter === "All" ? undefined : filter));
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        dispatch(fetchDeptIssues(filter === "All" ? undefined : filter));
      }
    }, 20000);
    return () => clearInterval(id);
  }, [dispatch, filter]);

  const counts = STATUSES.reduce((acc, s) => {
    acc[s] = s === "All" ? issues.length : issues.filter((i) => i.status === s).length;
    return acc;
  }, {});

  const shown = useMemo(() => {
    const v = VIEWS.find((x) => x.key === view);
    const q = query.trim().toLowerCase();
    const list = issues.filter((i) =>
      (!v.test || v.test(i, user?._id))
      && (!q || [i.title, i.description, i.studentName, i.studentEmail, i.category]
        .some((f) => String(f || "").toLowerCase().includes(q))));
    // "Waiting longest": the oldest unanswered student message first.
    const since = (i) => {
      const last = i.replies?.[i.replies.length - 1];
      return new Date(waitingOnStaff(i) ? (last?.createdAt || i.createdAt) : Date.now()).getTime();
    };
    return sort === "waiting" ? [...list].sort((a, b) => since(a) - since(b)) : list;
  }, [issues, view, query, sort, user?._id]);

  const viewCounts = useMemo(() => VIEWS.reduce((acc, v) => {
    acc[v.key] = v.test ? issues.filter((i) => v.test(i, user?._id)).length : issues.length;
    return acc;
  }, {}), [issues, user?._id]);

  return (
    <div className="h-full overflow-y-auto bg-bg text-text">
      <div className="max-w-6xl mx-auto p-6 md:p-8">
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-heading">Department Inbox</h1>
            <p className="text-sm mt-1 inline-flex items-center gap-1.5 text-muted">
              <Building2 className="w-4 h-4" />
              {user?.staffTitle || "Staff"} · viewing only your department's issues
            </p>
          </div>
          <button
            onClick={() => dispatch(fetchDeptIssues(filter === "All" ? undefined : filter))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        <div className="flex gap-2 mb-3 flex-wrap items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, student, email or category"
              aria-label="Search issues"
              className="w-full pl-9 pr-3 py-2 border text-sm bg-input-bg rounded-control border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
            />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort issues"
            className="px-3 py-2 border text-sm bg-input-bg rounded-control border-input-border text-text focus-ring"
          >
            <option value="recent">Recently updated</option>
            <option value="waiting">Waiting longest</option>
          </select>
        </div>

        <div className="flex gap-2 mb-3 flex-wrap">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={`px-3 py-1 rounded-control text-xs font-semibold border transition-colors focus-ring ${
                view === v.key
                  ? "bg-info-bg border-info-border text-info"
                  : "bg-surface dark:bg-transparent border-border text-muted hover:bg-nav-hover"
              }`}
            >
              {v.label} <span className="opacity-75">({viewCounts[v.key]})</span>
            </button>
          ))}
        </div>

        <div className="flex gap-2 mb-6 flex-wrap">
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors focus-ring ${
                filter === s
                  ? "bg-primary border-primary text-on-primary"
                  : "bg-surface dark:bg-transparent border-border-strong text-pill hover:bg-nav-hover"
              }`}
            >
              {s} {counts[s] !== undefined && <span className="opacity-75">({counts[s]})</span>}
            </button>
          ))}
        </div>

        {loading && issues.length === 0 ? (
          <div className="text-center py-12 text-muted">Loading…</div>
        ) : shown.length === 0 ? (
          <div
            className="text-center py-16 border border-border bg-surface rounded-card shadow-card"
          >
            <FileText className="w-12 h-12 mx-auto mb-3 text-muted" />
            <p className="text-base font-bold text-heading">No issues</p>
            <p className="text-sm mt-1 text-muted">
              {query || view !== "all"
                ? "Nothing matches this search or view."
                : `No ${filter === "All" ? "" : filter.toLowerCase()} issues for your department right now.`}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {shown.map((issue) => {
              const sStyle = statusStyle(issue.status);
              return (
                <Link
                  key={issue._id}
                  to={`/staff/issues/${issue._id}`}
                  className={`block p-4 rounded-card border bg-surface shadow-card transition-colors hover:bg-row-hover focus-ring ${
                    isOverdue(issue) ? "border-danger-border" : "border-border hover:border-border-strong"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-bold truncate text-heading">{issue.title}</h3>
                        <span
                          className="text-xs px-2 py-0.5 rounded-full uppercase font-bold border"
                          style={{ backgroundColor: sStyle.bg, color: sStyle.text, borderColor: sStyle.border }}
                        >
                          {issue.status}
                        </span>
                        <OverdueBadge issue={issue} />
                      </div>
                      <p className="text-sm line-clamp-2 text-muted">
                        {issue.description}
                      </p>
                      <div className="flex items-center gap-4 mt-3 text-xs flex-wrap text-muted">
                        <span>From: {issue.studentName}</span>
                        <span>{issue.studentEmail}</span>
                        <span>Category: {issue.category}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {moment(issue.updatedAt).fromNow()}
                        </span>
                        {waitingOnStaff(issue) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-warning-bg text-warning border-transparent font-semibold">
                            Waiting {moment(issue.replies?.[issue.replies.length - 1]?.createdAt || issue.createdAt).fromNow(true)}
                          </span>
                        )}
                        {issue.replies?.length > 0 && (
                          <span>{issue.replies.length} repl{issue.replies.length === 1 ? "y" : "ies"}</span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
                            issue.assignedTo
                              ? issue.assignedTo._id === user?._id
                                ? "bg-info-bg text-info border-info-border font-semibold"
                                : "bg-surface-muted text-muted border-transparent"
                              : "bg-transparent text-muted border-dashed border-border-strong"
                          }`}
                        >
                          {issue.assignedTo
                            ? (issue.assignedTo._id === user?._id
                                ? "Assigned to you"
                                : `Assigned: ${issue.assignedTo.name}`)
                            : "Unassigned"}
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default StaffIssues;
