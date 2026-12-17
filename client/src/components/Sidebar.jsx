import React, { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import axios from "../utils/axios";
import {
  createNewChat,
  deleteChat,
  renameChat,
  setSelectedChat,
  MAX_CHAT_NAME,
} from "../redux/slices/chatSlice";
import { setTheme } from "../redux/slices/themeSlice";
import { logoutUser } from "../redux/slices/authSlice";
import { Link } from "react-router-dom";
import {
  MessageSquare,
  Plus,
  Search,
  Trash2,
  Calendar,
  LogOut,
  X,
  Moon,
  Sun,
  Briefcase,
  AlertCircle,
  Inbox,
  LayoutDashboard,
  Users as UsersIcon,
  UserPlus,
  Building2,
  HelpCircle,
  Database,
  Activity,
  GraduationCap,
  MessageCircleQuestion,
  HeartPulse,
  Pencil,
  Settings as SettingsIcon,
  Target,
  ClipboardList,
  ChevronUp,
  UserRound,
} from "lucide-react";
import toast from "react-hot-toast";
import moment from "moment";
import { useNavigate, useLocation } from "react-router-dom";
import NotificationBell from "./NotificationBell";
import ConfirmDialog from "../administrator/components/ConfirmDialog";
import BrandMark from "./BrandMark";

// Student pages, in two labelled groups.
const STUDENT_LINKS = [
  { section: "Support" },
  { to: "/issues", Icon: AlertCircle, label: "My issues" },
  { section: "Career" },
  { to: "/jobs", Icon: Briefcase, label: "Jobs" },
  { to: "/scholarships", Icon: GraduationCap, label: "Scholarships" },
  { to: "/events", Icon: Calendar, label: "Events" },
  { to: "/applications", Icon: ClipboardList, label: "My applications" },
  { to: "/career-profile", Icon: Target, label: "Career profile" },
];

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3000";

// The signed-in person at the bottom of the sidebar. Opens a small menu
// upwards with the profile, the dark-mode switch and sign out.
const UserMenu = ({ user, subtitle, isDark, onToggleDark, onLogout }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "w-full flex items-center gap-3 h-9 px-2.5 rounded-control text-sm text-text hover:bg-nav-hover transition-colors focus-ring";
  return (
    <div ref={rootRef} className="relative p-2 border-t border-sidebar-border">
      {open && (
        <div className="absolute left-2 right-2 bottom-full mb-1 p-1.5 rounded-card border border-border bg-surface shadow-panel z-10">
          <Link to="/profile" className={item}>
            <UserRound className="w-4 h-4 text-label" aria-hidden="true" />
            Profile
          </Link>
          <button type="button" role="switch" aria-checked={isDark} onClick={onToggleDark} className={item}>
            {isDark ? <Moon className="w-4 h-4 text-label" aria-hidden="true" /> : <Sun className="w-4 h-4 text-label" aria-hidden="true" />}
            <span className="flex-1 text-left">Dark mode</span>
            <span className={`relative w-9 h-5 rounded-full transition-colors ${isDark ? "bg-primary" : "bg-border-strong"}`} aria-hidden="true">
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${isDark ? "translate-x-4" : ""}`} />
            </span>
          </button>
          <div className="my-1 border-t border-border" aria-hidden="true" />
          <button type="button" onClick={onLogout} className={`${item} hover:!text-danger`}>
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Log out
          </button>
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Account menu for ${user?.name || "you"}`}
        className={`w-full flex items-center gap-2.5 p-1.5 rounded-control transition-colors focus-ring ${open ? "bg-nav-hover" : "hover:bg-nav-hover"}`}
      >
        <span className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center overflow-hidden bg-primary">
          {user?.profilePicture ? (
            <img src={`${SERVER_URL}${user.profilePicture}`} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-on-primary font-semibold text-sm">{user?.name?.charAt(0)?.toUpperCase() || "U"}</span>
          )}
        </span>
        <span className="flex-1 min-w-0 text-left">
          <span className="block text-sm font-semibold truncate text-heading">{user?.name || "User"}</span>
          <span className="block text-xs truncate text-muted">{subtitle}</span>
        </span>
        <ChevronUp className={`w-4 h-4 text-label transition-transform ${open ? "" : "rotate-180"}`} aria-hidden="true" />
      </button>
    </div>
  );
};

// Sidebar title: the server auto-names a chat after its first question (or
// the student renamed it); fall back to the first message for old chats.
const chatTitle = (chat) =>
  (chat.name && chat.name !== "New Chat" ? chat.name : chat.messages?.[0]?.content?.slice(0, 30)) ||
  chat.name ||
  "New Chat";

const Sidebar = ({ isMenuOpen, setIsMenuOpen }) => {
  const dispatch = useDispatch();
  const chats = useSelector((s) => s.chat.chats);
  const selectedChat = useSelector((s) => s.chat.selectedChat);
  const theme = useSelector((s) => s.theme.theme);
  const user = useSelector((s) => s.auth.user);
  const token = useSelector((s) => s.auth.token);

  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const sidebarRef = useRef(null);
  const [loadingChatId, setLoadingChatId] = useState(null);
  const creatingChat = useSelector((s) => s.chat.creatingChat);
  // Only the most recent chat click may apply its response, so a slow
  // earlier one can't switch the view back to another chat.
  const openSeqRef = useRef(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  // Inline rename: { id, value, original } while editing a chat title.
  const [renaming, setRenaming] = useState(null);
  const isDark = theme === "dark";

  const isStudent = user?.role === "student" || !user?.role;
  const isStaff = user?.role === "staff";
  const isAdmin = user?.role === "admin";

  // Close sidebar when clicking outside on mobile
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        isMenuOpen &&
        sidebarRef.current &&
        !sidebarRef.current.contains(event.target) &&
        window.innerWidth < 768
      ) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isMenuOpen, setIsMenuOpen]);

  // Close the mobile drawer on navigation (a no-op when it's already closed).
  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsMenuOpen(false);
    }
  }, [location.pathname, setIsMenuOpen]);

  useEffect(() => {
    const handleEscapeKey = (event) => {
      if (event.key === "Escape" && isMenuOpen && window.innerWidth < 768) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleEscapeKey);
    return () => {
      document.removeEventListener("keydown", handleEscapeKey);
    };
  }, [isMenuOpen, setIsMenuOpen]);

  const handleLogout = async () => {
    await dispatch(logoutUser());
    toast.success("Logged out successfully");
    navigate("/login");
  };

  const handleChatClick = async (chat) => {
    const id = chat._id || chat.id;
    const seq = ++openSeqRef.current;
    try {
      setLoadingChatId(id);
      navigate("/chat");

      const { data } = await axios.get(`/api/chat/${id}`, {
        headers: { Authorization: token },
      });
      if (seq !== openSeqRef.current) return;

      if (data.success) {
        dispatch(setSelectedChat(data.chat));
      } else {
        toast.error("Failed to load chat messages");
        dispatch(setSelectedChat(chat));
      }
    } catch (error) {
      if (seq !== openSeqRef.current) return;
      console.error("Error loading chat:", error);
      toast.error("Failed to load chat");
      dispatch(setSelectedChat(chat));
    } finally {
      if (seq === openSeqRef.current) {
        setLoadingChatId(null);
        if (window.innerWidth < 768) {
          setIsMenuOpen(false);
        }
      }
    }
  };

  const handleDeleteChat = async () => {
    const chatId = confirmDeleteId;
    if (!chatId) return;
    setDeleting(true);
    try {
      const result = await dispatch(deleteChat({ chatId })).unwrap();
      if (result.success) {
        // deleteChat already refetched the list, which re-selects a
        // surviving chat if the deleted one was open.
        toast.success("Chat deleted");
        setConfirmDeleteId(null);
      } else {
        toast.error(result.message || "Failed to delete chat");
      }
    } catch (error) {
      toast.error(error.message || "Failed to delete chat");
    } finally {
      setDeleting(false);
    }
  };

  const handleNewChat = async () => {
    if (creatingChat) return;
    const action = await dispatch(createNewChat());
    // Skipped by the thunk's guard: a create is already in flight.
    if (action.meta?.condition) return;
    const result = action.payload;
    if (result?.success) {
      navigate("/chat");
    } else {
      toast.error(result?.message || "Failed to create new chat");
    }
  };

  const startRename = (e, chat) => {
    e.stopPropagation();
    const title = chatTitle(chat);
    setRenaming({ id: chat._id, value: title, original: title });
  };

  const commitRename = async () => {
    if (!renaming) return;
    const { id, value, original } = renaming;
    setRenaming(null);
    const name = value.trim().slice(0, MAX_CHAT_NAME);
    if (!name || name === original) return;
    const result = await dispatch(renameChat({ chatId: id, name })).unwrap();
    if (!result.success) toast.error(result.message || "Failed to rename chat");
  };

  const NavLink = ({ to, icon, label }) => {
    const active = location.pathname === to || location.pathname.startsWith(to + "/");
    return (
      <Link
        to={to}
        aria-current={active ? "page" : undefined}
        // The green pill behind the active link is .nav-slide::before (index.css),
        // so it slides from link to link.
        className={`w-full flex items-center gap-3 px-2.5 h-9 [@media(max-height:720px)]:h-8 rounded-control transition-colors duration-300 text-sm focus-ring ${
          active ? "text-sidebar-active-text font-semibold" : "text-text font-medium hover:bg-nav-hover"
        }`}
      >
        <span className={active ? "text-sidebar-active-text" : "text-label"}>{icon}</span>
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <>
      {/* Mobile Overlay */}
      {isMenuOpen && window.innerWidth < 768 && (
        <div
          className="fixed inset-0 z-40 transition-opacity duration-300 bg-overlay"
          onClick={() => setIsMenuOpen(false)}
        ></div>
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        className={`flex flex-col h-screen w-64 z-50 border-r transition-all duration-300 fixed md:relative bg-sidebar-bg border-sidebar-border text-text
        ${isMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
      >
        {/* Brand + notifications (+ close on phones) */}
        <div className="px-3 h-16 shrink-0 border-b border-sidebar-border flex items-center gap-2">
          <Link
            to={isStaff ? "/staff/dashboard" : isAdmin ? "/admin/dashboard" : "/chat"}
            className="flex items-center gap-2.5 flex-1 min-w-0 rounded-control focus-ring"
          >
            <BrandMark />
            <div className="min-w-0">
              <p className="text-[19px] font-extrabold leading-tight text-heading">UniAssist</p>
              <p className="text-[11px] text-muted truncate max-md:hidden">MAJU Student Assistant</p>
            </div>
          </Link>
          <NotificationBell />
          <button
            onClick={() => setIsMenuOpen(false)}
            className="md:hidden p-2 rounded-control transition-colors text-label hover:bg-nav-hover focus-ring"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Student: start a chat */}
        {isStudent && (
          <div className="px-3 pt-3 pb-2">
            <button
              onClick={handleNewChat}
              disabled={creatingChat}
              aria-busy={creatingChat}
              className="lift w-full h-10 bg-primary hover:bg-primary-hover text-on-primary font-bold rounded-control flex items-center justify-center gap-2 text-sm cursor-pointer shadow-card focus-ring disabled:bg-disabled-bg disabled:text-disabled-text disabled:cursor-wait disabled:shadow-none"
            >
              <Plus className="w-4 h-4" />
              New chat
            </button>
          </div>
        )}

        {/* Student: pages */}
        {isStudent && (
          <nav aria-label="Student pages" className="nav-slide px-2 pb-2 space-y-0.5">
            {STUDENT_LINKS.map((link) =>
              link.section ? (
                <p
                  key={link.section}
                  className="px-2.5 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted [@media(max-height:720px)]:pt-1.5"
                >
                  {link.section}
                </p>
              ) : (
                <NavLink key={link.to} to={link.to} icon={<link.Icon className="w-4 h-4" />} label={link.label} />
              )
            )}
          </nav>
        )}

        {/* Student: chats (takes the rest of the height) */}
        {isStudent && (
          <div className="flex-1 min-h-0 flex flex-col border-t border-sidebar-border">
            <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Chats</h2>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  setSearch("");
                }}
                aria-expanded={searchOpen}
                aria-label={searchOpen ? "Close chat search" : "Search chats"}
                title="Search chats"
                className="w-7 h-7 -mr-1 rounded-control flex items-center justify-center text-label hover:bg-nav-hover focus-ring"
              >
                {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>
            </div>
            {searchOpen && (
              <div className="px-3 pb-2">
                <input
                  type="search"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search chats"
                  placeholder="Search chats"
                  className="w-full h-9 px-3 text-sm rounded-control border bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
                />
              </div>
            )}
            <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-0.5">
              {chats
                .filter(
                  (chat) =>
                    chat.messages?.[0]?.content
                      ?.toLowerCase()
                      .includes(search.toLowerCase()) ||
                    chat.name?.toLowerCase().includes(search.toLowerCase())
                )
                .map((chat) => {
                  const isSelected = selectedChat?._id === chat._id;
                  const isLoading = loadingChatId === chat._id;

                  return (
                    <div
                      key={chat._id || chat.id}
                      onClick={() => handleChatClick(chat)}
                      title={chat.updatedAt ? `Last active ${moment(chat.updatedAt).fromNow()}` : undefined}
                      className={`group flex items-center justify-between gap-1 px-2.5 h-9 rounded-control cursor-pointer transition-colors ${
                        isSelected ? "bg-nav-active-bg" : "hover:bg-nav-hover"
                      }`}
                      style={{ opacity: isLoading ? 0.5 : 1 }}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          {renaming?.id === chat._id ? (
                            <input
                              autoFocus
                              value={renaming.value}
                              maxLength={MAX_CHAT_NAME}
                              aria-label="Chat name"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setRenaming((r) => r && { ...r, value: e.target.value })}
                              onBlur={commitRename}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === "Enter") e.currentTarget.blur();
                                else if (e.key === "Escape") setRenaming(null);
                              }}
                              className="flex-1 min-w-0 text-sm px-1 py-0.5 rounded border bg-input-bg border-input-border text-text focus:border-primary focus:outline-none"
                            />
                          ) : (
                            <p
                              className={`text-sm truncate ${isSelected ? "text-nav-active-text font-semibold" : "text-text"}`}
                            >
                              {chatTitle(chat)}
                            </p>
                          )}
                          {isLoading && (
                            <div
                              className="ml-2 w-3 h-3 border-2 rounded-full animate-spin shrink-0 border-border border-t-primary"
                            ></div>
                          )}
                        </div>
                      </div>

                      {renaming?.id !== chat._id && (
                        <div className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => startRename(e, chat)}
                            className="p-1 rounded text-muted hover:text-text focus-ring"
                            aria-label="Rename chat"
                            title="Rename"
                            disabled={isLoading}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(chat._id || chat.id);
                            }}
                            className="p-1 rounded text-muted hover:text-danger focus-ring"
                            aria-label="Delete chat"
                            title="Delete"
                            disabled={isLoading}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

              {chats.length === 0 && <p className="px-2.5 py-4 text-sm text-muted">No chats yet.</p>}
            </div>
          </div>
        )}

        {/* Staff: pages */}
        {isStaff && (
          <nav aria-label="Staff pages" className="nav-slide flex-1 px-2 pt-3 space-y-0.5">
            <NavLink to="/staff/dashboard" icon={<LayoutDashboard className="w-4 h-4" />} label="Dashboard" />
            <NavLink to="/staff/issues" icon={<Inbox className="w-4 h-4" />} label="Department Inbox" />
          </nav>
        )}

        {/* Admin: pages */}
        {isAdmin && (
          <nav aria-label="Admin pages" className="nav-slide flex-1 min-h-0 overflow-y-auto px-2 pt-3 pb-2 space-y-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide px-2.5 mb-1.5 text-muted">Admin Console</h2>
            <NavLink to="/admin/dashboard" icon={<LayoutDashboard className="w-4 h-4" />} label="Dashboard" />
            <NavLink to="/admin/users" icon={<UsersIcon className="w-4 h-4" />} label="Users" />
            <NavLink to="/admin/staff" icon={<UserPlus className="w-4 h-4" />} label="Staff" />
            <NavLink to="/admin/departments" icon={<Building2 className="w-4 h-4" />} label="Departments" />
            <NavLink to="/admin/query" icon={<HelpCircle className="w-4 h-4" />} label="Query" />
            <NavLink to="/admin/questions" icon={<MessageCircleQuestion className="w-4 h-4" />} label="Questions" />
            <NavLink to="/admin/listings" icon={<Briefcase className="w-4 h-4" />} label="Listings" />
            <NavLink to="/admin/data" icon={<Database className="w-4 h-4" />} label="Data" />
            <NavLink to="/admin/logs" icon={<Activity className="w-4 h-4" />} label="Logs & Activity" />
            <NavLink to="/admin/health" icon={<HeartPulse className="w-4 h-4" />} label="System Health" />
            <NavLink to="/admin/settings" icon={<SettingsIcon className="w-4 h-4" />} label="Settings" />
          </nav>
        )}

        <UserMenu
          user={user}
          subtitle={isStaff ? user?.staffTitle || "Staff" : isAdmin ? "Administrator" : user?.email || "Student"}
          isDark={isDark}
          onToggleDark={() => dispatch(setTheme(isDark ? "light" : "dark"))}
          onLogout={handleLogout}
        />
      </aside>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onClose={() => !deleting && setConfirmDeleteId(null)}
        onConfirm={handleDeleteChat}
        title="Delete chat?"
        message="This conversation and its messages will be permanently deleted."
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
    </>
  );
};

export default Sidebar;
