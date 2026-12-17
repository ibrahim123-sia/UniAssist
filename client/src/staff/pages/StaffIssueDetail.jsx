import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowLeft,
  Send,
  FileText,
  Image as ImageIcon,
  Clock,
  User,
  X,
  UserPlus,
  AlertTriangle,
  Download,
  Sparkles,
} from "lucide-react";
import moment from "moment";
import toast from "react-hot-toast";
import axios from "../../utils/axios";
import {
  fetchDeptIssueById,
  addStaffReply,
  updateIssueStatus,
  assignIssue,
  fetchDeptStaff,
  clearSelectedIssue,
} from "../../redux/slices/issueSlice";
import OverdueBadge from "../../components/OverdueBadge";
import StarRating from "../../components/StarRating";
import { statusStyle } from "../../utils/issues";
import { C } from "../../theme/palette";
import { useProtectedFile } from "../../utils/protectedFile";

const STATUSES = ["Pending", "In Progress", "Resolved", "Closed", "Rejected"];
const POLL_MS = 20000;
const MAX_REPLY_CHARS = 5000;

const isImage = (mt) => (mt || "").startsWith("image/");
const isPdf = (mt) => mt === "application/pdf";

// ---------------------------------------------------------------------------
// Attachment preview modal — image lightbox + PDF iframe. Attachments need
// the sign-in token, so the file is fetched as a blob first.
// ---------------------------------------------------------------------------

