import { createRealtimeHandler } from "@webmcp-agents/chat/server";
import { agents } from "../../agents";
import { allowedTools } from "../../allowed-tools";

// A crude per-client session count; use a real store in production.
const sessions = new Map<string, number>();

const handler = createRealtimeHandler({
  model: "openai/gpt-realtime", // needs OPENAI_API_KEY
  // the session's instructions and tool selection, by the agent's id
  agents,
  tools: allowedTools, // the same allowlist as /api/chat
  voice: "marin",
  idleMs: 45_000,

  // Runs first: every minted token starts a paid session.
  guard: (req) => {
    if (req.method !== "POST") return undefined;
    const who = req.headers.get("x-forwarded-for") ?? "local";
    const count = (sessions.get(who) ?? 0) + 1;
    sessions.set(who, count);
    return count > 20
      ? Response.json({ error: "rate_limited" }, { status: 429 })
      : undefined;
  },
});

export const GET = handler;
export const POST = handler;
