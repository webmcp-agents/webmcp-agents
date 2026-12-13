// /api/realtime on Vercel: voice mode's endpoint. It mints a short-lived credential for one realtime session
// (WEB_AGENTS_REALTIME_MODEL, default openai/gpt-realtime) with the same agents and tool allowlist as /api/chat; the
// key never leaves the server.
import { createVercelRealtimeRoute } from "@webmcp-agents/vercel-api";
import { shopper } from "../src/webmcp-agents/agents";
import { allowedTools } from "../src/webmcp-agents/tools";

export const { GET, POST, OPTIONS } = createVercelRealtimeRoute({ app: "ecommerce", agents: [shopper], tools: allowedTools });
