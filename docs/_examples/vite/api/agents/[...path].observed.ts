import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { telemetry } from "../../src/lib/observability";
import { agents } from "../../src/agents";

const server = createWebMCPAgentServer({
  agents,
  telemetry,
});

export const { GET, POST, OPTIONS } = server;
