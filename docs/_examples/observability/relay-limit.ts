import type { RequestHook } from "@webmcp-agents/server";

// Everything the relay accepts reaches your backend, so limit each
// visitor. The server's guard runs on every route: this one counts
// the relay's requests only. Here in memory, per instance; in
// production count in a shared store (Upstash, Redis), as for the
// chat: see Limits and budgets.
const seen = new Map<string, { since: number; count: number }>();

export const relayLimit: RequestHook = (req) => {
  if (!new URL(req.url).pathname.endsWith("/telemetry")) return;
  const who = req.headers.get("x-forwarded-for") ?? "local";
  const now = Date.now();
  const last = seen.get(who);
  const entry =
    last && now - last.since < 60_000 ? last : { since: now, count: 0 };
  entry.count++;
  seen.set(who, entry);
  // about one batch per run: 60 a minute is plenty for a person
  if (entry.count <= 60) return;
  return new Response(null, { status: 429 });
};
