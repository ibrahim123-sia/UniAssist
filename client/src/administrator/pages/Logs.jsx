import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Activity,
  LogIn,
  MessageSquare,
  Flag,
  Search,
  X,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import moment from "moment";
import {
  fetchAuditLogs,
  fetchLoginEvents,
  fetchChatLogs,
  fetchChatLog,
  clearSelectedChat,
} from "../../redux/slices/adminLogSlice";
import AdminTable, { AdminTableRow, AdminTableCell } from "../components/AdminTable";
import LoadingSkeleton from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import Pagination from "../components/Pagination";
import { C } from "../../theme/palette";
import { auditAction, auditOutcome, LOGIN_REASONS, deviceLabel, ipLabel } from "../utils/logLabels";
import { useDebouncedSearch } from "../utils/useDebouncedSearch";

const PAGE_SIZE = 25;

const TABS = [
  { key: "audit", label: "Audit", icon: Activity },
  { key: "logins", label: "Logins", icon: LogIn },
  { key: "chats", label: "Chats", icon: MessageSquare },
];

const Logs = () => {
  const dispatch = useDispatch();
  const { audit, logins, chats, selectedChat, selectedUser, chatLoading } = useSelector(
    (s) => s.adminLog
  );

  const [tab, setTab] = useState("audit");
  const [loginFilter, setLoginFilter] = useState("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const {
    input: searchInput,
    setInput: setSearchInput,
    search,
    reset: resetSearch,
  } = useDebouncedSearch(() => setPage(1));
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const offset = (page - 1) * PAGE_SIZE;
    if (tab === "audit") {
      dispatch(fetchAuditLogs({ search, limit: PAGE_SIZE, offset }));
    } else if (tab === "logins") {
      dispatch(fetchLoginEvents({ email: search, success: loginFilter, limit: PAGE_SIZE, offset }));
    } else if (tab === "chats") {
      dispatch(fetchChatLogs({ search, flaggedOnly, limit: PAGE_SIZE, offset }));
    }
  }, [dispatch, tab, search, loginFilter, flaggedOnly, page]);


  const openChat = (id) => {
    setChatOpen(true);
    dispatch(fetchChatLog(id));
  };
  const closeChat = () => {
    setChatOpen(false);
    dispatch(clearSelectedChat());
  };

  const renderAudit = () => (
    <AdminTable
      columns={[
        { key: "when", label: "When" },
        { key: "actor", label: "Who" },
        { key: "action", label: "What they did" },
        { key: "status", label: "Result" },
      ]}
    >
      {audit.loading ? (
        <LoadingSkeleton cols={5} />
      ) : audit.items.length === 0 ? (
        <tbody>
          <tr><td colSpan={5}>
            <EmptyState icon={Activity} title="No audit entries" description="Admin actions will appear here." />
          </td></tr>
        </tbody>
      ) : (
        <tbody>
          {audit.items.map((a) => (
            <AdminTableRow key={a._id}>
              <AdminTableCell>
                <span className="text-xs" style={{ color: C.muted }}>
                  {moment(a.createdAt).format("MMM D, HH:mm:ss")}
                </span>
              </AdminTableCell>
              <AdminTableCell>
                <span style={{ color: C.text }}>{a.actorEmail}</span>
              </AdminTableCell>
              <AdminTableCell>
                <span
                  className="text-sm"
                  style={{ color: C.text }}
                  title={`${a.method} ${a.path}${a.targetId ? ` · ${a.targetType}/${a.targetId}` : ""}`}
                >
                  {auditAction(a.method, a.path)}
                </span>
              </AdminTableCell>
              <AdminTableCell>
                <span
                  className="px-2 py-0.5 text-xs rounded-full border font-semibold"
                  style={{
                    backgroundColor: a.statusCode < 300 ? C.successBg : C.dangerBg,
                    borderColor: a.statusCode < 300 ? C.successBorder : C.dangerBorder,
                    color: a.statusCode < 300 ? C.success : C.danger,
                  }}
                >
                  {auditOutcome(a.statusCode)}
                </span>
              </AdminTableCell>
            </AdminTableRow>
          ))}
        </tbody>
      )}
    </AdminTable>
  );

  const renderLogins = () => (
    <AdminTable
      columns={[
        { key: "when", label: "When" },
        { key: "email", label: "Email" },
        { key: "status", label: "Status" },
        { key: "reason", label: "Reason" },
        { key: "ip", label: "Device" },
      ]}
    >
      {logins.loading ? (
        <LoadingSkeleton cols={5} />
      ) : logins.items.length === 0 ? (
        <tbody>
          <tr><td colSpan={5}>
            <EmptyState icon={LogIn} title="No login events" description="Login attempts will appear here." />
          </td></tr>
        </tbody>
      ) : (
        <tbody>
          {logins.items.map((l) => (
            <AdminTableRow key={l._id}>
              <AdminTableCell>
                <span className="text-xs" style={{ color: C.muted }}>
                  {moment(l.createdAt).format("MMM D, HH:mm:ss")}
                </span>
              </AdminTableCell>
              <AdminTableCell>
                <span style={{ color: C.text }}>{l.email}</span>
              </AdminTableCell>
              <AdminTableCell>
                {l.success ? (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border font-semibold"
                    style={{ backgroundColor: C.successBg, borderColor: C.successBorder, color: C.success }}
                  >
                    <CheckCircle2 className="w-3 h-3" /> Success
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border font-semibold"
                    style={{ backgroundColor: C.dangerBg, borderColor: C.dangerBorder, color: C.danger }}
                  >
                    <XCircle className="w-3 h-3" /> Failed
                  </span>
                )}
              </AdminTableCell>
              <AdminTableCell>
                <span className="text-xs" style={{ color: C.muted }} title={l.reason || undefined}>
                  {l.reason ? LOGIN_REASONS[l.reason] || l.reason : "—"}
                </span>
              </AdminTableCell>
              <AdminTableCell>
                <span className="text-xs" style={{ color: C.text }} title={l.userAgent || undefined}>
                  {deviceLabel(l.userAgent) || "—"}
                </span>
                {l.ip && (
                  <p className="text-xs" style={{ color: C.muted }}>
                    {ipLabel(l.ip)}
                  </p>
                )}
              </AdminTableCell>
            </AdminTableRow>
          ))}
        </tbody>
      )}
    </AdminTable>
  );

  const renderChats = () => (
    <AdminTable
      columns={[
        { key: "student", label: "Student" },
        { key: "title", label: "Chat" },
        { key: "messages", label: "Msgs" },
        { key: "preview", label: "Last message" },
        { key: "updated", label: "Updated" },
      ]}
    >
      {chats.loading ? (
        <LoadingSkeleton cols={5} />
      ) : chats.items.length === 0 ? (
        <tbody>
          <tr><td colSpan={5}>
            <EmptyState icon={MessageSquare} title="No chats" description="No conversations match these filters." />
          </td></tr>
        </tbody>
      ) : (
        <tbody>
          {chats.items.map((c) => (
            <AdminTableRow key={c._id} onClick={() => openChat(c._id)}>
              <AdminTableCell>
                <span style={{ color: C.text }}>{c.userName}</span>
              </AdminTableCell>
              <AdminTableCell>
                <span className="font-medium" style={{ color: C.text }}>{c.name}</span>
              </AdminTableCell>
              <AdminTableCell>
                <span className="text-xs" style={{ color: C.muted }}>{c.messageCount}</span>
              </AdminTableCell>
              <AdminTableCell>
                <p className="text-xs line-clamp-1 max-w-[280px]" style={{ color: C.muted }}>
                  {c.lastMessage || "—"}
                </p>
              </AdminTableCell>
              <AdminTableCell>
                <span className="text-xs" style={{ color: C.muted }}>{moment(c.updatedAt).fromNow()}</span>
              </AdminTableCell>
            </AdminTableRow>
          ))}
        </tbody>
      )}
    </AdminTable>
  );

  const totalForTab = tab === "audit" ? audit.total : tab === "logins" ? logins.total : chats.total;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => {
                // One batched update: the new tab's first fetch already has
                // page 1 and no search carried over from the previous tab.
                setTab(t.key);
                setPage(1);
                resetSearch();
              }}
              className={`px-3 py-2 text-sm font-semibold rounded-control border flex items-center gap-2 transition-colors focus-ring ${active ? "" : "hover:bg-nav-hover!"}`}
              style={{
                backgroundColor: active ? C.primary : C.surface,
                color: active ? C.onPrimary : C.label,
                borderColor: active ? C.primary : C.borderStrong,
              }}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4" style={{ color: C.placeholder }} />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              tab === "audit"
                ? "Filter by area, e.g. listings, staff, questions…"
                : tab === "logins"
                ? "Filter by email..."
                : "Filter by student name or email..."
            }
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-control border bg-input-bg border-input-border text-text focus:outline-none focus:border-primary focus-ring"
          />
        </div>
        {tab === "logins" && (
          <select
            value={loginFilter}
            onChange={(e) => {
              setLoginFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2.5 text-sm rounded-control border bg-input-bg border-input-border text-text focus:outline-none focus:border-primary focus-ring"
          >
            <option value="">All</option>
            <option value="true">Success only</option>
            <option value="false">Failed only</option>
          </select>
        )}
        {tab === "chats" && (
          <label className="flex items-center gap-2 text-sm" style={{ color: C.text }}>
            <input
              type="checkbox"
              className="accent-primary"
              checked={flaggedOnly}
              onChange={(e) => {
                setFlaggedOnly(e.target.checked);
                setPage(1);
              }}
            />
            <Flag className="w-3 h-3" style={{ color: C.warning }} />
            Flagged students only
          </label>
        )}
      </div>

      {tab === "audit" && renderAudit()}
      {tab === "logins" && renderLogins()}
      {tab === "chats" && renderChats()}

      <Pagination page={page} pageSize={PAGE_SIZE} total={totalForTab} onChange={setPage} />

      {chatOpen && (
        <div className="fixed inset-0 z-50 flex" onClick={closeChat}>
          <div className="flex-1" style={{ backgroundColor: C.overlay }} />
          <aside
            className="w-full sm:w-[560px] h-full overflow-y-auto border-l"
            style={{ backgroundColor: C.surface, borderColor: C.border, boxShadow: C.shadowLg }}
            onClick={(e) => e.stopPropagation()}
          >
            <header
              className="px-5 py-4 border-b flex items-center justify-between sticky top-0 z-10"
              style={{ borderColor: C.border, backgroundColor: C.surface }}
            >
              <h2 className="text-lg font-bold" style={{ color: C.heading }}>
                Conversation
              </h2>
              <button onClick={closeChat} className="p-1 rounded-lg transition-colors hover:bg-nav-hover focus-ring" style={{ color: C.label }} aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </header>
            <div className="p-5 space-y-3">
              {chatLoading && <p className="text-sm" style={{ color: C.muted }}>Loading...</p>}
              {selectedUser && (
                <div className="p-3 rounded-control border" style={{ borderColor: C.border, backgroundColor: C.surfaceMuted }}>
                  <p className="text-sm font-medium flex items-center gap-2" style={{ color: C.text }}>
                    {selectedUser.name}
                    {selectedUser.flags?.length > 0 && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border font-semibold"
                        style={{ backgroundColor: C.warningBg, borderColor: C.warningBorder, color: C.warning }}
                      >
                        <Flag className="w-3 h-3" /> {selectedUser.flags.length} flag(s)
                      </span>
                    )}
                  </p>
                  <p className="text-xs" style={{ color: C.muted }}>{selectedUser.email}</p>
                </div>
              )}
              {(selectedChat?.messages || []).map((m, idx) => {
                const isUser = m.role === "user";
                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-control border text-sm ${isUser ? "bg-surface-muted" : "bg-ai-bubble"}`}
                    style={{ borderColor: C.border }}
                  >
                    <div className="flex items-center justify-between mb-1 text-xs" style={{ color: C.muted }}>
                      <span className="font-semibold">{isUser ? "Student" : "Bot"}</span>
                      <span>{m.timestamp ? moment(m.timestamp).format("MMM D HH:mm:ss") : ""}</span>
                    </div>
                    <p style={{ color: C.text }}>{m.content}</p>
                  </div>
                );
              })}
              {selectedChat && (!selectedChat.messages || selectedChat.messages.length === 0) && (
                <p className="text-sm" style={{ color: C.muted }}>This conversation is empty.</p>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export default Logs;
