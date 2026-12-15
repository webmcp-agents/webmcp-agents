import { createFileRoute } from "@tanstack/react-router";
import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "@/agents";

const server = createWebMCPAgentServer({
  agents,
  models: {
    smart: { provider: "anthropic", model: "claude-opus-5-5" },
  },
  limits: { origin: "same", perMinute: 30, daily: 3000 },
});

// The splat serves the base path (the manifest) and every feature.
export const Route = createFileRoute("/api/agents/$")({
  server: {
    handlers: {
      GET: ({ request }) => server.fetch(request),
      POST: ({ request }) => server.fetch(request),
      OPTIONS: ({ request }) => server.fetch(request),
    },
  },
});
