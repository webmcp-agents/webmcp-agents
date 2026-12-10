/**
 * /api/realtime: voice mode's endpoint. GET says whether voice mode is on and its limits; POST mints a short-lived
 * credential for one hosted realtime session (`WEB_AGENTS_REALTIME_MODEL`, default `openai/gpt-realtime`), with the
 * instructions of the agent the page names and only the allowed tools. The key never leaves the server: the browser
 * talks to the provider with the credential alone. The same agents and allowlist as /api/chat.
 */
import { createVercelRealtimeRoute } from "@webmcp-agents/vercel-api";
import "@/lib/env.server";
import { shopper } from "@/webmcp-agents/agents";
import { allowedTools } from "@/webmcp-agents/tools";

export const { GET, POST, OPTIONS } = createVercelRealtimeRoute({ app: "nextjs", agents: [shopper], tools: allowedTools });
