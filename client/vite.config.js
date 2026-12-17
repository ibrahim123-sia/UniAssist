import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: they rarely change, so browsers keep them
        // cached across app deploys, and the entry chunk stays under 500 kB.
        // (Vite 8 / Rolldown takes the function form only.)
        manualChunks(id) {
          const path = id.replaceAll("\\", "/");
          if (!path.includes("/node_modules/")) return undefined;
          const pkg = (names) => new RegExp(`/node_modules/(${names})/`).test(path);
          if (pkg("react|react-dom|react-router|react-router-dom|scheduler")) return "react";
          if (pkg("@reduxjs/toolkit|react-redux|redux|immer|reselect|axios")) return "state";
          if (pkg("react-markdown|remark-[^/]+|micromark[^/]*|mdast-[^/]+|unified|hast-[^/]+")) return "markdown";
          if (pkg("moment")) return "moment";
          return undefined;
        },
      },
    },
  },
});
