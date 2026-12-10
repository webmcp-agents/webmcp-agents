/**
 * The app's ElevenLabs endpoint (D36, R-VOICE-10): it answers a conversation token for the app's ElevenLabs agent, so a
 * private agent can be reached from the browser without the ElevenLabs API key ever leaving the server.
 * `createElevenLabsVoice` in `@webmcp-agents/voice/elevenlabs` calls it.
 *
 * The agent, its model and its prompt live on ElevenLabs: this handler's job is the credential and the rules the page
 * keeps (the tool allowlist, the session bounds). The chat handler's model, instructions and skills do not apply to an
 * ElevenLabs conversation. The page's tools are reached through the two bridge tools (`page_tools`, `call_page_tool`),
 * registered once on the agent by `setupElevenLabsAgent`.
 *
 * ElevenLabs facts used here (checked 2026-12-10):
 * - `GET /v1/convai/conversation/token?agent_id=…` with the `xi-api-key` header answers `{ token, conversation_id }`;
 *   the SDK starts a WebRTC conversation with that token
 *   (https://elevenlabs.io/docs/eleven-agents/api-reference/conversations/get-webrtc-token,
 *   https://elevenlabs.io/docs/eleven-agents/libraries/java-script).
 *
 *   // app/api/elevenlabs/route.ts
 *   const handler = createElevenLabsHandler({ agentId: process.env.ELEVENLABS_AGENT_ID! });
 *   export { handler as GET, handler as POST };
 */
import type { ToolDescriptor } from "../types";
import { type AllowedTool, buildAllowlist } from "./allowlist";
import { maskProviderKeys } from "./models";
import { REALTIME_LIMITS } from "./realtime-handler";
import { isCrossSite, LIMITS, readCappedText } from "./validate";

/** The environment variable that holds the ElevenLabs API key (the same one the `elevenlabs/…` speech models use). */
export const ELEVENLABS_KEY_ENV = "ELEVENLABS_API_KEY";

/** ElevenLabs' API origin. The EU data-residency workspaces use `https://api.eu.residency.elevenlabs.io`. */
export const ELEVENLABS_API_URL = "https://api.elevenlabs.io";

/** A tool the server allows, as GET reports it (a pinned tool with the server's descriptor). */
export interface ElevenLabsAllowedTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** What GET answers: whether a token can be had, for which agents, the bounds and the allowlist. Never a key. */
export interface ElevenLabsEndpointInfo {
  enabled: boolean;
  /** The agent ids a request may name; the first is used when a request names none. */
  agents: string[];
  /** The bounds a session must keep (the engine's own options are capped by these). */
  limits: { maxDurationMs: number; idleMs: number };
  /** The server's tool allowlist, or `null` when it has none (every page tool may be called). */
  allowlist: ElevenLabsAllowedTool[] | null;
}

/** What POST answers: a conversation token for one WebRTC conversation with the agent, and the bounds. */
export interface ElevenLabsTokenResponse {
  /** The conversation token (`Conversation.startSession({ conversationToken })`). */
  token: string;
  /** The agent the token is for. */
  agentId: string;
  limits: { maxDurationMs: number; idleMs: number };
}

/** What `beforeProvider` knows of the conversation it may refuse. */
export interface ElevenLabsRequestContext {
  /** The ElevenLabs agent the token would be for. */
  agentId: string;
}

