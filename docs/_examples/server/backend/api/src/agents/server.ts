import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "../../../packages/agents";
import { checkStock } from "./check-stock";

// The agent server lives in the backend, beside its functions.
export const server = createWebMCPAgentServer({
  agents,
  tools: [checkStock],
  models: {
    default: { provider: "anthropic", model: "claude-sonnet-5-5" },
  },
  limits: { perMinute: 30, perSession: 150, daily: 3000 },
});
