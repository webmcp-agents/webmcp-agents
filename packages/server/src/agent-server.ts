/**
 * `createWebMCPAgentServer`: one server for everything a page's agents need from the backend, created by one call and
 * mounted in any framework. It returns `{ fetch, GET, POST, OPTIONS }`, all bound to one router:
 *
 *   export default createWebMCPAgentServer({ agents: [shopper], models: { fast, smart } });            // Bun, Deno, Hono
 *   export const { GET, POST, OPTIONS } = createWebMCPAgentServer({ … });                             // Next.js
 *
 * `GET <base>` is the manifest (and starts the session); `POST <base>/chat`, `/transcribe`, `/speech`, `/realtime`,
 * `/telemetry` the features, each on only when its options are given. Every request goes through the same pipeline, cheapest refusal
 * first: origin → `guard` → session → `limits` → body validation → `before` → the feature. The features are today's
 * handlers (the chat core, the voice handlers) built once from the shared options.
 */
import { createRedactor, getRedactor, type RedactOptions, type Redactor } from "@webmcp-agents/core/redact";
import { type WebAgent } from "@webmcp-agents/core/agent";
import { flattenWebAgents } from "@webmcp-agents/core/internal";
import type { SkillSources } from "./skills/registry";
import { agentToolsFor, catalogIds } from "./allowlist";
import { type AgentServerSessionOptions, createServerSessions } from "./challenge";
import { createChatCore, DEFAULT_MODEL } from "./handler";
import { type AgentServerLimits, createLimiter } from "./limits";
import { type AgentServerManifest, buildManifest } from "./manifest";
import { isDev } from "./model-error";
import { type LanguageModelInstance, maskProviderKeys, providerKeyNames, voiceModelAvailability } from "./models";
import { createRealtimeCore, DEFAULT_REALTIME_MODEL, type RealtimeHandlerOptions, type RealtimeModelSource } from "./realtime-handler";
import { type AgentServerFeature, basePathOf, routeOf } from "./router";
import { type ResolvedServerModel, resolveServerModels, type ServerModel } from "./server-models";
import { createSpeechHandler, DEFAULT_SPEECH_MODEL, type SpeechHandlerOptions } from "./speech-handler";
import {
  createTranscriptionHandler,
  DEFAULT_TRANSCRIPTION_MODEL,
  TRANSCRIPTION_LIMITS,
  type TranscriptionHandlerOptions,
  type VoiceObservability,
} from "./transcription-handler";
import { chatRequestSchema, isCrossSite, LIMITS, readCappedText } from "./validate";
import { createSealer, randomSecret } from "./sealed";
import { checkServerTools, type ServerTool } from "./server-tools";
import { defineObservability } from "./observability/observability";
import type { ObservabilityConfig } from "./observability/types";
import type { ChatObservability } from "./telemetry";

/** Options every route shares, given once: never repeated per feature. */
type Shared = "guard" | "env" | "beforeProvider" | "waitUntil" | "redact" | "observability" | "agents";

/** Transcription's own options (`voice.transcription`): the model and the phrase bounds. */
export type TranscriptionFeatureOptions = Omit<TranscriptionHandlerOptions, Shared>;
/** Read-aloud's own options (`voice.speech`): the model, the voice, the text bound. */
export type SpeechFeatureOptions = Omit<SpeechHandlerOptions, Shared>;
/**
 * Realtime voice's own options (`voice.realtime`): the one realtime model the server mints sessions for, and the
 * session's bounds. The agents, and each agent's tool list, are the server's: a session gets only the tools of the agent
 * that asked for it (R-VOICE-8).
 *
 * @example
 * realtime: { provider: "openai", model: "gpt-realtime", voice: "marin" }
 */
export interface RealtimeFeatureOptions extends Omit<RealtimeHandlerOptions, Shared | "model" | "tools" | "requireAgent"> {
  /** The provider that mints the credential (`"openai"`, `"google"`). With `model` a string, the id is `<provider>/<model>`. */
  provider?: string;
  /**
   * The provider's realtime model (`"gpt-realtime"`), a full `"<provider>/<model>"` id without `provider`, or a
   * {@link RealtimeModelSource} the app built. Default: env `WEB_AGENTS_REALTIME_MODEL`, else `"openai/gpt-realtime"`.
   */
  model?: string | RealtimeModelSource;
}

