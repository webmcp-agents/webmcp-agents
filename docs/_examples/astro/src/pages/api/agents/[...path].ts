import type { APIRoute } from "astro";
import { getSecret } from "astro:env/server";
import { createWebMCPAgentServer } from "@webmcp-agents/chat/server";

import { agents } from "@/agents";

// A server endpoint, not a static page: it needs an adapter.
export const prerender = false;

const server = createWebMCPAgentServer({
  agents,
  models: {
    smart: { provider: "anthropic", model: "claude-opus-5-5" },
  },
  limits: { origin: "same", perMinute: 30, daily: 3000 },
  env: {
    ANTHROPIC_API_KEY: getSecret("ANTHROPIC_API_KEY"),
    WEB_AGENTS_SESSION_SECRET: getSecret("WEB_AGENTS_SESSION_SECRET"),
  },
});

// The rest parameter serves the base path and every feature.
export const ALL: APIRoute = ({ request }) => server.fetch(request);
