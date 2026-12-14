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
  // The on-device model runs in a module worker, and the voice package loads its capture worklet by URL: Vite must
  // see both packages unbundled
  optimizeDeps: {
    exclude: ["@webmcp-agents/local-agent", "@webmcp-agents/voice", "@huggingface/transformers"],
    // the excluded voice package imports the AI SDK at runtime (realtime voice): pre-bundled up front, so a cold dev
    // server does not find it on the first page load and reload every open tab
    include: ["@webmcp-agents/voice > ai"],
  },
  worker: { format: "es" },
  server: { port: 5174, strictPort: true },
  preview: { port: 4174, strictPort: true },
});
