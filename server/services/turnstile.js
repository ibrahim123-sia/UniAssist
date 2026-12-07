// Cloudflare Turnstile (CAPTCHA) for the anonymous guest chat. Off unless
// TURNSTILE_SECRET_KEY is set, so local development works without it; the web
// client shows the widget only when VITE_TURNSTILE_SITE_KEY is set — set both
// or neither.

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 10 * 1000;
const MAX_TOKEN_CHARS = 2048; // Cloudflare's documented maximum

export const turnstileEnabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY);

// Check a widget token with Cloudflare. Tokens are single-use and expire
// after 5 minutes. → { ok: true } | { ok: false, unavailable?: true }.
// Fails closed: if Cloudflare can't be reached the visitor is not let in.
export async function verifyTurnstileToken(token, remoteIp) {
  if (typeof token !== "string" || !token || token.length > MAX_TOKEN_CHARS) return { ok: false };
  const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY || "", response: token });
  if (remoteIp) body.set("remoteip", String(remoteIp));
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false, unavailable: true };
    const data = await response.json().catch(() => null);
    if (data?.success === true) return { ok: true };
    const codes = Array.isArray(data?.["error-codes"]) ? data["error-codes"] : [];
    // A wrong/missing secret is our misconfiguration, not a bot.
    if (codes.some((c) => c === "missing-input-secret" || c === "invalid-input-secret")) {
      console.error("Turnstile: TURNSTILE_SECRET_KEY was rejected by Cloudflare");
      return { ok: false, unavailable: true };
    }
    return { ok: false };
  } catch (error) {
    console.error("Turnstile verification failed:", error.message);
    return { ok: false, unavailable: true };
  }
}
