import { webMCPAgents } from "@webmcp-agents/server/vite";
import { defineConfig } from "vite";

// `vite dev` serves the production server file at /api/agents, and
// reloads it on every edit. Add your other plugins beside it.
export default defineConfig({
  plugins: [webMCPAgents({ entry: "./api/agents/[...path].ts" })],
});
