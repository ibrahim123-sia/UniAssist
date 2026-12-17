import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

// The top of every signed-in page: an icon in the theme gradient, the title,
// one line on what the page is for, and the page's main actions on the right.
// `back` = { to, label } adds a "← label" link above.
const PageHeader = ({ icon: Icon, title, description, actions, back, children }) => (
  <header className="motion-fade-up mb-6">
    {back && (
      <Link
        to={back.to}
        className="inline-flex items-center gap-1.5 mb-4 -ml-1 px-1 py-0.5 text-sm font-medium text-muted hover:text-heading rounded-control focus-ring"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {back.label}
      </Link>
    )}
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3.5 min-w-[16rem] flex-1">
        {Icon && (
          <span className="hero-gradient w-11 h-11 shrink-0 rounded-card text-on-hero flex items-center justify-center shadow-card">
            <Icon className="w-5 h-5" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-heading">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted max-w-2xl">{description}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  </header>
);

// The main action button in a page header.
export const headerButton =
  "lift inline-flex items-center gap-2 h-10 px-4 rounded-control font-bold text-sm bg-primary text-on-primary hover:bg-primary-hover shadow-card focus-ring disabled:bg-disabled-bg disabled:text-disabled-text disabled:shadow-none";

export default PageHeader;
