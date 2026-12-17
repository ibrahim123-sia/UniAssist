// A complete light palette from ONE colour (the custom colour picked in the
// admin theme panel). Same rules as the preset palettes in palettes.css:
// every light token is set, and contrast is enforced so text stays readable
// whatever colour is picked (a very light pick is darkened just enough for
// white text on it; see themeColor).

const hexToRgb = (hex) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const rgbToHex = (rgb) =>
  `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

/** t = share of b (0..1). */
export const mix = (a, b, t) => {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v * (1 - t) + y[i] * t));
};

const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

export const hslToHex = (h, s, l) => {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
};

export const hexToHsl = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s, l];
};

/** Darken `fg` until it reaches `min` contrast against `bg`, lowering HSL
    lightness only, so the colour keeps its hue and saturation. */
const darkenFor = (fg, bg, min) => {
  if (contrast(fg, bg) >= min) return fg;
  const [h, s, l] = hexToHsl(fg);
  let c = fg;
  for (let L = l; L > 0 && contrast(c, bg) < min; L -= 0.01) c = hslToHex(h, s, Math.max(0, L));
  return c;
};

/** The lightest shade of `hex` (same hue and saturation) that keeps white
    text readable (4.5:1); `hex` itself when it already does. */
export const whiteTextShade = (hex) => {
  const [h, s, l] = hexToHsl(hex);
  let c = hex;
  for (let L = l; L > 0 && contrast(c, "#FFFFFF") < 4.5; L -= 0.002) c = hslToHex(h, s, L);
  return c;
};

const rgba = (hex, a) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

export const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

const W = "#FFFFFF";
// Hues used by danger (red), warning (amber) and success (green).
const isStatusHue = (x) => x >= 330 || x <= 55 || (x >= 75 && x <= 165);
const K = "#000000";
const SURFACE = "#FFFFFF";

/** The colour a pick is shown as: itself, or its lightest shade that keeps
    white text readable. The theme panel stores picks through this, so a
    swatch always matches the dashboard. */
export const themeColor = (input) => whiteTextShade(isHex(input) ? input.toUpperCase() : "#3B63E8");

/** → { vars: { "--token": value }, brand, primary, accent, bg } */
export function buildPalette(input) {
  // One colour for every brand surface (buttons, sidebar pill, banner,
  // charts), always with white text on it.
  const brand = themeColor(input);
  const primary = brand;
  const [h, s] = hexToHsl(primary);

  // Accent: a nearby hue (45°+ away) that is not a status colour, so a
  // second series or icon never reads as an error, a warning or a success,
  // and stays calm next to the primary.
  const accentHue = [45, -45, 60, -60, 90, -90, 120, -120, 150, -150]
    .map((d) => (h + d + 360) % 360)
    .find((x) => !isStatusHue(x)) ?? (h + 150) % 360;
  const accent = darkenFor(hslToHex(accentHue, Math.min(0.55, Math.max(0.4, s)), 0.5), W, 3.5);
  const accentSoft = mix(accent, W, 0.9);
  const accentStrong = darkenFor(darkenFor(accent, W, 4.5), accentSoft, 4.5);

  // Neutrals carry a little of the primary so the whole page is tinted.
  const text = mix("#111521", primary, 0.1);
  // A clean cool-white base, so the tint reads as the colour, not as grey.
  const bg = mix("#F8FAFC", primary, 0.075);
  const border = mix("#E3E6EC", primary, 0.12);
  const navHover = mix(SURFACE, primary, 0.11);
  const sidebarBg = mix(SURFACE, primary, 0.06);
  const muted = darkenFor(darkenFor(mix("#596071", primary, 0.14), bg, 4.5), navHover, 4.5);
  const label = darkenFor(mix("#353B4A", primary, 0.12), navHover, 7);

  const scale = {
    50: mix(primary, W, 0.88), 100: mix(primary, W, 0.78), 200: mix(primary, W, 0.6), 300: mix(primary, W, 0.4),
    400: mix(primary, W, 0.26), 500: primary, 600: mix(primary, K, 0.16), 700: mix(primary, K, 0.3),
    800: mix(primary, K, 0.42), 900: mix(primary, K, 0.52),
  };
  const surface = brand;
  const onBrand = W;
  // Banner ends on a neighbouring hue, not a darker shade, so it stays light;
  // still 4.5:1 for its white text.
  const [sh, ss, sl] = hexToHsl(surface);
  const heroTo = darkenFor(hslToHex((sh + 16) % 360, ss, sl), W, 4.5);
  const inputBg = mix(bg, SURFACE, 0.35);

  // Success is green in the base tokens. On a green/teal theme it moves to a
  // yellow-green, so "Resolved" / "Active" never look like the brand colour.
  const greenTheme = h >= 95 && h <= 185 && s > 0.2;
  const success = greenTheme ? darkenFor(hslToHex(88, 0.75, 0.34), W, 4.5) : "#0F7A43";
  const successBg = greenTheme ? mix(success, W, 0.9) : "#E6F6EC";
  const successBorder = greenTheme ? mix(success, W, 0.68) : "#BDE5CB";

  const vars = {
    "--bg": bg,
    "--surface": SURFACE,
    "--surface-2": SURFACE,
    "--border": border,
    "--border-strong": mix(border, text, 0.06),
    "--input-bg": inputBg,
    "--input-border": mix(border, text, 0.05),
    "--text": text,
    "--text-heading": text,
    "--text-muted": muted,
    "--text-label": label,
    "--text-pill": label,
    "--placeholder": darkenFor(mix(muted, bg, 0.28), inputBg, 3),
    "--primary": primary,
    "--primary-hover": scale[600],
    "--on-primary": W,
    "--link": darkenFor(primary, bg, 4.5),
    "--link-hover": scale[700],
    "--ai-bubble": scale[50],
    "--ai-bubble-text": text,
    "--accent": accent,
    "--accent-strong": accentStrong,
    "--accent-soft": accentSoft,
    "--surface-muted": inputBg,
    "--ai-bubble-link": scale[700],
    "--icon-box": scale[50],
    ...Object.fromEntries(Object.entries(scale).map(([k, v]) => [`--primary-${k}`, v])),
    "--sidebar-bg": sidebarBg,
    "--sidebar-border": mix(border, primary, 0.08),
    "--sidebar-active-bg": surface,
    "--sidebar-active-text": onBrand,
    "--sidebar-active-shadow": `0 6px 16px ${rgba(surface, 0.35)}`,
    "--hero-from": surface,
    "--hero-to": heroTo,
    "--on-hero": onBrand,
    "--nav-hover": navHover,
    "--nav-active-bg": scale[50],
    "--nav-active-text": darkenFor(primary, scale[50], 4.5),
    "--table-header-bg": inputBg,
    "--row-hover": mix(SURFACE, primary, 0.03),
    "--overlay": rgba(text, 0.45),
    "--success": darkenFor(success, successBg, 4.5),
    "--success-bg": successBg,
    "--success-border": successBorder,
    "--info": darkenFor(primary, scale[50], 4.5),
    "--info-bg": scale[50],
    "--info-border": scale[200],
    "--focus-ring": `0 0 0 3px ${rgba(primary, 0.28)}`,
    "--disabled-bg": mix(border, bg, 0.4),
    "--disabled-text": mix(muted, bg, 0.45),
    // Charts: every chart today is one series, drawn in slot 1 or 2.
    "--chart-1": primary,
    "--chart-2": accent,
    "--chart-3": "#2A78D6",
    "--chart-4": "#EDA100",
    "--chart-5": "#6250D6",
    "--chart-6": "#E34948",
    // Layered, primary-tinted shadows: cards visibly lift off the page.
    "--shadow-sm": `0 1px 2px ${rgba(text, 0.05)}, 0 4px 10px ${rgba(primary, 0.06)}, 0 14px 32px ${rgba(primary, 0.1)}`,
    "--shadow-lg": `0 2px 4px ${rgba(text, 0.06)}, 0 10px 22px ${rgba(primary, 0.1)}, 0 24px 56px ${rgba(primary, 0.16)}`,
  };
  return { vars, brand, primary, accent, bg };
}

/** Every token a custom palette sets (to clear them again). */
export const CUSTOM_KEYS = Object.keys(buildPalette("#3B63E8").vars);
