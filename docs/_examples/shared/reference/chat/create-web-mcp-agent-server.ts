import {
  createWebMCPAgentServer,
  skillsFrom,
} from "@webmcp-agents/chat/server";
import { defineObservability } from "@webmcp-agents/telemetry/server";

import { agents } from "../../agents";

const server = createWebMCPAgentServer({
  agents,
  // The page sends a name; only the server knows what it runs.
  models: {
    smart: { provider: "anthropic", model: "claude-opus-5-5" },
    fast: {
      provider: "openai",
      model: "gpt-5.5",
      maxOutputTokens: 4096,
    },
  },
  skills: skillsFrom(new URL("./skills/", import.meta.url)),
  voice: { transcription: true, speech: true },
  limits: { origin: "same", perMinute: 30, daily: 3000 },
  telemetry: defineObservability({ serviceName: "field-store" }),
});

// A default export for Bun, Deno, Hono and Vercel; the methods for
// a route file (Next.js).
export default server;
export const { GET, POST, OPTIONS } = server;
