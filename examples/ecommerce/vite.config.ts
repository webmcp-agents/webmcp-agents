import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { skillsFrom } from "@webmcp-agents/chat/server";
import { webAgentsChatDev } from "@webmcp-agents/chat/vite";
import { defaultClientConditions, defineConfig } from "vite";
import { shopper } from "./src/webmcp-agents/agents.ts";
import { allowedTools } from "./src/webmcp-agents/tools/index.ts";

// The same skills as the deployed route (api/chat.ts): skills/<name>/SKILL.md, read when the dev server starts.
const skills = skillsFrom(new URL("./skills/", import.meta.url));

export default defineConfig({
  // /api/chat in dev, and the voice endpoints beside it (/api/transcribe, /api/speech, /api/realtime, with the same
  // agents and allowlist); keys are read from .env.local on the server side only
  plugins: [react(), tailwindcss(), webAgentsChatDev({ agents: [shopper], tools: allowedTools, skills })],
  // Resolve @webmcp-agents/* to their TypeScript source, so package edits hot-reload without a build.
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions] },
  // The on-device model runs in a module worker, and the voice package loads its capture worklet by URL: Vite must
  // see both packages unbundled
  optimizeDeps: { exclude: ["@webmcp-agents/local-agent", "@webmcp-agents/voice", "@huggingface/transformers"] },
  worker: { format: "es" },
  server: { port: 5174, strictPort: true },
  preview: { port: 4174, strictPort: true },
});