/**
 * The `telemetry` option: the layer's configuration (`{ serviceName }`, the server builds the layer), `true` for the
 * defaults from `OTEL_*`, or a layer built already (`defineObservability()`).
 */
export type AgentServerTelemetry = true | ObservabilityConfig | TelemetryLayer;

/** An observability layer that also serves the browser's relay: what the `telemetry` option builds. */
interface TelemetryLayer extends ChatObservability, VoiceObservability {
  /** False when the layer's configuration resolves to off: the manifest then says telemetry is off. Default on. */
  readonly enabled?: boolean;
  /** The handler that accepts the browser's spans, served at `POST <base>/telemetry`. */
  relay(): (req: Request, ...host: unknown[]) => Promise<Response>;
}

/**
 * The voice features, each off unless given: `true` for the defaults (the model from `WEB_AGENTS_TRANSCRIPTION_MODEL`,
 * `WEB_AGENTS_SPEECH_MODEL`, `WEB_AGENTS_REALTIME_MODEL`, else the handler's default) or that feature's own options.
 */
export interface AgentServerVoiceOptions {
  /** `POST <base>/transcribe`: dictation. Default off. */
  transcription?: boolean | TranscriptionFeatureOptions;
  /** `POST <base>/speech`: read-aloud. Default off. */
  speech?: boolean | SpeechFeatureOptions;
  /** `POST <base>/realtime`: a short-lived credential for realtime voice mode (`{ provider, model }`). Default off. */
  realtime?: boolean | RealtimeFeatureOptions;
}

/** The feature a `before` call is about: the route's last segment. */
export type BeforeFeature = Exclude<AgentServerFeature, "telemetry">;

/** What `before` gets besides the request. */
export interface BeforeContext {
  /** The route: `"chat"`, `"transcribe"`, `"speech"` or `"realtime"`. */
  feature: BeforeFeature;
  /** The request's session id, with sessions on: key per-session budgets on it. */
  session?: string;
}

/** A hook that may refuse a request: return a `Response` to send it instead, or nothing to go on. */
export type RequestHook<C extends unknown[] = []> = (req: Request, ...context: C) => Promise<Response | undefined> | Response | undefined;