const AttachmentModal = ({ attachment, token, onClose }) => {
  const { src: url, error } = useProtectedFile(attachment?.url, token);
  if (!attachment) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[90vh] rounded-panel overflow-hidden flex flex-col bg-surface border border-border shadow-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold truncate text-heading">{attachment.originalName}</p>
            <p className="text-xs text-muted">
              {attachment.mimeType} · {(attachment.size / 1024).toFixed(0)} KB
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={url || undefined}
              download={attachment.originalName}
              aria-disabled={!url}
              className={`p-2 rounded-control text-sm font-semibold inline-flex items-center gap-1 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors ${
                url ? "" : "opacity-50 pointer-events-none"
              }`}
            >
              <Download className="w-4 h-4" /> Download
            </a>
            <button
              onClick={onClose}
              className="p-2 rounded-control bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto flex items-center justify-center bg-surface-muted">
          {error ? (
            <div className="p-8 text-center text-sm text-muted">{error}</div>
          ) : !url ? (
            <div className="p-8 text-center text-sm text-muted">Loading…</div>
          ) : isImage(attachment.mimeType) ? (
            <img src={url} alt={attachment.originalName} className="max-w-full max-h-[80vh] object-contain" />
          ) : isPdf(attachment.mimeType) ? (
            <iframe src={url} title={attachment.originalName} className="w-full h-[80vh] bg-surface" />
          ) : (
            <div className="p-8 text-center text-sm text-muted">
              Preview not available for this file type.<br />Use the Download button above.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Assignee strip — shows who owns the issue + Assign-to-me / Reassign
// ---------------------------------------------------------------------------

const AssigneeStrip = ({ issue, currentUser, deptStaff, onAssign, busy }) => {
  const [picking, setPicking] = useState(false);
  const assignee = issue.assignedTo;
  const mine = assignee && assignee._id === currentUser?._id;

  return (
    <div className="flex items-center gap-2 flex-wrap p-4 rounded-card border bg-surface border-border shadow-card">
      <div className="basis-full flex items-center gap-2 min-w-0">
        <UserPlus className="w-4 h-4 text-muted" />
        <span className="text-xs uppercase font-semibold text-muted">Assignee</span>
      </div>
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {assignee ? (
          <span className="text-sm font-semibold truncate text-heading">
            {assignee.name}
            {assignee.staffTitle && (
              <span className="text-xs ml-1 text-muted">· {assignee.staffTitle}</span>
            )}
            {mine && (
              <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary text-on-primary">
                YOU
              </span>
            )}
          </span>
        ) : (
          <span className="text-sm text-muted">Unassigned</span>
        )}
      </div>

      <div className="basis-full flex items-center gap-2">
        {!mine && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAssign(currentUser._id)}
            className="px-2.5 py-1 rounded-control text-xs font-semibold disabled:opacity-50 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
          >
            Assign to me
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => setPicking((p) => !p)}
          className="px-2.5 py-1 rounded-control text-xs font-semibold disabled:opacity-50 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
        >
          {picking ? "Cancel" : "Reassign…"}
        </button>
      </div>

      {picking && (
        <div className="basis-full pt-2 mt-1 border-t flex flex-wrap gap-2 border-border">
          <button
            type="button"
            onClick={() => { onAssign(null); setPicking(false); }}
            className="px-2.5 py-1 rounded-control text-xs font-medium bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
          >
            Unassign
          </button>
          {deptStaff
            .filter((s) => s._id !== assignee?._id)
            .map((s) => (
              <button
                key={s._id}
                type="button"
                onClick={() => { onAssign(s._id); setPicking(false); }}
                className="px-2.5 py-1 rounded-control text-xs font-medium bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
              >
                {s.name}{s.staffTitle ? ` · ${s.staffTitle}` : ""}
              </button>
            ))}
          {deptStaff.length === 0 && (
            <span className="text-xs text-muted">No other staff in this department.</span>
          )}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Main detail view
// ---------------------------------------------------------------------------

const StaffIssueDetail = () => {
  const { id } = useParams();
  const dispatch = useDispatch();
  // Only trust state for the issue in the URL; a previous page's issue may
  // still be in the store for a moment after navigating.
  const issue = useSelector((s) =>
    s.issue.selectedIssue?._id === id ? s.issue.selectedIssue : null
  );
  const issueError = useSelector((s) =>
    s.issue.issueError?.id === id ? s.issue.issueError : null
  );
  const deptStaff = useSelector((s) => s.issue.deptStaff);
  const user = useSelector((s) => s.auth.user);

  // Composer state
  const [reply, setReply] = useState("");
  const [pendingStatus, setPendingStatus] = useState(null); // null = no status change in this submission
  const [rejectReason, setRejectReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // AI draft: filled into the composer for the staff member to edit.
  const [drafting, setDrafting] = useState(false);
  const [draftNote, setDraftNote] = useState(null);
  const token = useSelector((s) => s.auth.token);

  // Assignment state
  const [assignBusy, setAssignBusy] = useState(false);

  // Preview modal
  const [previewAtt, setPreviewAtt] = useState(null);

  // Track the version we last interacted with so we can warn on poll-detected
  // changes made by someone else.
  const seenVersionRef = useRef(null);

  // Initial fetch + 20s polling + staff list for reassign dropdown
  useEffect(() => {
    // New issue, new baseline — don't toast the previous issue's version
    // as a change made by someone else.
    seenVersionRef.current = null;
    dispatch(fetchDeptIssueById(id));
    dispatch(fetchDeptStaff());
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") dispatch(fetchDeptIssueById(id));
    }, POLL_MS);
    return () => {
      clearInterval(interval);
      dispatch(clearSelectedIssue());
    };
  }, [dispatch, id]);

  // Live-update detection: if the polled version differs and the last event
  // was someone *else*, surface a non-blocking toast and update our baseline.
  useEffect(() => {
    if (!issue) return;
    const v = new Date(issue.updatedAt).toISOString();
    if (seenVersionRef.current && seenVersionRef.current !== v) {
      const ev = issue.lastEvent;
      const byMe = ev?.byUserId && ev.byUserId._id
        ? ev.byUserId._id === user?._id
        : false;
      if (!byMe && ev?.byName) {
        const what =
          ev.type === "status" ? `updated status (${ev.note || "changed"})` :
          ev.type === "reply"  ? "added a reply" :
          ev.type === "assign" ? `reassigned (${ev.note || ""})` :
          "made changes";
        toast(`${ev.byName} ${what}`, { icon: "🔄", duration: 4000 });
      }
    }
    seenVersionRef.current = v;
  }, [issue, user]);

  const handleAssign = async (assigneeId) => {
    if (!issue) return;
    setAssignBusy(true);
    const result = await dispatch(assignIssue({
      id,
      assigneeId,
      expectedUpdatedAt: issue.updatedAt,
    })).unwrap();
    setAssignBusy(false);
    if (result.conflict) {
      toast.error(result.message);
    } else if (result.success) {
      toast.success(assigneeId ? "Assigned" : "Unassigned");
    } else {
      toast.error(result.message || "Failed to reassign");
    }
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!issue) return;
    const hasReply = reply.trim().length > 0;
    const hasStatusChange = pendingStatus && pendingStatus !== issue.status;

    if (reply.trim().length > MAX_REPLY_CHARS) {
      toast.error(`Reply is too long (max ${MAX_REPLY_CHARS} characters).`);
      return;
    }
    if (!hasReply && !hasStatusChange) {
      toast.error("Type a reply or pick a different status.");
      return;
    }
    if (pendingStatus === "Rejected" && !rejectReason.trim()) {
      toast.error("Please provide a reason for rejecting.");
      return;
    }

    setSubmitting(true);
    let result;
    if (hasReply) {
      // Combined reply + (optional) status change in one request
      result = await dispatch(addStaffReply({
        id,
        message: reply.trim(),
        status: hasStatusChange ? pendingStatus : undefined,
        reason: pendingStatus === "Rejected" ? rejectReason.trim() : undefined,
        expectedUpdatedAt: issue.updatedAt,
      })).unwrap();
    } else {
      // Status-only change
      result = await dispatch(updateIssueStatus({
        id,
        status: pendingStatus,
        reason: pendingStatus === "Rejected" ? rejectReason.trim() : undefined,
        expectedUpdatedAt: issue.updatedAt,
      })).unwrap();
    }
    setSubmitting(false);

    if (result.conflict) {
      toast.error(result.message);
      return; // keep composer contents so the staffer can retry after reading the update
    }
    if (result.success) {
      setReply("");
      setDraftNote(null);
      setPendingStatus(null);
      setRejectReason("");
      toast.success(
        hasStatusChange && hasReply ? `Status changed to ${pendingStatus} + reply sent` :
        hasStatusChange ? `Status changed to ${pendingStatus}` :
        "Reply sent to student"
      );
    } else {
      toast.error(result.message || "Failed to submit");
    }
  };

  const conflictBanner = useMemo(() => {
    // Server-returned conflict: the slice already swapped in the fresh issue.
    // Show a yellow banner if the issue was last touched by someone else
    // very recently (under 30s ago) — gives a "fresh activity" signal.
    if (!issue?.lastEvent?.byName) return null;
    if (issue.lastEvent.byUserId && issue.lastEvent.byUserId._id === user?._id) return null;
    const ageMs = Date.now() - new Date(issue.lastEvent.at).getTime();
    if (ageMs > 30_000) return null;
    return `${issue.lastEvent.byName} just ${
      issue.lastEvent.type === "status" ? `changed status (${issue.lastEvent.note || ""})` :
      issue.lastEvent.type === "reply" ? "replied" :
      issue.lastEvent.type === "assign" ? `reassigned (${issue.lastEvent.note})` :
      "made changes"
    }`;
  }, [issue, user]);

  if (!issue) {
    if (issueError) {
      const notFound = issueError.status === 404;
      const forbidden = issueError.status === 403;
      return (
        <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-bg text-text">
          <p className="text-base font-bold text-heading">
            {notFound ? "Issue not found" : forbidden ? "You don't have access to this issue" : "Couldn't load this issue"}
          </p>
          <p className="text-sm text-muted">
            {notFound || forbidden ? issueError.message : `${issueError.message}. It will retry automatically.`}
          </p>
          <Link to="/staff/issues" className="inline-flex items-center gap-1.5 text-sm font-semibold text-link hover:text-link-hover focus-ring rounded">
            <ArrowLeft className="w-4 h-4" /> Back to inbox
          </Link>
        </div>
      );
    }
    return (
      <div className="h-full flex items-center justify-center bg-bg text-muted">
        Loading…
      </div>
    );
  }

  const sStyle = statusStyle(issue.status);

  const initial = (name) => (name || "?").trim().charAt(0).toUpperCase();

  // First staff reply vs the department's SLA (hours to a first response).
  const firstReply = issue.replies?.find((r) => r.authorRole === "staff");
  const sla = issue.department?.slaHours;
  const isOpen = ["Pending", "In Progress"].includes(issue.status);
  let firstReplyText = null;
  let firstReplyTone = "text-heading";
  if (firstReply) {
    firstReplyText = `Sent ${moment(firstReply.createdAt).from(moment(issue.createdAt), true)} after opening`;
  } else if (isOpen && sla) {
    const dueAt = moment(issue.createdAt).add(sla, "hours");
    const late = moment().isAfter(dueAt);
    firstReplyText = late ? `Overdue by ${dueAt.fromNow(true)}` : `Due ${dueAt.fromNow()}`;
    firstReplyTone = late ? "text-danger font-semibold" : "text-warning font-semibold";
  }
  const detailRow = "flex items-start justify-between gap-3 py-2 text-sm";

  return (
    <div className="h-full overflow-y-auto bg-bg text-text">
      <div className="max-w-6xl mx-auto p-4 md:p-6">
        <Link
          to="/staff/issues"
          className="inline-flex items-center gap-1.5 mb-4 -ml-1 px-1 py-0.5 text-sm font-medium text-muted hover:text-heading rounded-control focus-ring"
        >
          <ArrowLeft className="w-4 h-4" /> Department inbox
        </Link>

        {conflictBanner && (
          <div className="mb-4 p-3 rounded-control border flex items-start gap-2 text-sm bg-warning-bg border-warning-border text-text">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-warning" />
            <span><strong>Heads-up:</strong> {conflictBanner}. You're now looking at the latest version.</span>
          </div>
        )}

        <div className="motion-fade-up flex flex-wrap items-start justify-between gap-3 mb-5">
          <h1 className="text-2xl font-extrabold tracking-tight text-heading min-w-0">{issue.title}</h1>
          <div className="flex items-center gap-2 flex-wrap">
            <OverdueBadge issue={issue} />
            <span
              className="text-xs px-2.5 py-1 rounded-full uppercase font-bold border"
              style={{ backgroundColor: sStyle.bg, color: sStyle.text, borderColor: sStyle.border }}
            >
              {issue.status}
            </span>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
          {/* Main: the problem, the conversation, your reply */}
          <div className="space-y-5 min-w-0">
            <div className="p-5 border bg-surface border-border rounded-card shadow-card">
              <div className="flex items-center gap-3 mb-3">
                <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-primary text-on-primary text-sm font-bold">
                  {initial(issue.studentName)}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-heading truncate">{issue.studentName}</p>
                  <p className="text-xs text-muted">{moment(issue.createdAt).format("MMM D, YYYY h:mm A")}</p>
                </div>
              </div>
              <p className="text-sm whitespace-pre-wrap">{issue.description}</p>

              {issue.status === "Rejected" && issue.rejectionReason && (
                <div className="mt-3 p-3 rounded-control border text-sm bg-danger-bg border-danger-border text-text">
                  <strong>Rejection reason:</strong> {issue.rejectionReason}
                </div>
              )}

              {issue.attachments?.length > 0 && (
                <div className="mt-4 pt-4 border-t border-border">
                  <div className="text-xs font-semibold uppercase mb-2 text-muted">
                    Attachments
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {issue.attachments.map((a, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPreviewAtt(a)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-control border text-sm transition-colors border-border-strong text-label bg-surface-muted hover:bg-nav-hover focus-ring"
                      >
                        {isPdf(a.mimeType) ? <FileText className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                        {a.originalName}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs mt-2 text-muted">
                    Click to preview · PDFs and images open inline.
                  </p>
                </div>
              )}
            </div>

            <section aria-labelledby="conversation-title">
              <h2 id="conversation-title" className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">
                Conversation
              </h2>
              <div className="space-y-3">
                {issue.replies?.length === 0 && (
                  <p className="text-sm text-center py-6 text-muted rounded-card border border-dashed border-border-strong">
                    No replies yet. Your reply below goes to the student by email and in the app.
                  </p>
                )}
                {issue.replies?.map((r, i) => {
                  const isStaff = r.authorRole === "staff";
                  return (
                    <div key={i} className="flex items-start gap-3">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                          isStaff ? "bg-primary text-on-primary" : "bg-nav-active-bg text-nav-active-text"
                        }`}
                        aria-hidden="true"
                      >
                        {initial(r.authorName)}
                      </span>
                      <div
                        className={`flex-1 min-w-0 p-3.5 rounded-card border ${
                          isStaff ? "bg-nav-active-bg border-info-border" : "bg-surface border-border"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1 text-xs text-muted">
                          <span className={`font-semibold ${isStaff ? "text-nav-active-text" : "text-heading"}`}>
                            {r.authorName}
                            {isStaff ? (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary text-on-primary">STAFF</span>
                            ) : (
                              <span className="ml-1.5 font-medium text-muted">Student</span>
                            )}
                          </span>
                          <span title={moment(r.createdAt).format("MMM D, YYYY h:mm A")}>{moment(r.createdAt).fromNow()}</span>
                        </div>
                        <p className="text-sm whitespace-pre-wrap">{r.message}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Combined composer: reply + optional status change */}
            <form
              onSubmit={handleSubmit}
              className="p-4 border space-y-3 bg-surface border-border rounded-card shadow-card"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold uppercase text-muted">Your reply</span>
                <button
                  type="button"
                  disabled={drafting}
                  onClick={async () => {
                    if (reply.trim() && !window.confirm("Replace what you've written with an AI draft?")) return;
                    setDrafting(true);
                    try {
                      const { data } = await axios.post(
                        `/api/issue/department/${issue._id}/draft-reply`, {}, { headers: { Authorization: token }, timeout: 90000 },
                      );
                      setReply(data.text.slice(0, MAX_REPLY_CHARS));
                      setDraftNote(data.usedKnowledgeBase
                        ? "AI draft from the university knowledge base. Check it, fill any [brackets], then send."
                        : "AI draft (nothing relevant in the knowledge base). Check the facts and fill any [brackets] before sending.");
                    } catch (err) {
                      toast.error(err.response?.data?.message || "Couldn't draft a reply right now");
                    } finally {
                      setDrafting(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-primary text-primary dark:text-link dark:border-link hover:bg-nav-hover disabled:opacity-60 focus-ring transition-colors"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${drafting ? "animate-pulse" : ""}`} />
                  {drafting ? "Drafting…" : "Draft with AI"}
                </button>
              </div>
              <textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                maxLength={MAX_REPLY_CHARS}
                rows={reply.length > 200 ? 8 : 3}
                placeholder="Reply to the student…"
                className="w-full px-3 py-2 border text-sm resize-y bg-input-bg rounded-control border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
              />
              {draftNote && reply && (
                <p className="text-xs text-muted -mt-1 inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> {draftNote}
                </p>
              )}

              <div>
                <div className="text-xs font-semibold uppercase mb-2 text-muted">
                  Set status (optional)
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => { setPendingStatus(null); setRejectReason(""); }}
                    className={`px-3 py-1.5 rounded-full text-sm border font-medium transition-colors focus-ring ${
                      pendingStatus === null
                        ? "bg-primary border-primary text-on-primary"
                        : "bg-surface dark:bg-transparent border-border-strong text-pill hover:bg-nav-hover"
                    }`}
                  >
                    Keep ({issue.status})
                  </button>
                  {STATUSES.filter((s) => s !== issue.status).map((s) => {
                    const sty = statusStyle(s);
                    const active = pendingStatus === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPendingStatus(s)}
                        className={`px-3 py-1.5 rounded-full text-sm border font-medium transition-colors focus-ring ${
                          active ? "" : "bg-surface dark:bg-transparent border-border-strong text-pill hover:bg-nav-hover"
                        }`}
                        style={active ? { borderColor: sty.text, backgroundColor: sty.bg, color: sty.text } : undefined}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              {pendingStatus === "Rejected" && (
                <div>
                  <label className="text-xs font-semibold uppercase block mb-1.5 text-label">
                    Reason for rejection <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g. duplicate of issue #123, outside our department's scope, etc."
                    className="w-full px-3 py-2 border text-sm bg-input-bg rounded-control border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
                  />
                  <p className="text-xs mt-1 text-muted">
                    Shown to the student so they understand why.
                  </p>
                </div>
              )}

              <div className="flex justify-between items-center pt-1 flex-wrap gap-2">
                <span className="text-xs text-muted">
                  Student is notified by email and in-app{pendingStatus ? ` · status will change to ${pendingStatus}` : ""}.
                </span>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    (!reply.trim() && (!pendingStatus || pendingStatus === issue.status)) ||
                    (pendingStatus === "Rejected" && !rejectReason.trim())
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-control font-bold bg-primary text-on-primary hover:bg-primary-hover focus-ring disabled:bg-disabled-bg disabled:text-disabled-text transition-colors"
                >
                  <Send className="w-4 h-4" />
                  {submitting
                    ? "Sending…"
                    : pendingStatus && reply.trim()
                    ? `Send reply + mark ${pendingStatus}`
                    : pendingStatus
                    ? `Mark ${pendingStatus}`
                    : "Send reply"}
                </button>
              </div>
            </form>
          </div>

          {/* Side panel: details and ownership */}
          <aside className="space-y-4 lg:sticky lg:top-4">
            <div className="p-4 border bg-surface border-border rounded-card shadow-card">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted mb-1">Details</h2>
              <div className="divide-y divide-border">
                <div className={detailRow}>
                  <span className="text-muted">Student</span>
                  <span className="text-right min-w-0">
                    <span className="block font-semibold text-heading truncate">{issue.studentName}</span>
                    <span className="block text-xs text-muted truncate">{issue.studentEmail}</span>
                  </span>
                </div>
                <div className={detailRow}>
                  <span className="text-muted">Department</span>
                  <span className="text-right font-medium text-heading">{issue.department?.name || issue.department?.code}</span>
                </div>
                <div className={detailRow}>
                  <span className="text-muted">Category</span>
                  <span className="text-right font-medium text-heading">{issue.category}</span>
                </div>
                <div className={detailRow}>
                  <span className="text-muted">Opened</span>
                  <span className="text-right text-heading inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-muted" />
                    {moment(issue.createdAt).fromNow()}
                  </span>
                </div>
                {firstReplyText && (
                  <div className={detailRow}>
                    <span className="text-muted" title={sla ? `The department aims to reply within ${sla} h` : undefined}>First reply</span>
                    <span className={`text-right ${firstReplyTone}`}>{firstReplyText}</span>
                  </div>
                )}
                {issue.source === "chatbot" && (
                  <div className={detailRow}>
                    <span className="text-muted">From</span>
                    <span className="text-right text-heading">The chatbot</span>
                  </div>
                )}
              </div>
            </div>

            <AssigneeStrip issue={issue} currentUser={user} deptStaff={deptStaff} onAssign={handleAssign} busy={assignBusy} />

            {issue.feedback?.rating && (
              <div className="p-4 border bg-surface border-border rounded-card shadow-card">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">Student feedback</span>
                  {issue.feedback.submittedAt && (
                    <span className="text-xs text-muted">{moment(issue.feedback.submittedAt).fromNow()}</span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <StarRating value={issue.feedback.rating} size={18} emptyColor={C.muted} />
                  <span className="text-sm font-medium">{issue.feedback.rating}/5</span>
                </div>
                {issue.feedback.comment && <p className="text-sm whitespace-pre-wrap mt-2">{issue.feedback.comment}</p>}
              </div>
            )}
          </aside>
        </div>
      </div>

      <AttachmentModal attachment={previewAtt} token={token} onClose={() => setPreviewAtt(null)} />
    </div>
  );
};

export default StaffIssueDetail;
