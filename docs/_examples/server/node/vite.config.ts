import { defineConfig } from "vite";

// No webmcp-agents plugin: Vite forwards /api to the process that
// serves it, so the page and the server share one origin.
export default defineConfig({
  server: {
    proxy: { "/api": "http://localhost:3001" },
  },
});
