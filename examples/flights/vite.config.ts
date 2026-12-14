import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { webMCPAgents } from "@webmcp-agents/chat/vite";
import { defaultClientConditions, defineConfig } from "vite";

export default defineConfig({
  // the agent server in dev: the deployed file itself, at /api/agents (reloaded on edit); keys are read from .env.local
  // on the server side only
  plugins: [react(), tailwindcss(), webMCPAgents({ entry: "./api/agents/[...path].ts" })],
  // Resolve @webmcp-agents/* to their TypeScript source, so package edits hot-reload without a build.
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions] },
  // The on-device models (the agent, the read-aloud voice) run in module workers: Vite must see the packages'
  // `new Worker(new URL(…))` unbundled
  optimizeDeps: { exclude: ["@webmcp-agents/local-agent", "@webmcp-agents/voice", "@huggingface/transformers"] },
  worker: { format: "es" },
  server: { port: 5175, strictPort: true },
  preview: { port: 4175, strictPort: true },
});
