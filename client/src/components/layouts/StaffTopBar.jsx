import React, { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Inbox, LayoutDashboard } from "lucide-react";
import toast from "react-hot-toast";
import BrandMark from "../BrandMark";
import NotificationBell from "../NotificationBell";
import UserMenu from "../UserMenu";
import { setTheme } from "../../redux/slices/themeSlice";
import { logoutUser } from "../../redux/slices/authSlice";
import { fetchDeptStats } from "../../redux/slices/issueSlice";

// Staff only have two pages, so they get a top bar instead of a sidebar:
// brand, the two pages (the green highlight slides between them), and on the
// right notifications and the account menu. Inbox shows the open-issue count.
const StaffTopBar = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((s) => s.auth.user);
  const isDark = useSelector((s) => s.theme.theme) === "dark";
  const stats = useSelector((s) => s.issue.deptStats);

  useEffect(() => {
    dispatch(fetchDeptStats());
    const id = setInterval(() => {
      if (document.visibilityState === "visible") dispatch(fetchDeptStats());
    }, 60000);
    return () => clearInterval(id);
  }, [dispatch]);

  const open = stats ? (stats.byStatus?.Pending || 0) + (stats.byStatus?.["In Progress"] || 0) : null;
  const tabs = [
    { to: "/staff/dashboard", Icon: LayoutDashboard, label: "Dashboard" },
    { to: "/staff/issues", Icon: Inbox, label: "Inbox", count: open },
  ];

  const logout = async () => {
    await dispatch(logoutUser());
    toast.success("Logged out successfully");
    navigate("/login");
  };

  return (
    <header className="shrink-0 h-16 px-3 sm:px-6 flex items-center gap-2 sm:gap-6 border-b border-border bg-surface">
      <Link to="/staff/dashboard" className="flex items-center gap-2.5 rounded-control focus-ring shrink-0">
        <BrandMark size={34} />
        <span className="hidden md:block">
          <span className="block text-[17px] font-extrabold leading-tight text-heading">UniAssist</span>
          <span className="block text-[11px] text-muted">Staff</span>
        </span>
      </Link>

      <nav aria-label="Staff pages" className="nav-slide flex items-center gap-1">
        {tabs.map((tab) => {
          const active = location.pathname === tab.to || location.pathname.startsWith(tab.to + "/");
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? "page" : undefined}
              aria-label={tab.count != null ? `${tab.label}, ${tab.count} open` : tab.label}
              className={`inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-control text-sm transition-colors duration-300 focus-ring ${
                active ? "text-sidebar-active-text font-semibold" : "text-text font-medium hover:bg-nav-hover"
              }`}
            >
              <tab.Icon className={`w-4 h-4 ${active ? "" : "text-label"}`} aria-hidden="true" />
              <span className="hidden sm:inline">{tab.label}</span>
              {tab.count != null && (
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                    active ? "bg-white/20" : "bg-surface-muted text-muted"
                  }`}
                  aria-hidden="true"
                >
                  {tab.count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <NotificationBell align="right" />
        <UserMenu
          placement="down"
          user={user}
          subtitle={user?.staffTitle || "Staff"}
          isDark={isDark}
          onToggleDark={() => dispatch(setTheme(isDark ? "light" : "dark"))}
          onLogout={logout}
        />
      </div>
    </header>
  );
};

export default StaffTopBar;
