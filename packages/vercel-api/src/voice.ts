/**
 * The examples' `/api/transcribe` and `/api/speech` as Vercel web handlers: the chat package's voice endpoints behind
 * the same origin check, per-IP limits and daily budget as `/api/chat` (every phrase and every sentence is a paid
 * provider call).
 *
 *   // api/transcribe.ts
 *   export const { GET, POST, OPTIONS } = createVercelTranscriptionRoute({ app: "playground" });
 *   // api/speech.ts
 *   export const { GET, POST, OPTIONS } = createVercelSpeechRoute({ app: "playground" });
 *   // api/realtime.ts
 *   export const { GET, POST, OPTIONS } = createVercelRealtimeRoute({ app: "playground", agents: [shopper] });
 *   // api/elevenlabs.ts (ELEVENLABS_AGENT_ID and ELEVENLABS_API_KEY in the env)
 *   export const { GET, POST, OPTIONS } = createVercelElevenLabsRoute({ app: "playground" });
 */
import {
  type AllowedTool,
  createElevenLabsHandler,
  createRealtimeHandler,
  createSpeechHandler,
  createTranscriptionHandler,
  type ProviderSpeechModel,
  type ProviderTranscriptionModel,
  type RealtimeModelId,
  type RealtimeModelSource,
  type SpeechModelId,
  type TranscriptionModelId,
  type WebAgent,
} from "@webmcp-agents/chat/server";
import type { Observability } from "@webmcp-agents/telemetry/server";
import { budgetGuard, composeGuards, originGuard, rateLimitGuard } from "./guards";
import { createLimiter, type Env } from "./limiter";
import { observabilityFor } from "./telemetry";

/** Options for `createVercelTranscriptionRoute`. */
export interface VercelTranscriptionRouteOptions {
  /** Namespaces the rate-limit keys per app (`<app>:voice:*`, apart from the chat's). */
  app: string;
  /** Default `process.env`. */
  env?: Env;
  /**
   * A `"<provider>/<model>"` id or a model instance. Default: `WEB_AGENTS_TRANSCRIPTION_MODEL`, else the handler's
   * default (`openai/gpt-4o-mini-transcribe`).
   */
  model?: TranscriptionModelId | ProviderTranscriptionModel;
  /** The layer that exports the phrase spans. Default: the instance's shared layer (`observabilityFor(env)`). */
  observability?: Observability;
}

const num = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * The transcription handler behind origin and per-IP guards, with a global daily budget of phrases. Limits, each an
 * env var: `VOICE_RATE_LIMIT_PER_MINUTE` (default 40 phrases), `VOICE_RATE_LIMIT_PER_DAY` (400),
 * `VOICE_RATE_LIMIT_GLOBAL_DAILY` (4000), `WEB_AGENTS_TRANSCRIPTION_MAX_SECONDS` (60). A phrase is a sentence or two,
 * so a minute of dictation is a handful of requests.
 */
export function createVercelTranscriptionRoute({ app, env = process.env, model, observability }: VercelTranscriptionRouteOptions) {
  const perMinute = num(env.VOICE_RATE_LIMIT_PER_MINUTE, 40);
  const perDay = num(env.VOICE_RATE_LIMIT_PER_DAY, 400);
  const globalDaily = num(env.VOICE_RATE_LIMIT_GLOBAL_DAILY, 4000);
  const maxSeconds = num(env.WEB_AGENTS_TRANSCRIPTION_MAX_SECONDS, 60);
  const budget = budgetGuard(createLimiter({ env, prefix: `${app}:voice:global`, limit: globalDaily, window: "1 d", failOpen: false }));
  const handler = createTranscriptionHandler({
    env,
    model: model ?? (env.WEB_AGENTS_TRANSCRIPTION_MODEL?.trim() || undefined),
    maxDurationMs: maxSeconds * 1000,
    guard: composeGuards(
      originGuard(),
      rateLimitGuard(
        createLimiter({ env, prefix: `${app}:voice:minute`, limit: perMinute, window: "1 m", failOpen: true }),
        createLimiter({ env, prefix: `${app}:voice:day`, limit: perDay, window: "1 d", failOpen: true }),
      ),
    ),
    // after the handler's own checks: a refused request (too long, wrong type) never spends the day's budget
    beforeProvider: (req) => budget(req),
    observability: observability ?? observabilityFor(env),
  });
  return { GET: handler, POST: handler, OPTIONS: handler };
}

/** Options for `createVercelSpeechRoute`. */
export interface VercelSpeechRouteOptions {
  /** Namespaces the rate-limit keys per app (`<app>:speech:*`, apart from the chat's and dictation's). */
  app: string;
  /** Default `process.env`. */
  env?: Env;
  /**
   * A `"<provider>/<model>"` id or a model instance. Default: `WEB_AGENTS_SPEECH_MODEL`, else the handler's default
   * (`openai/gpt-4o-mini-tts`).
   */
  model?: SpeechModelId | ProviderSpeechModel;
  /** The provider's voice (`"alloy"`…). Default: `WEB_AGENTS_SPEECH_VOICE`, else the provider's own. */
  voice?: string;
  /** The layer that exports the sentence spans. Default: the instance's shared layer (`observabilityFor(env)`). */
  observability?: Observability;
}

