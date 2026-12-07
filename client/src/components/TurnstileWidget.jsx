import React, { useEffect, useRef } from "react";
import { TURNSTILE_SITE_KEY, loadTurnstile } from "../utils/turnstile";

// One widget. onToken(token) when solved, onToken(null) when the token
// expires or the check fails. Tokens are single-use: remount (change `key`)
// for a fresh one.
const TurnstileWidget = ({ onToken, theme }) => {
  const containerRef = useRef(null);
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let widgetId = null;
    let cancelled = false;
    const emit = (token) => onTokenRef.current?.(token);
    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !containerRef.current || !turnstile) return;
        widgetId = turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: theme === "dark" ? "dark" : "light",
          size: "flexible",
          callback: (token) => emit(token),
          "expired-callback": () => emit(null),
          "error-callback": () => emit(null),
        });
      },
      () => emit(null)
    );
    return () => {
      cancelled = true;
      if (widgetId !== null) window.turnstile?.remove(widgetId);
      emit(null);
    };
  }, [theme]);

  return <div ref={containerRef} className="w-full max-w-[400px] min-h-[65px]" />;
};

export default TurnstileWidget;
