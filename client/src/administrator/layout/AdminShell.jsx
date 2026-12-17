import React, { Suspense } from "react";
import { Outlet, useLocation, Link } from "react-router-dom";
import { C, alpha } from "../../theme/palette";
import PageFallback from "../../components/PageFallback";
import ThemeMenu from "../../components/ThemeMenu";

const TITLES = {
  "/admin/dashboard": { title: "Dashboard", subtitle: "Overview of the entire portal" },
  "/admin/users": { title: "Users", subtitle: "Manage student accounts" },
  "/admin/staff": { title: "Staff", subtitle: "Create and manage department staff" },
  "/admin/departments": { title: "Departments", subtitle: "Manage university departments" },
  "/admin/query": { title: "Query", subtitle: "Cross-department issue analytics" },
  "/admin/data": { title: "Data", subtitle: "Manage chatbot knowledge base" },
  "/admin/listings": { title: "Listings", subtitle: "Jobs, scholarships and events shown to students" },
  "/admin/questions": { title: "Questions", subtitle: "Questions the chatbot couldn't answer" },
  "/admin/logs": { title: "Logs & Activity", subtitle: "Audit, login, and chat activity" },
  "/admin/health": { title: "System Health", subtitle: "Status of the server, database, AI service, email and data sources" },
  "/admin/settings": { title: "Settings", subtitle: "University email used for OTPs and notifications" },
};

const AdminShell = () => {
  const location = useLocation();

  const matchKey = Object.keys(TITLES).find((k) => location.pathname.startsWith(k));
  const meta = (matchKey && TITLES[matchKey]) || { title: "Admin", subtitle: "" };

  return (
    <div className="h-full overflow-y-auto" style={{ backgroundColor: C.bg }}>
      <header
        className="px-6 py-5 border-b sticky top-0 z-10 backdrop-blur"
        style={{ borderColor: C.border, backgroundColor: alpha(C.surface, 90) }}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold" style={{ color: C.heading }}>
              {meta.title}
            </h1>
            {meta.subtitle && (
              <p className="text-sm" style={{ color: C.muted }}>
                {meta.subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <Link
              to="/admin/dashboard"
              className="text-xs font-semibold hidden md:inline hover:underline"
              style={{ color: C.link }}
            >
              Admin Console
            </Link>
            <ThemeMenu />
          </div>
        </div>
      </header>
      <main className="p-6">
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
};

export default AdminShell;
