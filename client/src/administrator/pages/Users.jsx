import React, { useEffect, useState, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Search, Flag, UserX, ShieldCheck, Users as UsersIcon, X, ChevronRight, Loader2, ThumbsUp, ThumbsDown, Landmark } from "lucide-react";
import axios from "../../utils/axios";
import MarkdownContent from "../../components/MarkdownContent";
import toast from "react-hot-toast";
import moment from "moment";
import {
  fetchAdminUsers,
  fetchUserActivity,
  toggleBlockUser,
  clearSelectedUser,
} from "../../redux/slices/adminUserSlice";
import AdminTable, { AdminTableRow, AdminTableCell } from "../components/AdminTable";
import LoadingSkeleton from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import Pagination from "../components/Pagination";
import ConfirmDialog from "../components/ConfirmDialog";
import { C } from "../../theme/palette";
import { useDebouncedSearch } from "../utils/useDebouncedSearch";

// One of the student's chats in the side panel: a row that expands to the
// whole conversation (loaded the first time it opens).
const ChatThread = ({ chat }) => {
  const token = useSelector((st) => st.auth.token);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");
  const panelId = `chat-${chat._id}`;

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next || messages) return;
    setError("");
    try {
      const { data } = await axios.get(`/api/admin/logs/chats/${chat._id}`, { headers: { Authorization: token } });
      if (data.success) setMessages(data.chat?.messages || []);
      else setError(data.message || "Couldn't load this chat");
    } catch (e) {
      setError(e.response?.data?.message || "Couldn't load this chat");
    }
  };

  return (
    <li className="rounded-control border border-border bg-surface-muted">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="w-full flex items-start gap-2 p-3 text-left rounded-control hover:bg-nav-hover transition-colors focus-ring"
      >
        <ChevronRight
          className={`w-4 h-4 mt-0.5 shrink-0 text-label transition-transform duration-200 ${open ? "rotate-90" : ""}`}
          aria-hidden="true"
        />
        <span className="flex-1 min-w-0">
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold truncate text-heading">{chat.name}</span>
            <span className="text-xs shrink-0 text-muted">{chat.messageCount} msg · {moment(chat.updatedAt).fromNow()}</span>
          </span>
          {!open && chat.lastMessage && <span className="block text-xs mt-0.5 line-clamp-1 text-muted">{chat.lastMessage}</span>}
        </span>
      </button>

      {open && (
        <div id={panelId} className="px-3 pb-3">
          {!messages && !error && (
            <p className="flex items-center gap-2 py-3 text-xs text-muted" role="status">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading the conversation…
            </p>
          )}
          {error && <p className="py-2 text-xs text-danger">{error}</p>}
          {messages && (
            <ol className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {messages.length === 0 && <li className="text-xs text-muted">No messages in this chat.</li>}
              {messages.map((m, i) => {
                const isUser = m.role === "user";
                const who = isUser ? "Student" : m.fromAdmin ? "University admin" : "UniAssist";
                return (
                  <li key={i} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[88%] rounded-xl px-2.5 py-1.5 text-xs ${
                        isUser
                          ? "bg-primary text-on-primary rounded-br-sm"
                          : m.fromAdmin
                            ? "bg-info-bg text-text border border-info-border rounded-bl-sm"
                            : "bg-surface text-text border border-border rounded-bl-sm"
                      }`}
                    >
                      <p className={`flex items-center gap-1 mb-0.5 text-[10px] font-semibold ${isUser ? "text-on-primary/80" : "text-muted"}`}>
                        {m.fromAdmin && <Landmark className="w-3 h-3" aria-hidden="true" />}
                        {who}
                        {m.timestamp ? ` · ${moment(m.timestamp).format("D MMM, h:mm A")}` : ""}
                        {m.feedback === "up" && <ThumbsUp className="w-3 h-3 text-success" aria-label="Student found this helpful" />}
                        {m.feedback === "down" && <ThumbsDown className="w-3 h-3 text-danger" aria-label="Student found this unhelpful" />}
                      </p>
                      <div className="break-words [&_p]:my-0.5">
                        <MarkdownContent content={m.content} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </li>
  );
};

const PAGE_SIZE = 25;

const Users = () => {
  const dispatch = useDispatch();
  const { users, total, loading, selectedUser, selectedActivity, detailLoading, submitting } =
    useSelector((s) => s.adminUser);

  const [filter, setFilter] = useState("all"); // all | blocked | flagged
  const [page, setPage] = useState(1);
  const {
    input: searchInput,
    setInput: setSearchInput,
    search,
  } = useDebouncedSearch(() => setPage(1));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(null);

  const query = useMemo(() => {
    const q = { role: "student", search, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    if (filter === "blocked") q.isBlocked = true;
    if (filter === "flagged") q.flaggedOnly = true;
    return q;
  }, [search, filter, page]);

  useEffect(() => {
    dispatch(fetchAdminUsers(query));
  }, [dispatch, query]);


  const openDetail = (id) => {
    setDrawerOpen(true);
    dispatch(fetchUserActivity(id));
  };

  const closeDetail = () => {
    setDrawerOpen(false);
    dispatch(clearSelectedUser());
  };

  const doToggleBlock = async () => {
    if (!selectedUser) return;
    const next = !selectedUser.isBlocked;
    const result = await dispatch(toggleBlockUser({ id: selectedUser._id, isBlocked: next })).unwrap();
    if (result.success) {
      toast.success(next ? "Student blocked" : "Student unblocked");
      setConfirmBlock(null);
    } else {
      toast.error(result.message || "Action failed");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4" style={{ color: C.placeholder }} />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-control border bg-input-bg border-input-border text-text focus:outline-none focus:border-primary focus-ring"
          />
        </div>
        <div className="flex items-center gap-2">
          {[
            { key: "all", label: "All" },
            { key: "blocked", label: "Blocked" },
            { key: "flagged", label: "Flagged" },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => {
                setFilter(f.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-sm font-semibold rounded-control border transition-colors focus-ring ${filter === f.key ? "" : "hover:bg-nav-hover!"}`}
              style={{
                backgroundColor: filter === f.key ? C.primary : C.surface,
                color: filter === f.key ? C.onPrimary : C.label,
                borderColor: filter === f.key ? C.primary : C.borderStrong,
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <AdminTable
        columns={[
          { key: "name", label: "Student" },
          { key: "email", label: "Email" },
          { key: "joined", label: "Joined" },
          { key: "lastLogin", label: "Last login" },
          { key: "status", label: "Status" },
        ]}
      >
        {loading ? (
          <LoadingSkeleton cols={5} />
        ) : users.length === 0 ? (
          <tbody>
            <tr>
              <td colSpan={5}>
                <EmptyState
                  icon={UsersIcon}
                  title="No students found"
                  description={search ? "Try a different search." : "No students match these filters."}
                />
              </td>
            </tr>
          </tbody>
        ) : (
          <tbody>
            {users.map((u) => (
              <AdminTableRow key={u._id} onClick={() => openDetail(u._id)} highlight={u.flags?.length > 0}>
                <AdminTableCell>
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                      style={{ backgroundColor: C.primary, color: C.onPrimary }}
                    >
                      {u.name?.charAt(0)?.toUpperCase() || "U"}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium truncate flex items-center gap-2" style={{ color: C.text }}>
                        {u.name}
                        {u.flags?.length > 0 && (
                          <Flag className="w-3.5 h-3.5" style={{ color: C.warning }} />
                        )}
                      </div>
                    </div>
                  </div>
                </AdminTableCell>
                <AdminTableCell>
                  <span style={{ color: C.muted }}>{u.email}</span>
                </AdminTableCell>
                <AdminTableCell>
                  <span style={{ color: C.muted }}>{moment(u.createdAt).format("MMM D, YYYY")}</span>
                </AdminTableCell>
                <AdminTableCell>
                  <span style={{ color: C.muted }}>
                    {u.lastLoginAt ? moment(u.lastLoginAt).fromNow() : "never"}
                  </span>
                </AdminTableCell>
                <AdminTableCell>
                  {u.isBlocked ? (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border font-semibold"
                      style={{ backgroundColor: C.dangerBg, borderColor: C.dangerBorder, color: C.danger }}
                    >
                      <UserX className="w-3 h-3" /> Blocked
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border font-semibold"
                      style={{ backgroundColor: C.successBg, borderColor: C.successBorder, color: C.success }}
                    >
                      <ShieldCheck className="w-3 h-3" /> Active
                    </span>
                  )}
                </AdminTableCell>
              </AdminTableRow>
            ))}
          </tbody>
        )}
      </AdminTable>

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex" onClick={closeDetail}>
          <div className="flex-1" style={{ backgroundColor: C.overlay }} />
          <aside
            className="w-full sm:w-[480px] h-full overflow-y-auto border-l"
            style={{ backgroundColor: C.surface, borderColor: C.border, boxShadow: C.shadowLg }}
            onClick={(e) => e.stopPropagation()}
          >
            <header
              className="px-5 py-4 border-b flex items-center justify-between sticky top-0 z-10"
              style={{ borderColor: C.border, backgroundColor: C.surface }}
            >
              <h2 className="text-lg font-bold" style={{ color: C.heading }}>
                Student detail
              </h2>
              <button onClick={closeDetail} className="p-1 rounded-lg transition-colors hover:bg-nav-hover focus-ring" style={{ color: C.label }} aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </header>

            <div className="p-5 space-y-5">
              {detailLoading && (
                <div className="text-sm" style={{ color: C.muted }}>
                  Loading...
                </div>
              )}
              {selectedUser && (
                <>
                  <section className="flex items-start gap-3">
                    <div
                      className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold shrink-0"
                      style={{ backgroundColor: C.primary, color: C.onPrimary }}
                    >
                      {selectedUser.name?.charAt(0)?.toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-bold flex items-center gap-2" style={{ color: C.heading }}>
                        {selectedUser.name}
                        {selectedUser.flags?.length > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border font-semibold"
                            style={{ backgroundColor: C.warningBg, borderColor: C.warningBorder, color: C.warning }}
                          >
                            <Flag className="w-3 h-3" /> {selectedUser.flags.length} flag(s)
                          </span>
                        )}
                      </h3>
                      <p className="text-sm" style={{ color: C.muted }}>
                        {selectedUser.email}
                      </p>
                      <p className="text-xs mt-1" style={{ color: C.muted }}>
                        Joined {moment(selectedUser.createdAt).format("MMM D, YYYY")} ·{" "}
                        Last login{" "}
                        {selectedActivity?.lastLoginAt
                          ? moment(selectedActivity.lastLoginAt).fromNow()
                          : "never"}
                      </p>
                    </div>
                  </section>

                  <section>
                    <h4 className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: C.muted }}>
                      Submitted issues ({selectedActivity?.issues?.length || 0})
                    </h4>
                    <ul className="space-y-2">
                      {(selectedActivity?.issues || []).map((iss) => (
                        <li
                          key={iss._id}
                          className="text-sm p-3 rounded-control border"
                          style={{ borderColor: C.border, backgroundColor: C.surfaceMuted }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium truncate" style={{ color: C.text }}>
                              {iss.title}
                            </span>
                            <span
                              className="px-2 py-0.5 text-xs rounded-full border font-semibold"
                              style={{ backgroundColor: C.infoBg, borderColor: C.infoBorder, color: C.info }}
                            >
                              {iss.status}
                            </span>
                          </div>
                          <p className="text-xs mt-1" style={{ color: C.muted }}>
                            {iss.department?.code || "—"} · {moment(iss.createdAt).fromNow()}
                          </p>
                        </li>
                      ))}
                      {(!selectedActivity?.issues || selectedActivity.issues.length === 0) && (
                        <li className="text-sm" style={{ color: C.muted }}>
                          No issues submitted.
                        </li>
                      )}
                    </ul>
                  </section>

                  <section>
                    <h4 className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: C.muted }}>
                      Recent chats ({selectedActivity?.chats?.length || 0})
                    </h4>
                    <ul className="space-y-2">
                      {(selectedActivity?.chats || []).map((c) => (
                        <ChatThread key={c._id} chat={c} />
                      ))}
                      {(!selectedActivity?.chats || selectedActivity.chats.length === 0) && (
                        <li className="text-sm" style={{ color: C.muted }}>
                          No chats yet.
                        </li>
                      )}
                    </ul>
                  </section>

                  {selectedActivity?.flags?.length > 0 && (
                    <section>
                      <h4 className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: C.warning }}>
                        Moderation flags ({selectedActivity.flags.length})
                      </h4>
                      <ul className="space-y-2">
                        {selectedActivity.flags.map((f, idx) => (
                          <li
                            key={f._id || idx}
                            className="text-sm p-3 rounded-control border"
                            style={{ borderColor: C.warningBorder, backgroundColor: C.warningBg }}
                          >
                            <p className="font-medium" style={{ color: C.text }}>
                              {f.type}
                            </p>
                            <p className="text-xs italic mt-1" style={{ color: C.muted }}>
                              "{f.message}"
                            </p>
                            <p className="text-xs mt-1" style={{ color: C.muted }}>
                              {moment(f.timestamp).fromNow()}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* Account action last, away from the reading flow */}
                  <section className="pt-4 border-t border-border">
                    <h4 className="text-xs font-semibold uppercase tracking-wide mb-1 text-muted">Account</h4>
                    <p className="text-xs mb-3 text-muted">
                      {selectedUser.isBlocked
                        ? "This student can't sign in or use the chatbot."
                        : "Blocking stops this student from signing in and using the chatbot."}
                    </p>
                    <button
                      onClick={() => setConfirmBlock(selectedUser)}
                      className={`h-10 px-4 text-sm font-semibold rounded-control border transition-colors focus-ring ${
                        selectedUser.isBlocked
                          ? "border-success-border text-success bg-success-bg hover:brightness-95"
                          : "border-danger-border text-danger bg-surface hover:bg-danger-bg"
                      }`}
                    >
                      {selectedUser.isBlocked ? "Unblock student" : "Block student"}
                    </button>
                  </section>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmBlock}
        onClose={() => setConfirmBlock(null)}
        onConfirm={doToggleBlock}
        loading={submitting}
        destructive={!confirmBlock?.isBlocked}
        title={confirmBlock?.isBlocked ? "Unblock student?" : "Block student?"}
        message={
          confirmBlock?.isBlocked
            ? `${confirmBlock?.name} will be able to log in and use the portal again.`
            : `${confirmBlock?.name} will be force-logged-out and won't be able to use the portal.`
        }
        confirmLabel={confirmBlock?.isBlocked ? "Unblock" : "Block"}
      />
    </div>
  );
};

export default Users;
