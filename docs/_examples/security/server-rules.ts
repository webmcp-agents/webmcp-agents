import { createWebMCPAgentServer } from "@webmcp-agents/server";
import { defineWebAgent } from "@webmcp-agents/core/agent";

const shopper = defineWebAgent({
  id: "shopper",
  instructions: "Help the person shop.",
});

// The server's own rules: its logs, model errors and refusals.
export const { GET, POST, OPTIONS } = createWebMCPAgentServer({
  agents: [shopper],
  redact: { keys: (defaults) => [...defaults, "tenantSecret"] },
});
