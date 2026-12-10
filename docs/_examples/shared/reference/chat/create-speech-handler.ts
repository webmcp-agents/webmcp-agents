import { createSpeechHandler } from "@webmcp-agents/chat/server";

// A crude per-client character budget; use a real store in production.
const spent = new Map<string, number>();

const handler = createSpeechHandler({
  model: "openai/gpt-4o-mini-tts", // needs OPENAI_API_KEY
  voice: "alloy",
  instructions: "Speak calmly, like a shop assistant.",

  // Runs after every check, right before the provider: a refused
  // request never uses up the budget.
  beforeProvider: (req, { characters }) => {
    const who = req.headers.get("x-forwarded-for") ?? "local";
    const total = (spent.get(who) ?? 0) + characters;
    spent.set(who, total);
    return total > 20_000
      ? Response.json({ error: "rate_limited" }, { status: 429 })
      : undefined;
  },
});

export const GET = handler;
export const POST = handler;