/**
 * Read-aloud's speech handler behind origin and per-IP guards, with a global daily budget of sentences. Limits, each
 * an env var: `SPEECH_RATE_LIMIT_PER_MINUTE` (default 60 sentences), `SPEECH_RATE_LIMIT_PER_DAY` (600),
 * `SPEECH_RATE_LIMIT_GLOBAL_DAILY` (6000), `WEB_AGENTS_SPEECH_MAX_CHARS` (1000 characters per request). The page
 * sends one sentence per request, as it plays, so a long reply is a few requests a minute.
 */
export function createVercelSpeechRoute({ app, env = process.env, model, voice, observability }: VercelSpeechRouteOptions) {
  const perMinute = num(env.SPEECH_RATE_LIMIT_PER_MINUTE, 60);
  const perDay = num(env.SPEECH_RATE_LIMIT_PER_DAY, 600);
  const globalDaily = num(env.SPEECH_RATE_LIMIT_GLOBAL_DAILY, 6000);
  const maxChars = num(env.WEB_AGENTS_SPEECH_MAX_CHARS, 1000);
  const budget = budgetGuard(createLimiter({ env, prefix: `${app}:speech:global`, limit: globalDaily, window: "1 d", failOpen: false }));
  const named = voice ?? (env.WEB_AGENTS_SPEECH_VOICE?.trim() || undefined);
  const handler = createSpeechHandler({
    env,
    model: model ?? (env.WEB_AGENTS_SPEECH_MODEL?.trim() || undefined),
    ...(named !== undefined && { voice: named }),
    maxChars,
    guard: composeGuards(
      originGuard(),
      rateLimitGuard(
        createLimiter({ env, prefix: `${app}:speech:minute`, limit: perMinute, window: "1 m", failOpen: true }),
        createLimiter({ env, prefix: `${app}:speech:day`, limit: perDay, window: "1 d", failOpen: true }),
      ),
    ),
    // after the handler's own checks: a refused request (too long, not JSON) never spends the day's budget
    beforeProvider: (req) => budget(req),
    observability: observability ?? observabilityFor(env),
  });
  return { GET: handler, POST: handler, OPTIONS: handler };
}

/** Options for `createVercelRealtimeRoute`. */
export interface VercelRealtimeRouteOptions {
  /** Namespaces the rate-limit keys per app (`<app>:realtime:*`, apart from the chat's and the other voice routes'). */
  app: string;
  /** Default `process.env`. */
  env?: Env;
  /** The page's agents: their instructions are the sessions' (the browser only names one). The same list as `/api/chat`'s. */
  agents?: readonly WebAgent[];
  /** The tools a session may get (`createRealtimeHandler({ tools })`). The same list as `/api/chat`'s. Default: all. */
  tools?: readonly AllowedTool[];
  /**
   * A `"<provider>/<model>"` id or a realtime source. Default: `WEB_AGENTS_REALTIME_MODEL`, else the handler's default
   * (`openai/gpt-realtime`).
   */
  model?: RealtimeModelId | RealtimeModelSource;
  /** The provider's voice. Default: `WEB_AGENTS_REALTIME_VOICE`, else the provider's own. */
  voice?: string;
}

/**
 * Voice mode's realtime endpoint behind origin and per-IP guards, with a global daily budget of sessions (each is a
 * paid conversation of up to the maximum length). With agents, a request must name one. Limits, each an env var:
 * `REALTIME_RATE_LIMIT_PER_MINUTE` (default 10 requests per IP, GET probes included: a session is a GET and a POST),
 * `REALTIME_RATE_LIMIT_PER_DAY` (60), `REALTIME_RATE_LIMIT_GLOBAL_DAILY` (200 sessions minted, counted only for a
 * request that passed every check), `WEB_AGENTS_REALTIME_MAX_MINUTES` (10, the longest session),
 * `WEB_AGENTS_REALTIME_IDLE_SECONDS` (60).
 */
