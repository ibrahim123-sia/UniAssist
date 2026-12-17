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
          if (!id.includes("node_modules")) return undefined;
          if (/[\/]node_modules[\/](react|react-dom|react-router|react-router-dom|scheduler)[\/]/.test(id)) return "react";
          if (/[\/]node_modules[\/](@reduxjs|react-redux|redux|immer|reselect|axios)[\/]/.test(id)) return "state";
          if (/[\/]node_modules[\/](react-markdown|remark-[^\/]+|micromark[^\/]*|mdast-[^\/]+|unified|hast-[^\/]+)[\/]/.test(id)) return "markdown";
          if (/[\/]node_modules[\/]moment[\/]/.test(id)) return "moment";
          return undefined;
        },
      },
    },
  },
});
