import { createSlice } from "@reduxjs/toolkit";

type Theme = "light" | "dark";

const slice = createSlice({
  name: "theme",
  initialState: { theme: "light" as Theme },
  reducers: {
    setTheme(s, a: { payload: Theme }) { s.theme = a.payload; },
  },
});

export const { setTheme } = slice.actions;
export default slice.reducer;
