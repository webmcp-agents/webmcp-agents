import { createFileRoute } from "@tanstack/react-router";
import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "@/agents";
import { telemetry } from "@/lib/observability";

const server = createWebMCPAgentServer({
  agents,
  telemetry,
});

export const Route = createFileRoute("/api/agents/$")({
  server: {
    handlers: {
      GET: ({ request }) => server.fetch(request),
      POST: ({ request }) => server.fetch(request),
      OPTIONS: ({ request }) => server.fetch(request),
    },
  },
});
