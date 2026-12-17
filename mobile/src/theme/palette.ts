// Emerald Green Deep (light, default) / Night Emerald (dark): the same values
// as the web client (client/src/theme/palettes.css and tokens.css). Change a
// color in both places. Don't invent new hues: mix the closest token toward
// bg (lighter) or text (darker) and add it here as a named key in BOTH modes.
const light = {
  // Core
  bg: "#E8F1F0",
  surface: "#FFFFFF",
  surfaceMuted: "#F0F6F5", // filled block inside a card (web --surface-muted)
  border: "#CBDBDA",
  borderStrong: "#C0D0CF",
  inputBg: "#F0F6F5",
  inputBorder: "#C2D2D1",
  text: "#122027",
  heading: "#122027",
  muted: "#50656E",
  label: "#32444C",
  pill: "#32444C",
  placeholder: "#7B8C92",
  primary: "#1C875A",
  primaryHover: "#18714C",
  onPrimary: "#FFFFFF",
  link: "#197A52",
  aiBubbleText: "#122027",
  aiBubbleLink: "#145F3F",
  iconBox: "#E4F1EB",

  // Layout
  navHover: "#E6F2ED",
  navActiveBg: "#E4F1EB",
  navActiveText: "#197A52",
  rowHover: "#F8FBFA",
  overlay: "rgba(18,32,39,0.45)",
  // Welcome banner gradient and the text on it (web --hero-from/to).
  heroFrom: "#1C875A",
  heroTo: "#1B8373",
  onHero: "#FFFFFF",

  // Status: text / bg / border
  success: "#497912",
  successBg: "#EDF3E7",
  successBorder: "#C6D7B3",
  warning: "#9A5B00",
  warningBg: "#FFF4DE",
  warningBorder: "#F5D9A3",
  danger: "#C2293A",
  dangerBg: "#FDECEE",
  dangerBorder: "#F5C2C9",
  info: "#197A52",
  infoBg: "#E4F1EB",
  infoBorder: "#A4CFBD",

  // States
  disabledBg: "#D7E4E3",
  disabledText: "#94A4A9",

  // Shadow tint: cards pick up a little of the brand green.
  shadow: "#1C875A",
};

export type Palette = typeof light;

const dark: Palette = {
  bg: "#0A1512",
  surface: "#0F1D19",
  surfaceMuted: "#102019",
  border: "#1C302A",
  borderStrong: "#243B34",
  inputBg: "#0B1714",
  inputBorder: "#23382F",
  text: "#E4F0EB",
  heading: "#FFFFFF",
  muted: "#93AAA1",
  label: "#B3C7BF",
  pill: "#C6D8D1",
  placeholder: "#64807A",
  primary: "#1C875A",
  primaryHover: "#187550",
  onPrimary: "#FFFFFF",
  link: "#6EDDA8",
  aiBubbleText: "#E4F0EB",
  aiBubbleLink: "#6EDDA8",
  iconBox: "#12291F",

  navHover: "#11231D",
  navActiveBg: "#12291F",
  navActiveText: "#6EDDA8",
  rowHover: "#10201B",
  overlay: "rgba(0,0,0,0.60)",
  heroFrom: "#1C875A",
  heroTo: "#145A4F",
  onHero: "#FFFFFF",

  // Success is lime-green so it never reads as the brand green.
  success: "#A3D95B",
  successBg: "#1B2610",
  successBorder: "#33461C",
  warning: "#FBBF4C",
  warningBg: "#2B2210",
  warningBorder: "#4D3B17",
  danger: "#F87185",
  dangerBg: "#2E1520",
  dangerBorder: "#552333",
  info: "#7CC4E8",
  infoBg: "#10232E",
  infoBorder: "#1D3A4A",

  disabledBg: "#13211C",
  disabledText: "#4D6660",

  shadow: "#000000",
};

export const palette = { light, dark };

export const getPalette = (isDark: boolean): Palette => (isDark ? dark : light);

// Shape (same as the web): controls 12, logo 10, cards 18, sheets/modals 22.
export const radius = { control: 12, logo: 10, card: 18, panel: 22, pill: 999 } as const;

// Light mode separates surfaces with a soft shadow; dark mode uses borders only.
export const cardShadow = (isDark: boolean) =>
  isDark
    ? {}
    : {
        shadowColor: "#1C875A",
        shadowOpacity: 0.1,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 2,
      };

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

// Text / background / border for a status badge or alert. Status colors are
// only for status — never decoration.
export const tone = (C: Palette, t: Tone) =>
  t === "neutral"
    ? { text: C.muted, bg: C.surfaceMuted, border: C.borderStrong }
    : { text: C[t], bg: C[`${t}Bg`], border: C[`${t}Border`] };
