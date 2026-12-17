import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// One labelled input for the auth forms. `password` adds a show/hide button;
// `className` is added to the input's classes; every other prop goes to the
// <input> (id, type, autoComplete, ...).
const inputClass =
  "w-full h-11 rounded-control border border-input-border bg-input-bg text-text text-[15px] placeholder:text-placeholder outline-none transition-[border-color,box-shadow] focus:border-primary focus:shadow-[var(--focus-ring)]";

const AuthField = ({ id, label, icon: Icon, hint, password = false, type = "text", trailing, className = "", ...inputProps }) => {
  const [shown, setShown] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <label htmlFor={id} className="text-sm font-semibold text-label">
          {label}
        </label>
        {trailing}
      </div>
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-3 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-placeholder pointer-events-none" aria-hidden="true" />
        )}
        <input
          id={id}
          name={id}
          type={password ? (shown ? "text" : "password") : type}
          aria-describedby={hintId}
          className={`${inputClass} ${Icon ? "pl-10" : "pl-3.5"} ${password ? "pr-11" : "pr-3.5"} ${className}`}
          {...inputProps}
        />
        {password && (
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-control flex items-center justify-center text-placeholder hover:text-label hover:bg-nav-hover transition-colors focus-ring"
          >
            {shown ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
          </button>
        )}
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-muted">
          {hint}
        </p>
      )}
    </div>
  );
};

// Primary action of a form: full width, spinner while busy.
export const SubmitButton = ({ loading, loadingText, children, icon: Icon, className = "", ...props }) => (
  <button
    type="submit"
    disabled={loading}
    className={`lift w-full h-11 rounded-control bg-primary hover:bg-primary-hover text-on-primary font-bold text-[15px] flex items-center justify-center gap-2 shadow-card focus-ring disabled:bg-disabled-bg disabled:text-disabled-text disabled:shadow-none ${className}`}
    {...props}
  >
    {loading ? (
      <>
        <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden="true" />
        {loadingText}
      </>
    ) : (
      <>
        {children}
        {Icon && <Icon className="w-[18px] h-[18px]" aria-hidden="true" />}
      </>
    )}
  </button>
);

// Secondary action (Back, Resend…).
export const SecondaryButton = ({ children, className = "", ...props }) => (
  <button
    type="button"
    className={`h-11 px-4 rounded-control border border-border-strong bg-surface text-label font-semibold text-[15px] hover:bg-nav-hover transition-colors focus-ring disabled:opacity-60 ${className}`}
    {...props}
  >
    {children}
  </button>
);

export default AuthField;
