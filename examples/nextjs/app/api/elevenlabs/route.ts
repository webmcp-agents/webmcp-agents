/**
 * The ElevenLabs voice mode's token route (app code: the library has no ElevenLabs code). It is on only when the server
 * has ELEVENLABS_AGENT_ID; otherwise it answers 404 and the page offers no ElevenLabs voice (app/layout.tsx).
 * `GET /api/elevenlabs` says whether a token can be had, the session bounds and the tool allowlist; `POST` answers a
 * conversation token for the store's agent, so the ElevenLabs API key never leaves the server. The agent, its model
 * and its prompt live on ElevenLabs; run scripts/setup-elevenlabs.ts once to give it the two bridge tools.
 *
 * ElevenLabs facts used here (checked 2026-12-10): `GET /v1/convai/conversation/token?agent_id=…` with the
 * `xi-api-key` header answers `{ token, conversation_id }`, and `@elevenlabs/client` starts a WebRTC conversation with
 * that token (https://elevenlabs.io/docs/eleven-agents/api-reference/conversations/get-webrtc-token).
 */
import { checkout, shopper } from "@/webmcp-agents/agents";

/** ElevenLabs' API origin. EU data-residency workspaces use `https://api.eu.residency.elevenlabs.io`. */
const ELEVENLABS_API_URL = "https://api.elevenlabs.io";

/** Conversations one address may start per minute: every token starts a paid conversation. */
const PER_MINUTE = 3;

/** What GET answers: whether a token can be had, the bounds and the allowlist. Never a key. */
interface ElevenLabsInfo {
  enabled: boolean;
  limits: { maxDurationMs: number; idleMs: number };
  /** The page tools the voice agent may call: the shopper's and the checkout agent's lists. */
  allowlist: { name: string }[];
}

/** The session bounds the page enforces: the library's defaults (10 minutes, 1 minute of silence). */
const LIMITS = { maxDurationMs: 600_000, idleMs: 60_000 };

/** A request from another origin (a browser always sends `Origin` on a cross-site POST). */
function isCrossSite(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return origin !== new URL(req.url).origin;
  } catch {
    return true;
  }
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const allowlist = [...new Set([...(shopper.tools ?? []), ...(checkout.tools ?? [])])].map((name) => ({ name }));

/** Token requests per address in the current minute (one server process; a deployment would use a shared store). */
const recent = new Map<string, number[]>();
function overLimit(req: Request): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (times.length >= PER_MINUTE) return true;
  recent.set(ip, [...times, now]);
  return false;
}

/** The agent id and the key, or undefined for each that is not set. */
function config(): { agentId?: string; key?: string } {
  return { agentId: process.env.ELEVENLABS_AGENT_ID?.trim() || undefined, key: process.env.ELEVENLABS_API_KEY?.trim() || undefined };
}

/** A log line with the key cut out (ElevenLabs' answer could echo it). */
function log(line: string, key: string): void {
  console.error(`[elevenlabs] ${key.length >= 8 ? line.split(key).join("[REDACTED]") : line}`);
}

export function GET(req: Request): Response {
  const { agentId, key } = config();
  if (!agentId) return json({ error: "not_found" }, 404);
  if (isCrossSite(req)) return json({ error: "forbidden" }, 403);
  if (!key) console.warn("[elevenlabs] ElevenLabs voice is off: set ELEVENLABS_API_KEY on the server.");
  const info: ElevenLabsInfo = { enabled: Boolean(key), limits: { ...LIMITS }, allowlist };
  return json(info);
}

export async function POST(req: Request): Promise<Response> {
  const { agentId, key } = config();
  if (!agentId) return json({ error: "not_found" }, 404);
  if (isCrossSite(req)) return json({ error: "forbidden" }, 403);
  if (!key) return json({ error: "voice_not_configured" }, 503);
  if (overLimit(req)) return json({ error: "rate_limited" }, 429);
  try {
    const res = await fetch(`${ELEVENLABS_API_URL}/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`, {
      headers: { "xi-api-key": key, accept: "application/json" },
      signal: req.signal,
    });
    if (!res.ok) {
      log(`ElevenLabs refused a conversation token: status ${res.status}, ${(await res.text().catch(() => "")).slice(0, 500)}`, key);
      return json({ error: "voice_failed" }, 502);
    }
    const answer = (await res.json().catch(() => ({}))) as { token?: unknown };
    if (typeof answer.token !== "string" || !answer.token) return json({ error: "voice_failed" }, 502);
    // only these fields: whatever else ElevenLabs answers stays on the server
    return json({ token: answer.token, agentId, limits: { ...LIMITS } });
  } catch (err) {
    if (req.signal.aborted) return json({ error: "aborted" }, 499);
    log(`the token request failed: ${String((err as Error)?.message ?? err)}`, key);
    return json({ error: "voice_failed" }, 502);
  }
}