/** What `createWebMCPAgentServer` takes. Every feature is off unless its options are given. */
export interface AgentServerOptions<M extends Readonly<Record<string, ServerModel>> = Readonly<Record<string, ServerModel>>> {
  /**
   * The agents the page may name (`defineWebAgent`), sub-agents included: the server's trusted copy of their
   * instructions, and each agent's `tools` and `ui` are its allowlist. A request naming another id is refused (400).
   * Without agents the model may use every page tool (logged once in development). Turns chat on.
   */
  agents?: readonly WebAgent[];
  /**
   * The models, by names the app chooses; the first is the default. The page sends a name, never a provider or an id;
   * an unknown name is `400 model_not_allowed`. Each provider is checked when the server is created (a misspelt one
   * throws with the closest), and a missing key is named once in the log and turns that model off. Turns chat on.
   * Default: one model named `"default"`, from `WEB_AGENTS_MODEL`, else Claude Opus.
   *
   * @example
   * models: { fast: { provider: "openai", model: "gpt-5.5" }, smart: { provider: "anthropic", model: "claude-sonnet-5-5" } }
   */
  models?: M;
  /** Agent skills, as `createWebMCPAgentServer({ skills })` takes them. Default none. */
  skills?: SkillSources;
  /**
   * Tools that run on the server (`defineServerTool`), named by id in an agent's `tools` (an agent without a list gets
   * them all). Their code never reaches the browser, and their results reach it only sealed to the visitor's session,
   * with the redacted `display` line. Ids are checked at start-up: two tools with one id, or an id the skill tools
   * use, throw. A page tool with a server tool's id is dropped. Default none.
   *
   * @example
   * tools: [checkStock, refundOrder],
   */
  tools?: readonly ServerTool[];
  /** The voice features. Default none. */
  voice?: AgentServerVoiceOptions;
  /**
   * Sessions: on by default. The manifest `GET` sets a signed httpOnly cookie scoped to the base path, and every
   * `POST` without a valid one is `401 session_required`. The secret comes from `WEB_AGENTS_SESSION_SECRET` (required
   * in production). `false` turns sessions off.
   */
  session?: false | AgentServerSessionOptions;
  /** Origin, rate and budget limits, counted in `limits.store` (in memory by default). Default: no limit. */
  limits?: AgentServerLimits;
  /**
   * Runs on every request after the origin check and before the session check; a `Response` it returns is sent. For
   * any rule `limits` does not cover (a blocked network, an auth check). Default none.
   */
  guard?: RequestHook;
  /**
   * Runs before each model call and each transcription, speech or realtime provider call, after the request is
   * validated; a `Response` it returns is sent instead of the call. Per-feature budgets go here. Default none.
   */
  before?: RequestHook<[context: BeforeContext]>;
  /** Where provider keys, `WEB_AGENTS_*` and `NODE_ENV` are read. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /**
   * The server's redaction rules for everything it logs and every error it sends, on every route: options or a ready
   * `Redactor`. Default: the process's redactor (`getRedactor()`).
   */
  redact?: RedactOptions | Redactor;
  /** Keeps work alive after a response is sent (a host's `waitUntil`, Next.js's `after`). Default: found on its own. */
  waitUntil?: (promise: Promise<unknown>) => void;
  /**
   * Called once, when the server is created, with each key value it reads (provider keys, the session secret), so a
   * framework can taint it: `onSecret: (value) => taint("The API key never leaves the server.", process, value)`.
   */
  onSecret?: (value: string) => void;
  /** What the public manifest shows. `models: false` leaves the model names out (the chat then shows no switcher). */
  manifest?: { models?: boolean };
  /**
   * Telemetry for every route: each chat step's spans (a server tool's `execute_tool` span under its step), one span
   * per transcription or speech request, and the browser's relay at `POST <base>/telemetry`, which the manifest
   * announces. Pass the layer's configuration: `{ serviceName }`, or `true` for the defaults from `OTEL_*`.
   * Default none: nothing is exported, `/telemetry` answers 404 and the manifest's `telemetry.enabled` is false.
   *
   * @example
   * telemetry: { serviceName: "field-store" },
   */
  telemetry?: AgentServerTelemetry;
}

/** The server: one router behind `fetch` and the method handlers, so it mounts as a default export or a route file. */
export interface WebMCPAgentServer<M extends Readonly<Record<string, ServerModel>> = Readonly<Record<string, ServerModel>>> {
  /** Serve any route: what Bun, Deno, Hono, a Worker, React Router and RelKit call. */
  fetch(req: Request, ...host: unknown[]): Promise<Response>;
  /** The manifest (`GET <base>`), for a route file's named export. */
  GET(req: Request, ...host: unknown[]): Promise<Response>;
  /** The features (`POST <base>/<feature>`). */
  POST(req: Request, ...host: unknown[]): Promise<Response>;
  /** Preflight. */
  OPTIONS(req: Request, ...host: unknown[]): Promise<Response>;
  /** The manifest the server serves, built when it was created. */
  readonly manifest: AgentServerManifest;
  /**
   * Type only (undefined at runtime): the `models` given, so the page can type `model` from the server's names with a
   * type-only import (`keyof typeof server["~models"]`).
   */
  readonly "~models": M;
}

/**
 * What `webMCPAgents` (the Vite plugin) reads from a server it loaded, under a symbol so it is on no public type: the
 * model ids to check against the providers' lists when `vite dev` starts (R-MODEL-14), and the env they are read from.
 */
export const SERVER_DEV_INFO: unique symbol = Symbol.for("webmcp-agents.server-dev-info") as never;

/** The value under {@link SERVER_DEV_INFO}. */
export interface ServerDevInfo {
  /** Every `"<provider>/<model>"` id the server may run (its models). Instances are left out. */
  modelIds: string[];
  env: Record<string, string | undefined>;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });

/** The response with a `Set-Cookie` added (a copy: a streamed response's headers may be immutable). */
const withCookie = (res: Response, cookie: string | undefined): Response => {
  if (!cookie) return res;
  const headers = new Headers(res.headers);
  headers.append("set-cookie", cookie);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
};

