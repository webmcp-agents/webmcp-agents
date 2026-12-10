import { createTranscriptionHandler } from "@webmcp-agents/chat/server";

// A crude per-client phrase count; use a real store in production (or
// createVercelTranscriptionRoute from @webmcp-agents/vercel-api).
const phrases = new Map<string, number>();

const handler = createTranscriptionHandler({
  model: "elevenlabs/scribe_v2", // needs ELEVENLABS_API_KEY
  maxDurationMs: 30_000,

  // Runs first: every phrase is a paid provider call.
  guard: (req) => {
    if (req.method !== "POST") return undefined;
    const who = req.headers.get("x-forwarded-for") ?? "local";
    const count = (phrases.get(who) ?? 0) + 1;
    phrases.set(who, count);
    return count > 400
      ? Response.json({ error: "rate_limited" }, { status: 429 })
      : undefined;
  },
});

export const GET = handler;
export const POST = handler;
