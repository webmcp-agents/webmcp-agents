import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { skillsFrom } from "@webmcp-agents/chat/server";
import { webAgentsChatDev } from "@webmcp-agents/chat/vite";
import { defaultClientConditions, defineConfig } from "vite";
import { agents } from "./src/webmcp-agents/agents.ts";
import { allowedTools } from "./src/webmcp-agents/tools/index.ts";

// The same skills as the deployed route (api/chat.ts): skills/<name>/SKILL.md, read when the dev server starts.
const skills = skillsFrom(new URL("./skills/", import.meta.url));

export default defineConfig({
  // /api/chat in dev; reads ANTHROPIC_API_KEY from .env.local on the server side only
  plugins: [react(), tailwindcss(), webAgentsChatDev({ agents, tools: allowedTools, skills })],
  // Resolve @webmcp-agents/* to their TypeScript source, so package edits hot-reload without a build.
  resolve: { conditions: ["@webmcp-agents/source", ...defaultClientConditions] },
  // The on-device models (the agent, the read-aloud voice) run in module workers: Vite must see the packages'
  // `new Worker(new URL(…))` unbundled
  optimizeDeps: { exclude: ["@webmcp-agents/local-agent", "@webmcp-agents/voice", "@huggingface/transformers"] },
  worker: { format: "es" },
  server: { port: 5175, strictPort: true },
  preview: { port: 4175, strictPort: true },
});
