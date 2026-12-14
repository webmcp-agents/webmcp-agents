import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "../../src/agents";

// Everything the page's agents need, at /api/agents: on Vercel a
// catch-all function, in `vite dev` the webMCPAgents plugin. Keys
// and WEB_AGENTS_SESSION_SECRET come from process.env.
const server = createWebMCPAgentServer({
  agents,
  models: {
    smart: { provider: "anthropic", model: "claude-opus-5-5" },
  },
  limits: { origin: "same", perMinute: 30, daily: 3000 },
});

export default server;