export function createVercelRealtimeRoute({ app, env = process.env, agents, tools, model, voice }: VercelRealtimeRouteOptions) {
  const perMinute = num(env.REALTIME_RATE_LIMIT_PER_MINUTE, 10);
  const perDay = num(env.REALTIME_RATE_LIMIT_PER_DAY, 60);
  const globalDaily = num(env.REALTIME_RATE_LIMIT_GLOBAL_DAILY, 200);
  const maxMinutes = num(env.WEB_AGENTS_REALTIME_MAX_MINUTES, 10);
  const idleSeconds = num(env.WEB_AGENTS_REALTIME_IDLE_SECONDS, 60);
  const budget = budgetGuard(createLimiter({ env, prefix: `${app}:realtime:global`, limit: globalDaily, window: "1 d", failOpen: false }));
  const named = voice ?? (env.WEB_AGENTS_REALTIME_VOICE?.trim() || undefined);
  const handler = createRealtimeHandler({
    env,
    model: model ?? (env.WEB_AGENTS_REALTIME_MODEL?.trim() || undefined),
    ...(named !== undefined && { voice: named }),
    ...(agents && { agents }),
    ...(tools && { tools }),
    requireAgent: (agents?.length ?? 0) > 0,
    maxDurationMs: maxMinutes * 60_000,
    idleMs: idleSeconds * 1000,
    guard: composeGuards(
      originGuard(),
      rateLimitGuard(
        createLimiter({ env, prefix: `${app}:realtime:minute`, limit: perMinute, window: "1 m", failOpen: true }),
        createLimiter({ env, prefix: `${app}:realtime:day`, limit: perDay, window: "1 d", failOpen: true }),
      ),
    ),
    // after the handler's own checks: a refused request (unknown agent, invalid tools) never spends the day's budget
    beforeProvider: (req) => budget(req),
  });
  return { GET: handler, POST: handler, OPTIONS: handler };
}

/** Options for `createVercelElevenLabsRoute`. */
export interface VercelElevenLabsRouteOptions {
  /** Namespaces the rate-limit keys per app (`<app>:elevenlabs:*`, apart from the chat's and the other voice routes'). */
  app: string;
  /** Default `process.env`. */
  env?: Env;
  /** The ElevenLabs agent (or agents) a page may talk with. Default: `ELEVENLABS_AGENT_ID`. */
  agentId?: string | readonly string[];
  /** The tools `call_page_tool` may reach (`createElevenLabsHandler({ tools })`). The same list as `/api/chat`'s. Default: all. */
  tools?: readonly AllowedTool[];
  /** The `fetch` the token request goes through. Default the global `fetch`. */
  fetch?: typeof fetch;
}

/**
 * Voice mode's ElevenLabs endpoint behind origin and per-IP guards, with a global daily budget of conversations (each
 * token starts a paid conversation). Limits, each an env var: `ELEVENLABS_RATE_LIMIT_PER_MINUTE` (default 10 requests
 * per IP, GET probes included: a session is a GET and a POST), `ELEVENLABS_RATE_LIMIT_PER_DAY` (60),
 * `ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY` (200 tokens, counted only for a request that passed every check),
 * `WEB_AGENTS_ELEVENLABS_MAX_MINUTES` (10, the longest session the page keeps), `WEB_AGENTS_ELEVENLABS_IDLE_SECONDS` (60).
 * Throws without an agent id (`agentId` or `ELEVENLABS_AGENT_ID`).
 */
export function createVercelElevenLabsRoute({ app, env = process.env, agentId, tools, fetch }: VercelElevenLabsRouteOptions) {
  const id = agentId ?? env.ELEVENLABS_AGENT_ID?.trim();
  if (!id || (typeof id !== "string" && !id.length))
    throw new TypeError("[web-agents/vercel-api] createVercelElevenLabsRoute needs agentId or ELEVENLABS_AGENT_ID.");
  const perMinute = num(env.ELEVENLABS_RATE_LIMIT_PER_MINUTE, 10);
  const perDay = num(env.ELEVENLABS_RATE_LIMIT_PER_DAY, 60);
  const globalDaily = num(env.ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY, 200);
  const maxMinutes = num(env.WEB_AGENTS_ELEVENLABS_MAX_MINUTES, 10);
  const idleSeconds = num(env.WEB_AGENTS_ELEVENLABS_IDLE_SECONDS, 60);
  const budget = budgetGuard(
    createLimiter({ env, prefix: `${app}:elevenlabs:global`, limit: globalDaily, window: "1 d", failOpen: false }),
  );
  const handler = createElevenLabsHandler({
    env,
    agentId: id,
    ...(tools && { tools }),
    ...(fetch && { fetch }),
    maxDurationMs: maxMinutes * 60_000,
    idleMs: idleSeconds * 1000,
    guard: composeGuards(
      originGuard(),
      rateLimitGuard(
        createLimiter({ env, prefix: `${app}:elevenlabs:minute`, limit: perMinute, window: "1 m", failOpen: true }),
        createLimiter({ env, prefix: `${app}:elevenlabs:day`, limit: perDay, window: "1 d", failOpen: true }),
      ),
    ),
    // after the handler's own checks: a refused request (no key, an unknown agent) never spends the day's budget
    beforeProvider: (req) => budget(req),
  });
  return { GET: handler, POST: handler, OPTIONS: handler };
}
