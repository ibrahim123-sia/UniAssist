import { createSlice } from "@reduxjs/toolkit";

// The platform has one theme, Emerald Green Deep (palettes.css), in light
// mode and Night Emerald (tokens.css) in dark mode; only light/dark is a
// choice. index.html sets data-theme / data-palette before React loads.
const STORAGE_KEY = "uniassist-theme";
const LIGHT_BG = "#E8F1F0";
const DARK_BG = "#0A1512";

const readInitial = () =>
  document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";

const save = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode / blocked storage: the choice just won't persist.
  }
};

// Applied inside the reducers (not an effect) so anything rendering after the
// dispatch, e.g. charts reading CSS variables, already sees the new colours.
const apply = (theme) => {
  document.documentElement.setAttribute("data-theme", theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? DARK_BG : LIGHT_BG);
  save(STORAGE_KEY, theme);
};

const themeSlice = createSlice({
  name: "theme",
  initialState: { theme: readInitial() },
  reducers: {
    setTheme(state, action) {
      state.theme = action.payload === "dark" ? "dark" : "light";
      apply(state.theme);
    },
    toggleTheme(state) {
      state.theme = state.theme === "light" ? "dark" : "light";
      apply(state.theme);
    },
  },
});

export const { setTheme, toggleTheme } = themeSlice.actions;
export default themeSlice.reducer;
