import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import { FileText, Clock, RefreshCw, Building2, Search, Inbox } from "lucide-react";
import moment from "moment";
import { fetchDeptIssues } from "../../redux/slices/issueSlice";
import OverdueBadge from "../../components/OverdueBadge";
import { isOverdue, statusStyle, OPEN_STATUSES } from "../../utils/issues";
import PageHeader from "../../components/PageHeader";

const STATUSES = ["All", "Pending", "In Progress", "Resolved", "Closed", "Rejected"];

// The student wrote last (or nobody has replied yet) on an open issue.
const waitingOnStaff = (issue) => {
  if (!OPEN_STATUSES.includes(issue.status)) return false;
  const last = issue.replies?.[issue.replies.length - 1];
  return !last || last.authorRole === "student";
};

// What an empty queue means, in words.
const EMPTY_VIEW = {
  mine: "Nothing is assigned to you. Pick one from Unassigned.",
  unassigned: "Every open issue has an owner.",
  waiting: "No student is waiting on a reply.",
  overdue: "Nothing is overdue.",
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
      <div className="max-w-6xl mx-auto p-4 md:p-6">
        <PageHeader
          icon={Inbox}
          title="Department inbox"
          description={`Issues students sent to your department. You're signed in as ${user?.staffTitle || "staff"}.`}
          actions={
            <button
              onClick={() => dispatch(fetchDeptIssues(filter === "All" ? undefined : filter))}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-control text-sm font-semibold bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          }
        />

        {/* Queues */}
        <div role="tablist" aria-label="Queues" className="flex gap-1 mb-4 overflow-x-auto border-b border-border">
          {VIEWS.map((v) => {
            const active = view === v.key;
            return (
              <button
                key={v.key}
                role="tab"
                aria-selected={active}
                onClick={() => setView(v.key)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 h-10 -mb-px border-b-2 text-sm font-semibold transition-colors focus-ring rounded-t-control ${
                  active ? "border-primary text-nav-active-text" : "border-transparent text-muted hover:text-heading"
                }`}
              >
                {v.label}
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                    active ? "bg-primary text-on-primary" : "bg-surface-muted text-muted"
                  }`}
                >
                  {viewCounts[v.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex gap-2 mb-5 flex-wrap items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, student, email or category"
              aria-label="Search issues"
              className="w-full h-10 pl-9 pr-3 border text-sm bg-input-bg rounded-control border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
            />
          </div>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Status" className="h-10 px-3 border text-sm bg-input-bg rounded-control border-input-border text-text focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]">
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === "All" ? "All statuses" : s}
                {counts[s] !== undefined ? ` (${counts[s]})` : ""}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort issues"
            className="h-10 px-3 border text-sm bg-input-bg rounded-control border-input-border text-text focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
          >
            <option value="recent">Recently updated</option>
            <option value="waiting">Waiting longest</option>
          </select>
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
              {query
                ? "Nothing matches your search."
                : EMPTY_VIEW[view] || `No ${filter === "All" ? "" : filter.toLowerCase()} issues for your department right now.`}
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
                  className={`lift block p-4 rounded-card border bg-surface shadow-card hover:shadow-panel focus-ring ${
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
