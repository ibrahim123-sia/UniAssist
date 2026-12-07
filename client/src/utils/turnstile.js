// Cloudflare Turnstile (CAPTCHA) for the guest chat. Only used when
// VITE_TURNSTILE_SITE_KEY is set (the server must then have
// TURNSTILE_SECRET_KEY); without it nothing is loaded.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise = null;

// The script is added once, on first use, and shared by every widget.
export const loadTurnstile = () => {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => resolve(window.turnstile);
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error("Couldn't load the security check"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
};
