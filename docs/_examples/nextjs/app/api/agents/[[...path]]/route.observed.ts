import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "@/agents";
import { telemetry } from "@/lib/observability";

export const { GET, POST, OPTIONS } = createWebMCPAgentServer({
  agents,
  telemetry,
});
