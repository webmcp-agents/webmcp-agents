import { defineConfig } from "vite";

// The backend's dev server serves /api/agents; Vite forwards to it,
// so the page and the server share one origin in development too.
export default defineConfig({
  server: {
    proxy: { "/api": "http://localhost:3000" },
  },
});