/** Options for {@link createElevenLabsHandler}. */
export interface ElevenLabsHandlerOptions {
  /**
   * The ElevenLabs agent (or agents) a page may start a conversation with, e.g. `"agent_01…"`. A request naming another
   * id is refused (400); a request naming none gets the first. Required.
   */
  agentId: string | readonly string[];
  /**
   * The tools a page may run for the agent, as in `createChatHandler({ tools })`: tools from `defineWebTool` or tool
   * ids. Reported by GET and kept by the browser engine: `call_page_tool` refuses anything else. Default: not set, every
   * page tool the page's agent may use can be called.
   */
  tools?: readonly AllowedTool[];
  /** Where `ELEVENLABS_API_KEY` comes from. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /** ElevenLabs' API origin. Default `https://api.elevenlabs.io` (`ELEVENLABS_API_URL`). */
  baseUrl?: string;
  /** The `fetch` the token request goes through. Default the global `fetch`. */
  fetch?: typeof fetch;
  /**
   * Runs right after the cross-site check, before any work; return a Response to refuse (rate limits per IP, a session
   * check). A public deployment needs one: every token starts a paid conversation.
   */
  guard?: (req: Request) => Promise<Response | undefined> | Response | undefined;
  /**
   * Runs after the request passed every check, right before ElevenLabs is asked for a token; return a Response to
   * refuse. The place for a daily budget of conversations: a request refused anyway never reaches it.
   */
  beforeProvider?: (req: Request, context: ElevenLabsRequestContext) => Promise<Response | undefined> | Response | undefined;
  /**
   * The longest session, in ms; the engine's own `maxDurationMs` is capped by it. Default 600000 (10 minutes). Enforced
   * by the page; the agent's own "max conversation duration" on ElevenLabs is the bound a script cannot pass.
   */
  maxDurationMs?: number;
  /** Silence (both sides) that ends a session, in ms; the engine's own `idleMs` is capped by it. Default 60000. */
  idleMs?: number;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** An ElevenLabs agent id as the API takes it (`agent_…`, or an older bare id): letters, digits, `_` and `-`. */
const AGENT_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** The key from `env`, or undefined when it is missing or blank. */
export function elevenLabsKey(env: Record<string, string | undefined>): string | undefined {
  const key = env[ELEVENLABS_KEY_ENV]?.trim();
  return key ? key : undefined;
}

/**
 * `text` with every provider key masked, and the ElevenLabs key as it was sent: `elevenLabsKey` trims it, so a value
 * set with a trailing newline would not match the raw variable `maskProviderKeys` looks for.
 */
export function maskElevenLabsKey(text: string, env: Record<string, string | undefined>): string {
  const masked = maskProviderKeys(text, env);
  const key = elevenLabsKey(env);
  return key && key.length >= 8 ? masked.split(key).join("[REDACTED]") : masked;
}

/**
 * The ElevenLabs endpoint (D36, R-VOICE-10). GET says whether it can answer a token (`ElevenLabsEndpointInfo`; never a
 * variable name, never the key). POST, body `{ agentId? }`, answers `ElevenLabsTokenResponse`.
 *
 * Refusals, as JSON `{ error }`: 403 `forbidden` (cross-site), 405, 413 `request_too_large`, 400 `bad_request` (not
 * JSON, an agent id not configured), 503 `voice_not_configured` (`ELEVENLABS_API_KEY` missing: the server log names
 * it, the response never does), 502 `voice_failed` (ElevenLabs refused: the log holds its answer with every key masked,
 * the response nothing of it), 499 `aborted`, and whatever `guard` / `beforeProvider` answer.
 *
 * Nothing a person says reaches this handler (the browser talks to ElevenLabs directly), and it records no telemetry.
 *
 * @example
 * // app/api/elevenlabs/route.ts (Next.js)
 * import { createElevenLabsHandler } from "@webmcp-agents/chat/server";
 * const handler = createElevenLabsHandler({ agentId: process.env.ELEVENLABS_AGENT_ID!, guard: rateLimit });
 * export { handler as GET, handler as POST };
 */
export function createElevenLabsHandler(opts: ElevenLabsHandlerOptions): (req: Request, ...host: unknown[]) => Promise<Response> {
  const agents = (typeof opts.agentId === "string" ? [opts.agentId] : [...(opts.agentId ?? [])]).map((id) => id.trim());
  if (!agents.length || agents.some((id) => !AGENT_ID.test(id)))
    throw new TypeError('[web-agents/elevenlabs] createElevenLabsHandler needs agentId: your ElevenLabs agent\'s id (e.g. "agent_01…").');
  const env = opts.env ?? (typeof process === "undefined" ? {} : process.env);
  const baseUrl = (opts.baseUrl ?? ELEVENLABS_API_URL).replace(/\/+$/, "");
  const fetchImpl = opts.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const limits = {
    maxDurationMs: positive(opts.maxDurationMs, REALTIME_LIMITS.maxDurationMs, "maxDurationMs"),
    idleMs: positive(opts.idleMs, REALTIME_LIMITS.idleMs, "idleMs"),
  };
  const allowlist = opts.tools ? buildAllowlist(opts.tools, []) : undefined;
  const allowed: ElevenLabsAllowedTool[] | null = allowlist
    ? [...allowlist].map(([name, pinned]: [string, ToolDescriptor | null]) =>
        pinned ? { name, description: pinned.description, inputSchema: pinned.inputSchema as Record<string, unknown> } : { name },
      )
    : null;
  const logged = new Set<string>();
  /** A server log line, keys masked; `once` lines are written once per message (only they are remembered). */
  const log = (line: string, level: "warn" | "error" = "warn", once = true): void => {
    if (once) {
      if (logged.has(line)) return;
      logged.add(line);
    }
    console[level](`[web-agents/elevenlabs] ${maskElevenLabsKey(line, env)}`);
  };
  const missingKey = `ElevenLabs voice is off: set ${ELEVENLABS_KEY_ENV} on the server.`;

  return async (req) => {
    // ---------- 1. method, origin and the app's guard: before any work ----------
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (isCrossSite(req)) return json({ error: "forbidden", message: "Cross-site requests are not allowed." }, 403);
    const blocked = await opts.guard?.(req);
    if (blocked) return blocked;
    const key = elevenLabsKey(env);

    if (req.method === "GET") {
      // the page probes GET first and never POSTs once it reads `enabled: false`: name the missing key here (once)
      if (!key) log(missingKey);
      const info: ElevenLabsEndpointInfo = { enabled: Boolean(key), agents, limits, allowlist: allowed };
      return json(info);
    }

    // ---------- 2. configured: the variable is named in the log only ----------
    if (!key) {
      log(missingKey);
      return json({ error: "voice_not_configured" }, 503);
    }

    // ---------- 3. the request: which agent, nothing else ----------
    const text = await readCappedText(req, LIMITS.bodyBytes);
    if (text === null) return json({ error: "request_too_large", message: "Request body too large" }, 413);
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      return json({ error: "bad_request", message: "Body is not JSON" }, 400);
    }
    const asked =
      (typeof body === "object" && body !== null ? (body as { agentId?: unknown }).agentId : undefined) ??
      new URL(req.url).searchParams.get("agentId");
    if (asked !== undefined && asked !== null && typeof asked !== "string")
      return json({ error: "bad_request", message: "agentId must be a string." }, 400);
    const agentId = asked ? asked.trim() : agents[0]!;
    if (!agents.includes(agentId))
      return json(
        { error: "bad_request", message: `Unknown agent "${agentId.slice(0, 128)}": add it to createElevenLabsHandler({ agentId }).` },
        400,
      );

    // ---------- 4. the app's last word before a paid conversation (a budget) ----------
    const refused = await opts.beforeProvider?.(req, { agentId });
    if (refused) return refused;
    if (req.signal.aborted) return json({ error: "aborted" }, 499);

    // ---------- 5. the token ----------
    try {
      const res = await fetchImpl(`${baseUrl}/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`, {
        method: "GET",
        headers: { "xi-api-key": key, accept: "application/json" },
        signal: req.signal,
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 500);
        log(`ElevenLabs refused a conversation token for ${agentId}: status ${res.status}${detail ? `, ${detail}` : ""}`, "error", false);
        return json({ error: "voice_failed" }, 502);
      }
      const answer = (await res.json().catch(() => ({}))) as { token?: unknown };
      if (typeof answer.token !== "string" || !answer.token) {
        log(`ElevenLabs answered no conversation token for ${agentId}.`, "error", false);
        return json({ error: "voice_failed" }, 502);
      }
      if (req.signal.aborted) return json({ error: "aborted" }, 499);
      // only these fields: whatever else ElevenLabs answers stays on the server
      const response: ElevenLabsTokenResponse = { token: answer.token, agentId, limits };
      return json(response);
    } catch (err) {
      if ((err as { name?: string }).name === "AbortError" || req.signal.aborted) return json({ error: "aborted" }, 499);
      log(`the ElevenLabs token request failed: ${String((err as Error)?.message ?? err)}`, "error", false);
      return json({ error: "voice_failed" }, 502);
    }
  };
}

/** A positive finite option, or its default; anything else throws at start. */
function positive(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`[web-agents/elevenlabs] ${name} must be a positive number of ms.`);
  return value;
}
