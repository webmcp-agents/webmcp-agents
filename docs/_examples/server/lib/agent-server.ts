import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "../../shared/agents";

// One server for everything the page's agents need. Each recipe
// mounts this object at /api/agents; keys come from process.env.
export const server = createWebMCPAgentServer({
  agents,
  models: {
    smart: { provider: "anthropic", model: "claude-opus-5-5" },
    fast: { provider: "anthropic", model: "claude-sonnet-5-5" },
  },
  limits: { origin: "same", perMinute: 30, daily: 3000 },
});