/** The env var each voice kind reads its default model from. */
const VOICE_MODEL_ENV = {
  transcription: ["WEB_AGENTS_TRANSCRIPTION_MODEL", DEFAULT_TRANSCRIPTION_MODEL],
  speech: ["WEB_AGENTS_SPEECH_MODEL", DEFAULT_SPEECH_MODEL],
  realtime: ["WEB_AGENTS_REALTIME_MODEL", DEFAULT_REALTIME_MODEL],
} as const;

/** Whether a voice feature's model can run, and its provider: what the manifest says. Throws for a bad id, as the handler does. */
function voiceStatus(
  kind: keyof typeof VOICE_MODEL_ENV,
  model: unknown,
  env: Record<string, string | undefined>,
): { enabled: boolean; provider: string; message: string } {
  if (typeof model === "object" && model !== null) {
    return { enabled: true, provider: String((model as { provider?: string }).provider ?? "custom").split(".")[0]!, message: "" };
  }
  const [name, fallback] = VOICE_MODEL_ENV[kind];
  const id = (typeof model === "string" ? model.trim() : env[name]?.trim()) || fallback;
  const { enabled, provider, message } = voiceModelAvailability(id, kind, env);
  return { enabled, provider, message };
}

/** The realtime model a feature's options name: `<provider>/<model>`, a full id, the app's source, or the env default. */
function realtimeModelOf(options: RealtimeFeatureOptions | undefined): RealtimeHandlerOptions["model"] {
  const model = options?.model;
  const provider = options?.provider?.trim();
  if (provider && typeof model !== "string") {
    throw new TypeError(
      `[webmcp-agents] voice.realtime names the provider "${provider}" but no model: add one, e.g. { provider: "openai", model: "gpt-realtime" }.`,
    );
  }
  if (model === undefined || typeof model === "object") return model;
  return (provider ? `${provider.toLowerCase()}/${model.trim()}` : model.trim()) as RealtimeHandlerOptions["model"];
}

/**
 * Create the server. Throws at start-up for what would fail every request: a misspelt provider, a bad model name, a
 * missing session secret in production (`WEB_AGENTS_SESSION_SECRET`), a skill an agent names that is not there.
 *
 * @example
 * export default createWebMCPAgentServer({
 *   agents: [shopper],
 *   models: { fast: { provider: "openai", model: "gpt-5.5" } },
 *   voice: { transcription: true, speech: true },
 *   limits: { origin: "same", perMinute: 30, daily: 3000 },
 * });
 */
