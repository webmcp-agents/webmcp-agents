import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { webMCPAgents } from "@webmcp-agents/server/vite";
import { defaultClientConditions, defineConfig } from "vite";

export default defineConfig({
  // the agent server in dev: the deployed file itself, at /api/agents (reloaded on edit); keys are read from .env.local
  // on the server side only
  plugins: [react(), tailwindcss(), webMCPAgents({ entry: "./api/agents/[...path].ts" })],
  // Resolve @webmcp-agents/* to their TypeScript source, so package edits hot-reload without a build.
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions] },
  // The on-device models (the agent, the read-aloud voice) run in module workers: Vite must see the packages'
  // `new Worker(new URL(…))` unbundled
  optimizeDeps: {
    exclude: ["@webmcp-agents/client", "@huggingface/transformers"],
    // the excluded client package's own imports, pre-bundled up front: found on the first page load instead, each
    // group would make a cold dev server reload every open tab (the chat's primitives, the devtools' event client,
    // the realtime providers voice mode loads, the AI SDK)
    include: [
      "@webmcp-agents/client > react-aria-components",
      "@webmcp-agents/client > react-aria",
      "@webmcp-agents/client > tailwind-merge",
      "@webmcp-agents/client > @tanstack/devtools-event-client",
      "@webmcp-agents/client > @ai-sdk/openai",
      "@webmcp-agents/client > @ai-sdk/google",
      "@webmcp-agents/client > ai",
    ],
  },
  worker: { format: "es" },
  server: { port: 5175, strictPort: true },
  preview: { port: 4175, strictPort: true },
});
