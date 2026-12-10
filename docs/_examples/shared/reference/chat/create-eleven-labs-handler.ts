import { createElevenLabsHandler } from "@webmcp-agents/chat/server";
import { allowedTools } from "../../allowed-tools";

// A crude per-client conversation count; use a real store in
// production.
const conversations = new Map<string, number>();

const handler = createElevenLabsHandler({
  // needs ELEVENLABS_API_KEY
  agentId: process.env.ELEVENLABS_AGENT_ID ?? "agent_01jexample",
  // the same allowlist as /api/chat: call_page_tool keeps to it
  tools: allowedTools,
  idleMs: 45_000,

  // Runs first: every token starts a paid conversation.
  guard: (req) => {
    if (req.method !== "POST") return undefined;
    const who = req.headers.get("x-forwarded-for") ?? "local";
    const count = (conversations.get(who) ?? 0) + 1;
    conversations.set(who, count);
    return count > 20
      ? Response.json({ error: "rate_limited" }, { status: 429 })
      : undefined;
  },
});

export const GET = handler;
export const POST = handler;
