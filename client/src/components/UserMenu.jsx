import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronUp, LogOut, Moon, Sun, UserRound } from "lucide-react";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:3000";

export const Avatar = ({ user, size = 36 }) => (
  <span
    className="shrink-0 rounded-full flex items-center justify-center overflow-hidden bg-primary"
    style={{ width: size, height: size }}
  >
    {user?.profilePicture ? (
      <img src={`${SERVER_URL}${user.profilePicture}`} alt="" className="w-full h-full object-cover" />
    ) : (
      <span className="text-on-primary font-semibold text-sm">{user?.name?.charAt(0)?.toUpperCase() || "U"}</span>
    )}
  </span>
);

// The signed-in person with a small menu: profile, the dark-mode switch and
// sign out. `placement` "up" (bottom of the sidebar, shows name + subtitle)
// or "down" (a top bar: avatar only, menu opens below, right-aligned).
const UserMenu = ({ user, subtitle, isDark, onToggleDark, onLogout, placement = "up" }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const location = useLocation();
  const down = placement === "down";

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
    <div ref={rootRef} className={down ? "relative" : "relative p-2 border-t border-sidebar-border"}>
      {open && (
        <div
          className={`absolute p-1.5 rounded-card border border-border bg-surface shadow-panel z-30 ${
            down ? "right-0 top-full mt-2 w-60" : "left-2 right-2 bottom-full mb-1"
          }`}
        >
          {down && (
            <div className="px-2.5 pt-1.5 pb-2 mb-1 border-b border-border">
              <p className="text-sm font-semibold text-heading truncate">{user?.name || "User"}</p>
              <p className="text-xs text-muted truncate">{subtitle}</p>
            </div>
          )}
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
        className={`flex items-center gap-2.5 rounded-control transition-colors focus-ring ${
          down ? "p-1" : "w-full p-1.5"
        } ${open ? "bg-nav-hover" : "hover:bg-nav-hover"}`}
      >
        <Avatar user={user} size={down ? 32 : 36} />
        {!down && (
          <span className="flex-1 min-w-0 text-left">
            <span className="block text-sm font-semibold truncate text-heading">{user?.name || "User"}</span>
            <span className="block text-xs truncate text-muted">{subtitle}</span>
          </span>
        )}
        <ChevronUp className={`w-4 h-4 text-label transition-transform ${open === down ? "" : "rotate-180"}`} aria-hidden="true" />
      </button>
    </div>
  );
};

export default UserMenu;