export function createWebMCPAgentServer<const M extends Readonly<Record<string, ServerModel>> = Readonly<Record<string, ServerModel>>>(
  options: AgentServerOptions<M> = {},
): WebMCPAgentServer<M> {
  const env = options.env ?? (typeof process === "undefined" ? {} : process.env);
  const own = options.redact === undefined || typeof options.redact === "function" ? options.redact : createRedactor(options.redact);
  const telemetry = telemetryLayer(options.telemetry, env, own);
  const redactor = (): Redactor => own ?? getRedactor();
  const clean = (line: string): string => maskProviderKeys(redactor().text(line), env);
  const info = (line: string): void => console.info(`[webmcp-agents] ${clean(line)}`);
  const warn = (line: string): void => console.warn(`[webmcp-agents] ${clean(line)}`);

  // ---------- 1. secrets: handed to the app's taint before anything else reads them ----------
  if (options.onSecret) {
    const sessionSecret = options.session === false ? undefined : (options.session?.secret ?? env.WEB_AGENTS_SESSION_SECRET);
    const values = new Set([...providerKeyNames().map((name) => env[name]), sessionSecret].filter((v): v is string => !!v));
    for (const value of values) options.onSecret(value);
  }

  // ---------- 2. agents, models, the allowlist ----------
  const registry = flattenWebAgents(options.agents ?? []);
  const chatOn = options.agents !== undefined || options.models !== undefined;
  const models: ResolvedServerModel[] = chatOn ? resolveServerModels(options.models, env, DEFAULT_MODEL) : [];
  const byName = new Map(models.map((m) => [m.name, m]));
  const names = models.map((m) => m.name);
  for (const m of models) if (!m.enabled) warn(`The model "${m.name}" is off: ${m.message}`);
  // an agent's own model names one of these (R-AGENT-8)
  for (const agent of registry.values()) {
    if (agent.model === undefined || byName.has(agent.model)) continue;
    throw new TypeError(
      `[webmcp-agents] The agent "${agent.id}" names the model ${JSON.stringify(agent.model)}, which this server does not define. Its models: ${names.join(", ")}.`,
    );
  }
  if (chatOn && registry.size === 0 && isDev()) info("No agents registered: the model can use every page tool.");
  const allowlist = { agents: registry, catalog: catalogIds(registry.values()) };
  // ---------- server tools: ids checked now; results sealed with the session secret (D9, D10) ----------
  const serverTools = checkServerTools(options.tools);
  const sealSecret = (options.session === false ? undefined : (options.session?.secret ?? env.WEB_AGENTS_SESSION_SECRET)) ?? randomSecret();
  const sealer = serverTools.size ? createSealer(sealSecret) : undefined;
  /** The model each forwarded chat request runs, picked by the router. */
  const picks = new WeakMap<Request, string | LanguageModelInstance | undefined>();
  /** The output cap of each forwarded chat request's model, when its entry sets one. */
  const caps = new WeakMap<Request, number | undefined>();
  const chat = chatOn
    ? createChatCore(
        {
          model: models[0]!.model,
          agents: options.agents,
          skills: options.skills,
          env,
          redact: options.redact,
          waitUntil: options.waitUntil,
          observability: telemetry,
        },
        {
          modelOf: (req) => picks.get(req),
          maxOutputTokensOf: (req) => caps.get(req),
          toolsFor: (agent, offered) => agentToolsFor(agent, offered, allowlist),
          ...(sealer && { serverTools: { tools: serverTools, sealer, sessionOf: (req: Request) => sessionOf.get(req) } }),
        },
      )
    : undefined;

  // ---------- 3. sessions and limits ----------
  const sessions = createServerSessions(options.session, env, basePathOf, info);
  const limiter = options.limits ? createLimiter(options.limits, warn) : undefined;
  /** The session of each request a feature handles, for `before` (voice handlers pass the same request along). */
  const sessionOf = new WeakMap<Request, string | undefined>();
  const before = (feature: BeforeFeature) => (req: Request) => options.before?.(req, { feature, session: sessionOf.get(req) });

  // ---------- 4. voice: today's handlers behind the router, with the shared options ----------
  const voice = options.voice ?? {};
  /** A feature's own options: `true` is the defaults, `false` or nothing is off. */
  const featureOptions = <T extends object>(value: boolean | T | undefined): T | undefined =>
    value === true ? ({} as T) : value ? (value as T) : undefined;
  const transcription = featureOptions(voice.transcription);
  const speech = featureOptions(voice.speech);
  const realtime = featureOptions(voice.realtime);
  const realtimeModel = realtimeModelOf(realtime);
  const shared = { env, waitUntil: options.waitUntil, redact: options.redact };
  // server spans for every feature: the same layer the chat route gets
  const observed = telemetry && { observability: telemetry };
  type Feature = (req: Request, host: unknown[]) => Promise<Response>;
  const asFeature =
    (handler: (req: Request, ...host: unknown[]) => Promise<Response>): Feature =>
    (req, host) =>
      handler(req, ...host);
  const features: Partial<Record<AgentServerFeature, Feature>> = {};
  if (transcription) {
    features.transcribe = asFeature(
      createTranscriptionHandler({ ...transcription, ...shared, ...observed, beforeProvider: before("transcribe") }),
    );
  }
  if (speech) {
    features.speech = asFeature(createSpeechHandler({ ...speech, ...shared, ...observed, beforeProvider: before("speech") }));
  }
  if (realtime) {
    const { provider: _provider, model: _model, ...bounds } = realtime;
    // the server's agents, and the chat's own tool rule: a session gets only the requesting agent's tools (R-VOICE-8)
    features.realtime = asFeature(
      createRealtimeCore(
        { ...bounds, ...shared, model: realtimeModel, agents: options.agents, beforeProvider: before("realtime") },
        {
          toolsFor: (agent, offered) => agentToolsFor(agent, offered, allowlist).filter((t) => !serverTools.has(t.name)),
          registerWith: "createWebMCPAgentServer({ agents })",
        },
      ),
    );
  }
  // ---------- the relay: the browser's spans, through the same layer (R-SRV-10, R-EXP-8) ----------
  if (telemetry) features.telemetry = asFeature(telemetry.relay());

  // ---------- 5. the manifest, built once ----------
  const voiceInfo = {
    transcription: transcription && voiceStatus("transcription", transcription.model, env),
    speech: speech && voiceStatus("speech", speech.model, env),
    realtime: realtime && voiceStatus("realtime", realtimeModel, env),
  };
  for (const [kind, status] of Object.entries(voiceInfo)) if (status && !status.enabled) warn(`${kind} is off: ${status.message}`);
  const challenge = options.session === false ? undefined : options.session?.challenge;
  const manifest = buildManifest({
    agents: [...registry.keys()],
    chat: { on: chatOn, enabled: models[0]?.enabled ?? false, names, showModels: options.manifest?.models !== false },
    transcription: voiceInfo.transcription && {
      enabled: voiceInfo.transcription.enabled,
      maxDurationMs: transcription?.maxDurationMs ?? TRANSCRIPTION_LIMITS.durationMs,
    },
    speech: voiceInfo.speech && { enabled: voiceInfo.speech.enabled },
    realtime: voiceInfo.realtime && { enabled: voiceInfo.realtime.enabled, provider: voiceInfo.realtime.provider },
    telemetry: { enabled: !!telemetry && telemetry.enabled !== false },
    session: {
      required: !!sessions,
      ...(challenge && { challenge: challenge.public }),
    },
  });
  const manifestBody = JSON.stringify(manifest);

  // ---------- 6. chat: the body read once, the agent and the model checked, then the core ----------
  const runChat: Feature = async (req, host) => {
    if (!req.headers.get("content-type")?.includes("application/json")) {
      return json({ error: "bad_request", message: "Send JSON (content-type: application/json)" }, 415);
    }
    const text = await readCappedText(req, LIMITS.bodyBytes);
    if (text === null) return json({ error: "bad_request", message: "Request body too large" }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "bad_request", message: "Body is not JSON" }, 400);
    }
    const headers = new Headers(req.headers);
    headers.delete("content-length");
    const forward = new Request(req.url, { method: "POST", headers, body: text, signal: req.signal });
    const parsed = chatRequestSchema.safeParse(body);
    // the core answers an invalid body itself, with the issues
    if (!parsed.success) return chat!(forward, ...host);
    const agentId = parsed.data.agent;
    const agent = agentId ? registry.get(agentId) : undefined;
    if (agentId && !agent) {
      return json(
        {
          error: "bad_request",
          reason: "unknown_agent",
          message: `Unknown agent "${agentId}": register it with createWebMCPAgentServer({ agents }).`,
        },
        400,
      );
    }
    const asked = (body as { model?: unknown }).model;
    if (asked !== undefined && (typeof asked !== "string" || !byName.has(asked))) {
      return json(
        {
          error: "model_not_allowed",
          message: `This server has no model named ${JSON.stringify(String(asked).slice(0, 64))}. Its models: ${names.join(", ")}.`,
          allowed: names,
        },
        400,
      );
    }
    // an agent's own model (checked at start-up), else the request's, else the default
    const entry = byName.get(agent?.model ?? (asked as string | undefined) ?? names[0]!);
    // the missing key was named in the log at start-up, once
    if (entry && !entry.enabled) {
      return json({ error: "chat_disabled", message: clean(entry.message) }, 503);
    }
    sessionOf.set(forward, sessionOf.get(req));
    const refused = await before("chat")(forward);
    if (refused) return refused;
    picks.set(forward, entry?.model);
    caps.set(forward, entry?.maxOutputTokens);
    return chat!(forward, ...host);
  };
  if (chat) features.chat = runChat;

  // ---------- 7. the router: origin → guard → session → limits → the feature ----------
  const warnedIssue = new Set<string>();
  const issue = async (req: Request, renew?: Parameters<NonNullable<typeof sessions>["issue"]>[1]): Promise<string | undefined> => {
    try {
      return await sessions!.issue(req, renew);
    } catch (err) {
      // a challenge's `verify` that throws starts no session; said once
      if (!warnedIssue.has("issue")) {
        warnedIssue.add("issue");
        warn(`Starting a session failed (logged once): ${redactor().error(err)}`);
      }
      return undefined;
    }
  };

  const handle = async (req: Request, host: unknown[]): Promise<Response> => {
    const route = routeOf(req);
    if (route.kind === "missing") return json({ error: "not_found" }, 404);
    if (route.kind === "method") return json({ error: "method_not_allowed" }, 405, { allow: route.allow });
    if (route.kind === "options") return new Response(null, { status: 204 });
    const feature = route.kind === "feature" ? features[route.feature] : undefined;
    if (route.kind === "feature" && !feature) return json({ error: "not_found", message: `${route.feature} is off on this server.` }, 404);

    if (isCrossSite(req)) return json({ error: "forbidden", message: "Cross-site requests are not allowed." }, 403);
    if (options.limits?.origin === "same" && req.method === "POST" && req.headers.get("origin") !== new URL(req.url).origin) {
      return json({ error: "forbidden_origin", message: "Send the page's own Origin." }, 403);
    }
    const blocked = await options.guard?.(req);
    if (blocked) return blocked;

    if (route.kind === "manifest") {
      const res = new Response(manifestBody, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
      if (!sessions) return res;
      // the page's first request: start a session (the challenge decides), or keep the one it has (renewed when due)
      const current = await sessions.read(req);
      if (!current) return withCookie(res, await issue(req));
      return withCookie(res, sessions.due(current) ? await issue(req, current) : undefined);
    }

    let session: Awaited<ReturnType<NonNullable<typeof sessions>["read"]>>;
    if (sessions) {
      session = await sessions.read(req);
      if (!session)
        return json({ error: "session_required", message: "No session: GET the server's base path first (the page does)." }, 401);
    }
    // the relay is not a paid call: the page's spans never spend the chat's budget
    const limited = route.kind === "feature" && route.feature === "telemetry" ? undefined : await limiter?.check(req, session?.id);
    if (limited) return limited;
    sessionOf.set(req, session?.id);
    const renewal = session && sessions!.due(session) ? await issue(req, session) : undefined;
    return withCookie(await feature!(req, host), renewal);
  };

  const fetch = async (req: Request, ...host: unknown[]): Promise<Response> => {
    try {
      return await handle(req, host);
    } catch (err) {
      // the message only, redacted: never the request (its body holds the conversation)
      console.error(`[webmcp-agents] request failed: ${clean(redactor().error(err))}`);
      return json({ error: "server_error", message: "The server had a problem answering. Try again." }, 500);
    }
  };

  const server: WebMCPAgentServer<M> = {
    fetch,
    GET: fetch,
    POST: fetch,
    OPTIONS: fetch,
    manifest,
    "~models": undefined as unknown as M,
  };
  // for the dev plugin's model check: not enumerable, so it never shows up in a spread or a log of the server
  const modelIds = new Set(models.flatMap((m) => (typeof m.model === "string" ? [m.model] : [])));
  const devInfo: ServerDevInfo = { modelIds: [...modelIds], env };
  Object.defineProperty(server, SERVER_DEV_INFO, { value: devInfo });
  return server;
}

/**
 * The `telemetry` option as a layer: built from its configuration (with the server's `env`, and the server's own
 * `redact` unless `telemetry.redact` says otherwise), or the layer given.
 */
function telemetryLayer(
  option: AgentServerTelemetry | undefined,
  env: Record<string, string | undefined>,
  redact: Redactor | undefined,
): TelemetryLayer | undefined {
  if (!option) return undefined;
  if (option !== true && typeof (option as Partial<TelemetryLayer>).relay === "function") return option as TelemetryLayer;
  const config = option === true ? {} : (option as ObservabilityConfig);
  return defineObservability({ env, ...(redact && { redact }), ...config });
}
