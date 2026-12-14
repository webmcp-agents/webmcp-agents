import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "@/agents";

// Everything the page's agents need, at /api/agents: the optional
// catch-all serves the base path (the manifest) and every feature.
export const { GET, POST, OPTIONS } = createWebMCPAgentServer({
  agents,
  models: {
    smart: { provider: "anthropic", model: "claude-opus-5-5" },
  },
  limits: { origin: "same", perMinute: 30, daily: 3000 },
});
