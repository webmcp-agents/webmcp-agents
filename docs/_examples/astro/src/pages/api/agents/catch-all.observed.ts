import type { APIRoute } from "astro";
import { getSecret } from "astro:env/server";
import { createWebMCPAgentServer } from "@webmcp-agents/server";

import { agents } from "@/agents";
import { telemetry } from "@/lib/observability";

export const prerender = false;

const server = createWebMCPAgentServer({
  agents,
  telemetry,
  env: {
    ANTHROPIC_API_KEY: getSecret("ANTHROPIC_API_KEY"),
    WEB_AGENTS_MODEL: getSecret("WEB_AGENTS_MODEL"),
    WEB_AGENTS_SESSION_SECRET: getSecret("WEB_AGENTS_SESSION_SECRET"),
  },
});

export const ALL: APIRoute = ({ request }) => server.fetch(request);
