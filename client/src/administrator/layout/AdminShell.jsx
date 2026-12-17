import React, { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Shield } from "lucide-react";
import PageFallback from "../../components/PageFallback";
import { ADMIN_PAGES } from "../adminPages";

const AdminShell = () => {
  const location = useLocation();

  const page = ADMIN_PAGES.find((p) => location.pathname.startsWith(p.to));
  const Icon = page?.Icon || Shield;

  return (
    <div className="h-full overflow-y-auto bg-bg">
      <header className="px-4 md:px-6 h-[72px] border-b border-border bg-surface/90 backdrop-blur sticky top-0 z-10 flex items-center">
        <div className="flex-1 flex items-center justify-between gap-4 min-w-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="hero-gradient w-10 h-10 shrink-0 rounded-card text-on-hero flex items-center justify-center shadow-card">
              <Icon className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold tracking-tight text-heading leading-tight">{page?.label || "Admin"}</h1>
              {page?.description && <p className="text-sm text-muted truncate">{page.description}</p>}
            </div>
          </div>
        </div>
      </header>
      <main className="p-4 md:p-6">
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
};

export default AdminShell;
