import { createHelicone } from "@helicone/ai-sdk-provider";
import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "../../shared/agents";

// Helicone sits between the chat and the model: every model call is
// logged there. It is not where telemetry spans go.
const helicone = createHelicone({
  apiKey: process.env.HELICONE_API_KEY,
});

const server = createWebMCPAgentServer({
  agents,
  models: { default: helicone("claude-4.5-haiku") },
});

export default server;
