import { createSlice } from "@reduxjs/toolkit";
import { buildPalette, CUSTOM_KEYS, isHex, themeColor } from "../../theme/customPalette";

const STORAGE_KEY = "uniassist-theme";
const PALETTE_KEY = "uniassist-palette";
const CUSTOM_KEY = "uniassist-custom-color";
// The computed custom tokens, so index.html can apply them before React loads.
const CUSTOM_VARS_KEY = "uniassist-custom-vars";

// Light palettes (src/theme/palettes.css; Day Desk is tokens.css itself).
// `swatches` = primary, accent, background (for the picker); `bg` = the
// browser's theme-color while that palette is on.
export const PALETTES = [
  { id: "emerald", name: "Emerald Green Deep", note: "Green and ocean blue (default)", swatches: ["#1C875A", "#3791BE", "#E8F1F0"], bg: "#E8F1F0" },
  { id: "daydesk", name: "Day Desk", note: "Blue and teal", swatches: ["#3B63E8", "#10B3A3", "#EEF1FB"], bg: "#EEF1FB" },
  { id: "scholar", name: "Scholar Navy", note: "Navy and gold, classic academic", swatches: ["#1E3A7B", "#B7791F", "#ECEDEB"], bg: "#ECEDEB" },
  { id: "campus", name: "Campus Green", note: "Green and teal blue, calm", swatches: ["#15803D", "#0E7490", "#E9F2EC"], bg: "#E9F2EC" },
  { id: "lavender", name: "Lavender Lecture", note: "Violet and rose, modern", swatches: ["#5B3FD1", "#C93C74", "#F0EEFA"], bg: "#F0EEFA" },
  { id: "lagoon", name: "Lagoon Teal", note: "Teal and coral, fresh", swatches: ["#0F766E", "#D9532B", "#E8F2F2"], bg: "#E8F2F2" },
  { id: "graphite", name: "Graphite Slate", note: "Slate and sky blue, minimal", swatches: ["#334155", "#0277B8", "#EBEDF0"], bg: "#EBEDF0" },
];
export const DEFAULT_PALETTE = "emerald";
const DARK_BG = "#0A1512";
export const CUSTOM = "custom"; // any colour from the theme panel's wheel / swatches
const DEFAULT_CUSTOM = "#1C875A";
const paletteById = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0]; // [0] = default
const normalizePalette = (id) => (id === CUSTOM ? CUSTOM : paletteById(id).id);

// index.html sets data-theme / data-palette before React loads; read them
// back so the store starts in sync. Emerald Green Deep (light) is the default.
const readInitial = () =>
  document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
const readInitialPalette = () => normalizePalette(document.documentElement.getAttribute("data-palette"));
const readInitialCustom = () => {
  try {
    const saved = localStorage.getItem(CUSTOM_KEY);
    return isHex(saved) ? themeColor(saved) : DEFAULT_CUSTOM;
  } catch {
    return DEFAULT_CUSTOM;
  }
};

const save = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode / blocked storage: the choice just won't persist.
  }
};

// Applied inside the reducers (not an effect) so anything rendering after the
// dispatch, e.g. charts reading CSS variables, already sees the new colours.
// A custom palette is set as inline variables on <html>; they would beat the
// dark tokens too, so they are only applied in light mode.
const apply = ({ theme, palette, customColor }) => {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-palette", palette);
  CUSTOM_KEYS.forEach((k) => root.style.removeProperty(k));
  let lightBg = paletteById(palette).bg;
  if (palette === CUSTOM) {
    const { vars, bg } = buildPalette(customColor);
    lightBg = bg;
    if (theme === "light") Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    save(CUSTOM_KEY, customColor);
    save(CUSTOM_VARS_KEY, JSON.stringify(vars));
  }
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? DARK_BG : lightBg);
  save(STORAGE_KEY, theme);
  save(PALETTE_KEY, palette);
};

const initialState = {
  theme: readInitial(),
  palette: readInitialPalette(),
  customColor: readInitialCustom(),
};
// index.html applied the custom tokens saved last time; rebuild them from the
// saved colour so palette improvements reach colours picked before them.
if (initialState.palette === CUSTOM) apply(initialState);

const themeSlice = createSlice({
  name: "theme",
  initialState,
  reducers: {
    setTheme(state, action) {
      state.theme = action.payload === "dark" ? "dark" : "light";
      apply(state);
    },
    toggleTheme(state) {
      state.theme = state.theme === "light" ? "dark" : "light";
      apply(state);
    },
    // Picking a light palette also switches to light mode, so it shows at once.
    setPalette(state, action) {
      state.palette = normalizePalette(action.payload);
      state.theme = "light";
      apply(state);
    },
    // Any colour (wheel, swatch or exact picker) becomes a full palette.
    setCustomColor(state, action) {
      if (!isHex(action.payload)) return;
      // Stored as the colour the dashboard shows (deep enough for white text).
      state.customColor = themeColor(action.payload);
      state.palette = CUSTOM;
      state.theme = "light";
      apply(state);
    },
  },
});

export const { setTheme, toggleTheme, setPalette, setCustomColor } = themeSlice.actions;
export default themeSlice.reducer;
