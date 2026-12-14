/**
 * The app's realtime endpoint (D34): it mints a short-lived credential for one hosted speech-to-speech session and
 * sets that session's rules from the server. `createRealtimeVoice` in `@webmcp-agents/voice/realtime` calls it.
 *
 * The browser names an agent and lists the page's tools; the server validates the tools with the chat request's
 * schema, applies its allowlist and the agent's tool selection, writes the instructions from its own agent registry,
 * adds the two bridge tools, and asks the provider for a token with that session configuration. Instructions or system
 * text in the request are ignored (R-VOICE-8). The response carries the token and the tools, never the provider's key
 * (R-MODEL-20).
 *
 *   // app/api/realtime/route.ts
 *   const handler = createRealtimeHandler({ model: "openai/gpt-realtime", agents: [shopper], voice: "marin" });
 *   export { handler as GET, handler as POST };
 */
import { createRedactor, getRedactor, type RedactOptions, type Redactor } from "@webmcp-agents/core/redact";
import { type Experimental_RealtimeFactory, type Experimental_RealtimeSessionConfig, experimental_getRealtimeToolDefinitions } from "ai";
import { flattenWebAgents, isDelegateTool, selectTools, type WebAgent } from "../agent";
import type { RealtimeModelId } from "../model-ids";
import type { ToolDescriptor } from "../types";
import { type AllowedTool, applyAllowlist, buildAllowlist } from "./allowlist";
import {
  maskProviderKeys,
  ModelUnavailableError,
  parseVoiceModelId,
  providersFor,
  realtimeNotReady,
  resolveRealtimeModel,
  voiceModelAvailability,
} from "./models";
import { buildSystemPrompt, DEFAULT_SYSTEM_PROMPT } from "./system-prompt";
import { chatRequestSchema, isCrossSite, LIMITS, readCappedText, samePagePath } from "./validate";
import { maskedProviderError } from "./transcription-handler";
import { toToolSet } from "./web-agent";

/** The model a realtime endpoint uses when none is named (and `WEB_AGENTS_REALTIME_MODEL` is not set). */
export const DEFAULT_REALTIME_MODEL: RealtimeModelId = "openai/gpt-realtime";

/** A hosted session's bounds (D37), and how long a minted credential may be used to connect. */
export const REALTIME_LIMITS = {
  /** The longest session, in ms (10 minutes). */
  maxDurationMs: 600_000,
  /** A session with no speech from either side for this long ends, in ms. */
  idleMs: 60_000,
  /** Seconds a minted credential stays valid for connecting. */
  expiresAfterSeconds: 60,
} as const;

/**
 * The bridge tools every hosted session gets (D35). `@webmcp-agents/voice` runs them in the browser
 * (`runBridgeTool`) and keeps the same definitions as `BRIDGE_TOOLS`; a voice test checks the two copies match.
 */
export const REALTIME_BRIDGE_TOOLS: readonly {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}[] = [
  {
    name: "page_tools",
    description:
      "Lists the tools the page has right now, with what each does and the input it takes. Use it after any navigation or when you need a tool that is not in your list; then call one with call_page_tool. Takes no input.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "call_page_tool",
    description:
      "Calls one of the page's current tools by name, for a tool that is not in your own list (it appeared after the conversation started, e.g. after a navigation). Get the names and inputs from page_tools first. Answers with that tool's own result; a tool the page no longer has answers \"Error [unavailable]\".",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: 'The tool\'s name exactly as page_tools lists it, e.g. "add_to_cart".' },
        arguments: {
          type: "object",
          description:
            'The tool\'s input, matching the input schema page_tools gave for it, e.g. { "qty": 2 }. Omit for a tool that takes none.',
          additionalProperties: true,
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
];

/** The line that tells a hosted session when to use the bridge (`BRIDGE_INSTRUCTIONS` in the voice package). */
export const REALTIME_BRIDGE_INSTRUCTIONS =
  "Your tool list was fixed when this conversation started, but the page's tools change as the page changes. After a navigation, or when you need a tool that is not in your list, call page_tools to see the page's tools now and call one with call_page_tool. A tool in your list can still have gone from the page: its result then says so.";

/** What a hosted session is told about speaking, after the agent's instructions and before the bridge line. */
export const REALTIME_VOICE_NOTE =
  "You are talking with the person by voice. Reply in short spoken sentences: no lists, tables, markdown or links. Speech never confirms anything: a tool that waits for the person's confirmation needs their click on Confirm, on the page or in the chat. When one waits, say what it is and that it needs that click; never say it is done until its result says so.";

/** A realtime model the app built itself: the provider's realtime factory and the model id to mint for. */
export interface RealtimeModelSource {
  /** The provider's realtime factory, e.g. `createOpenAI({ apiKey }).realtime`. It must have `getToken`. */
  realtime: Experimental_RealtimeFactory;
  /** The provider's model id, e.g. `"gpt-realtime"`. */
  model: string;
  /** The provider's id for logs and GET, e.g. `"openai"`. Default `"custom"`. */
  provider?: string;
}

/** A tool the server allows, as GET reports it to the browser (a pinned tool with the server's descriptor). */
export interface RealtimeAllowedTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** What GET answers: whether minting works, the model, the bounds and the allowlist. No variable names, no key. */
export interface RealtimeEndpointInfo {
  enabled: boolean;
  /** `<provider>/<model>`. */
  model: string;
  provider: string;
  /** The bounds a session must keep (the engine's own options are capped by these). */
  limits: { maxDurationMs: number; idleMs: number };
  /** The server's tool allowlist, or `null` when it has none (every page tool may be offered). */
  allowlist: RealtimeAllowedTool[] | null;
  /** The agent ids a request may name. */
  agents: string[];
  /**
   * The session settings the server set (`sessionConfig` keys, e.g. `"inputAudioTranscription"`, `"turnDetection"`):
   * the page leaves them out of its own `session.update`, so the server's mint-time values are not overwritten.
   */
  fixed: string[];
}

/** What POST answers: the AI SDK's realtime setup response (`token`, `url`, `expiresAt`, `tools`) plus the bounds. */
export interface RealtimeTokenResponse {
  /** The short-lived credential for one session. */
  token: string;
  /** The provider's WebSocket URL. */
  url: string;
  /** When the credential stops being valid for connecting (Unix seconds), when the provider says. */
  expiresAt?: number;
  /** The tool definitions the session gets: the page's allowed tools, then the two bridge tools. */
  tools: { type: "function"; name: string; description?: string; parameters: Record<string, unknown> }[];
  limits: { maxDurationMs: number; idleMs: number };
}

/**
 * The transcription prompt a session gets when the app pins no language and sets no prompt: the person's own language
 * and script, and no words for what is not speech.
 */
const REALTIME_TRANSCRIPTION_PROMPT =
  "Transcribe what the person says, in the language they speak and in that language's own script. They keep to one language unless they clearly switch. Noise, breathing, echo and silence are not speech: write nothing for them.";

/** Options for {@link createRealtimeHandler}. */
export interface RealtimeHandlerOptions {
  /**
   * A `"<provider>/<model>"` id whose provider can mint a realtime credential (`openai/gpt-realtime`,
   * `openai/gpt-realtime-mini`, `google/<live model>`; an `xai/` id is kept off: see `realtimeNotReady`), resolved with the provider's key from
   * `env`; or a {@link RealtimeModelSource}. Default: env `WEB_AGENTS_REALTIME_MODEL`, else `"openai/gpt-realtime"`. A
   * malformed id, or a provider that cannot mint (`mistral/…`, `anthropic/…`), throws here, naming the providers that can.
   */
  model?: RealtimeModelId | RealtimeModelSource;
  /**
   * The agents the page may name (`defineWebAgent`): a session's instructions and tool selection come from here by id,
   * never from the request. A request naming an agent not in this list is refused (400). Sub-agents and skills do not
   * apply to a hosted session (its model runs at the provider, not through the chat's tool loop).
   */
  agents?: readonly WebAgent[];
  /**
   * The tools a page may give the session, as in `createChatHandler({ tools })`: tools from `defineWebTool` (pinned:
   * their description and schema come from here) or tool ids. Default: not set, every tool the page sends is offered.
   */
  tools?: readonly AllowedTool[];
  /** The provider's voice for the session (`"marin"`, `"alloy"` on OpenAI; a Google voice name…). Default: the provider's. */
  voice?: string;
  /** The base prompt before the agent's instructions. Default `DEFAULT_SYSTEM_PROMPT`, the chat's own. */
  system?: string;
  /** Refuse (400) a request that names no agent. Default false. */
  requireAgent?: boolean;
  /** Where the provider keys and `WEB_AGENTS_REALTIME_MODEL` come from. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /**
   * Runs first; return a Response to refuse (rate limits per IP, a session check). A public deployment needs one: every
   * minted token starts a paid session.
   */
  guard?: (req: Request) => Promise<Response | undefined> | Response | undefined;
  /**
   * The longest session, in ms; the engine's own `maxDurationMs` is capped by it. Default 600000 (10 minutes). Enforced
   * by the page: it ends an honest client's session, not one a script holds with a credential it minted (the provider's
   * own cap applies then: 60 minutes on OpenAI). The server-side bounds are `guard` (per IP) and `beforeProvider` (a
   * daily budget of sessions).
   */
  maxDurationMs?: number;
  /** Silence (both sides) that ends a session, in ms; the engine's own `idleMs` is capped by it. Default 60000. Enforced by the page, like `maxDurationMs`. */
  idleMs?: number;
  /**
   * Seconds a minted credential stays valid for starting a session. Default 60. It bounds connecting only: a session
   * already open continues (OpenAI: "The session itself may continue after that time once started"). On Google it is
   * also the window in which the token may start new sessions, any number of them (`@ai-sdk/google` mints `uses: 0`).
   */
  expiresAfterSeconds?: number;
  /**
   * Runs after the request passed every check, right before the provider mints a credential; return a Response to
   * refuse it. The place for a budget of paid sessions (as the chat handler's `beforeModel`): a request the handler
   * refuses anyway (not configured, malformed, an unknown agent) never reaches it, so it never spends the budget.
   */
  beforeProvider?: (req: Request, context: RealtimeRequestContext) => Promise<Response | undefined> | Response | undefined;
  /**
   * More of the session's configuration, set by the server (turn detection, transcription model, provider options).
   * Instructions, tools and voice are the handler's own and cannot be set here.
   *
   * Two defaults when this leaves them out: an OpenAI session gets `turnDetection: { type: "semantic-vad" }` (the
   * provider's own default ends a turn at every short pause, so "Actually, wait. Show me…" became three turns, the
   * short ones lost), and the transcription language is left to the provider to detect (the chat's locale is the page's
   * language, not necessarily the one the person speaks). Set `inputAudioTranscription.language` to pin it.
   * Without a language, the transcription gets a prompt (the person's own language and script, nothing for noise)
   * unless this sets one: a detecting model otherwise names a language for every short sound (a cough came back as
   * Turkish or Korean).
   */
  sessionConfig?: Omit<Experimental_RealtimeSessionConfig, "instructions" | "tools" | "voice">;
  /**
   * This handler's redaction rules for what it logs (a provider's error can echo a key or a person's words): options or
   * a ready `Redactor`. Default: the process's redactor (`getRedactor()` from `@webmcp-agents/core/redact`).
   */
  redact?: RedactOptions | Redactor;
}

/**
 * What the agent server adds to the realtime route (`createWebMCPAgentServer`): its own tool rule, the same one the chat
 * route applies, so a session gets exactly the tools the chat would. `createRealtimeHandler` is the core with none.
 */
export interface RealtimeCoreHooks {
  /** The page tools a session gets, given the requesting agent (or none) and the page's offered tools (no delegates). */
  toolsFor?: (agent: WebAgent | undefined, offered: readonly ToolDescriptor[]) => ToolDescriptor[];
  /** What an unknown agent's refusal tells the developer to call. Default `"createRealtimeHandler({ agents })"`. */
  registerWith?: string;
}

/** What `beforeProvider` knows of the session it may refuse: never the instructions or the tools' contents. */
export interface RealtimeRequestContext {
  /** The `"<provider>/<model>"` id the credential is minted for. */
  model: string;
  /** The agent's id, when the request named one. */
  agent?: string;
  /** How many tools the session gets, the two bridge tools included. */
  tools: number;
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** Only the request's agent and tools are read, through the chat request's own rules (caps, names, schema sizes). */
const realtimeRequestSchema = chatRequestSchema.pick({ agent: true, tools: true });

/** A BCP 47 tag the server accepts as the session's language: only its primary subtag is used. */
const LANGUAGE = /^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i;

/** The provider's request id from an error's response headers, for the server log. */
function requestIdOf(err: unknown): string | undefined {
  const headers = (err as { responseHeaders?: Record<string, string> } | null)?.responseHeaders;
  return headers?.["x-request-id"] ?? headers?.["request-id"];
}

/** A tool as the request may send it: the AI SDK's realtime definition (`parameters`) or the chat's (`inputSchema`). */
function toDescriptor(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const t = value as { name?: unknown; description?: unknown; parameters?: unknown; inputSchema?: unknown };
  return {
    name: t.name,
    description: t.description ?? "",
    inputSchema: t.inputSchema ?? t.parameters ?? { type: "object", properties: {} },
  };
}

/**
 * The request's agent id, tools and language. The body is the AI SDK session's own setup request
 * (`{ sessionConfig: { tools, inputAudioTranscription } }`, the agent id in the `agent` query parameter) or a plain
 * `{ agent, tools, language }`. Anything else (instructions, system text, voice) is ignored.
 */
function readRequest(body: unknown, url: URL): { agent?: unknown; tools: unknown[]; language?: string } {
  const b = (typeof body === "object" && body !== null ? body : {}) as {
    agent?: unknown;
    tools?: unknown;
    language?: unknown;
    sessionConfig?: { tools?: unknown; inputAudioTranscription?: { language?: unknown } };
  };
  const tools = Array.isArray(b.tools) ? b.tools : Array.isArray(b.sessionConfig?.tools) ? b.sessionConfig.tools : [];
  const agent = b.agent ?? url.searchParams.get("agent") ?? undefined;
  const raw = b.language ?? b.sessionConfig?.inputAudioTranscription?.language ?? url.searchParams.get("language");
  const language = typeof raw === "string" && LANGUAGE.test(raw) ? raw.split("-")[0]!.toLowerCase() : undefined;
  return { agent, tools: tools.map(toDescriptor), ...(language && { language }) };
}

/**
 * The realtime endpoint (D34, R-VOICE-8, R-MODEL-20). GET says whether it can mint (`RealtimeEndpointInfo`: enabled,
 * model, provider, limits, the allowlist, the agent ids; never a variable name). POST takes the page's tools and the
 * agent's id and answers `RealtimeTokenResponse`: a credential for one session whose instructions and tools the server
 * set.
 *
 * Refusals, as JSON `{ error }`: 403 `forbidden` (cross-site), 405, 413 `request_too_large`, 400 `bad_request` (not
 * JSON, invalid tools, an unknown agent, no agent with `requireAgent`), 503 `voice_not_configured` (the key or the
 * provider's package is missing: the server log names it, the response never does), 502 `voice_failed` (the provider
 * refused to mint: the log holds its message with every key masked, the response holds nothing of it), 499 `aborted`,
 * and whatever `guard` answers.
 *
 * @example
 * // app/api/realtime/route.ts (Next.js)
 * import { createRealtimeHandler } from "@webmcp-agents/chat/server";
 * import { shopper } from "@/webmcp-agents/agents";
 * const handler = createRealtimeHandler({ model: "openai/gpt-realtime", agents: [shopper], guard: rateLimit });
 * export { handler as GET, handler as POST };
 */
export function createRealtimeHandler(opts: RealtimeHandlerOptions = {}): (req: Request, ...host: unknown[]) => Promise<Response> {
  return createRealtimeCore(opts);
}

/** The realtime handler with the agent server's hooks; `createRealtimeHandler` is this with none. */
export function createRealtimeCore(
  opts: RealtimeHandlerOptions = {},
  hooks: RealtimeCoreHooks = {},
): (req: Request, ...host: unknown[]) => Promise<Response> {
  const env = opts.env ?? (typeof process === "undefined" ? {} : process.env);
  const source = typeof opts.model === "object" ? opts.model : undefined;
  if (source && typeof source.realtime?.getToken !== "function") {
    throw new TypeError(
      `[web-agents/realtime] The realtime model cannot mint a session credential (no getToken). Providers that can: ${providersFor("realtime").join(", ")}.`,
    );
  }
  const configured = typeof opts.model === "string" ? opts.model.trim() : env.WEB_AGENTS_REALTIME_MODEL?.trim() || DEFAULT_REALTIME_MODEL;
  // a bad id, or a provider without a realtime credential, fails at start (R-MODEL-20), naming the providers that can
  const modelId = source ? `${source.provider ?? "custom"}/${source.model}` : parseVoiceModelId(configured, "realtime").id;
  const registry = flattenWebAgents(opts.agents ?? []);
  const allowlist = opts.tools ? buildAllowlist(opts.tools, registry.values()) : undefined;
  const limits = {
    maxDurationMs: positive(opts.maxDurationMs, REALTIME_LIMITS.maxDurationMs, "maxDurationMs"),
    idleMs: positive(opts.idleMs, REALTIME_LIMITS.idleMs, "idleMs"),
  };
  const expiresAfterSeconds = positive(opts.expiresAfterSeconds, REALTIME_LIMITS.expiresAfterSeconds, "expiresAfterSeconds");
  const allowed: RealtimeAllowedTool[] | null = allowlist
    ? [...allowlist].map(([name, pinned]) =>
        pinned ? { name, description: pinned.description, inputSchema: pinned.inputSchema as Record<string, unknown> } : { name },
      )
    : null;
  const bridgeNames = new Set(REALTIME_BRIDGE_TOOLS.map((t) => t.name));
  const own = opts.redact === undefined || typeof opts.redact === "function" ? opts.redact : createRedactor(opts.redact);
  const redactor = (): Redactor => own ?? getRedactor();
  const logged = new Set<string>();
  /** A server log line, keys masked; `once` lines are written once per message (only they are remembered). */
  const log = (line: string, level: "warn" | "error" = "warn", once = true): void => {
    if (once) {
      if (logged.has(line)) return;
      logged.add(line);
    }
    console[level](`[web-agents/realtime] ${maskProviderKeys(redactor().text(line), env)}`);
  };
  const sourceNotReady = source ? realtimeNotReady(source.provider ?? "") : undefined;
  const availability = () =>
    source
      ? { enabled: !sourceNotReady, provider: source.provider ?? "custom", message: sourceNotReady ?? "" }
      : voiceModelAvailability(modelId, "realtime", env);
  /** The keys of the server's own session settings, which the page must not overwrite. */
  const fixed = Object.keys(opts.sessionConfig ?? {}).filter((key) => (opts.sessionConfig as Record<string, unknown>)[key] !== undefined);
  /** OpenAI's default turn detection ends a turn at every short pause; semantic VAD waits for the end of a thought. */
  const turnDetection: Experimental_RealtimeSessionConfig["turnDetection"] | undefined =
    opts.sessionConfig?.turnDetection === undefined && modelId.split("/")[0]?.toLowerCase() === "openai"
      ? { type: "semantic-vad" }
      : undefined;

  return async (req) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (isCrossSite(req)) return json({ error: "forbidden", message: "Cross-site requests are not allowed." }, 403);
    const blocked = await opts.guard?.(req);
    if (blocked) return blocked;
    const available = availability();
    if (req.method === "GET") {
      // the page probes GET first and never POSTs once it reads `enabled: false`: name the missing key here (once)
      if (!available.enabled) log(`realtime voice is off: ${available.message}`);
      const info: RealtimeEndpointInfo = {
        enabled: available.enabled,
        model: modelId,
        provider: available.provider,
        limits,
        allowlist: allowed,
        agents: [...registry.keys()],
        fixed,
      };
      return json(info);
    }

    // ---------- 1. configured: the key is named in the log only ----------
    if (!available.enabled) {
      log(`realtime voice is off: ${available.message}`);
      return json({ error: "voice_not_configured" }, 503);
    }

    // ---------- 2. the request: the agent's id and the page's tools, by the chat's own rules ----------
    const text = await readCappedText(req, LIMITS.bodyBytes);
    if (text === null) return json({ error: "request_too_large", message: "Request body too large" }, 413);
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      return json({ error: "bad_request", message: "Body is not JSON" }, 400);
    }
    const request = readRequest(body, new URL(req.url));
    const parsed = realtimeRequestSchema.safeParse({ agent: request.agent, tools: request.tools });
    if (!parsed.success) return json({ error: "bad_request", issues: parsed.error.issues.slice(0, 10) }, 400);
    const agent = parsed.data.agent ? registry.get(parsed.data.agent) : undefined;
    if (parsed.data.agent && !agent)
      return json(
        {
          error: "bad_request",
          message: `Unknown agent "${parsed.data.agent}": register it with ${hooks.registerWith ?? "createRealtimeHandler({ agents })"}.`,
        },
        400,
      );
    if (opts.requireAgent && !agent)
      return json({ error: "bad_request", message: "Name an agent: this endpoint only runs its registered agents." }, 400);

    // ---------- 3. the session's tools: allowlist, the agent's selection, no delegates, then the bridge ----------
    // a page tool may not take a bridge tool's name; sub-agents do not run in a hosted session
    const offered = (parsed.data.tools as ToolDescriptor[]).filter((t) => !bridgeNames.has(t.name));
    const allowedTools = allowlist ? applyAllowlist(offered, allowlist) : offered;
    // the agent server's rule when it has one (R-VOICE-8: only the requesting agent's tools), else the agent's selection
    const pageTools = (hooks.toolsFor ? hooks.toolsFor(agent, allowedTools) : selectTools(agent, allowedTools)).filter(
      (t) => !isDelegateTool(t.name),
    );
    const toolSet = toToolSet([
      ...pageTools,
      ...REALTIME_BRIDGE_TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: { ...t.parameters } })),
    ]);
    const tools = (await experimental_getRealtimeToolDefinitions({ tools: toolSet })) as RealtimeTokenResponse["tools"];

    // ---------- 4. the instructions: from the server's registry only (R-VOICE-8) ----------
    const path = samePagePath(req.headers.get("referer") ?? undefined, req.headers.get("origin"));
    const notes = [REALTIME_VOICE_NOTE, REALTIME_BRIDGE_INSTRUCTIONS];
    if (request.language) notes.unshift(`Speak with the person in the language whose code is "${request.language}" unless they switch.`);
    const instructions = `${buildSystemPrompt(opts.system ?? DEFAULT_SYSTEM_PROMPT, path, agent?.instructions)}\n\n${notes.join("\n\n")}`;
    const sessionConfig: Experimental_RealtimeSessionConfig = {
      ...(turnDetection && { turnDetection }),
      ...opts.sessionConfig,
      instructions,
      tools,
      ...(opts.voice && { voice: opts.voice }),
      // both sides' words become the chat's messages (R-VOICE-3); the language is the provider's to detect (the chat's
      // locale is the page's, not necessarily the person's: pinned to it, Arabic speech came back in Latin letters)
      inputAudioTranscription: {
        ...(!opts.sessionConfig?.inputAudioTranscription?.language && { prompt: REALTIME_TRANSCRIPTION_PROMPT }),
        ...opts.sessionConfig?.inputAudioTranscription,
      },
      outputAudioTranscription: { ...opts.sessionConfig?.outputAudioTranscription },
    };

    // ---------- 5. the credential ----------
    let realtime: Experimental_RealtimeFactory;
    let model: string;
    try {
      ({ realtime, model } = source ? { realtime: source.realtime, model: source.model } : await resolveRealtimeModel(modelId, env));
    } catch (err) {
      if (err instanceof ModelUnavailableError) {
        log(`realtime voice is off: ${err.message}`);
        return json({ error: "voice_not_configured" }, 503);
      }
      log(`${modelId} could not load: ${maskedProviderError(err, env).message}`, "error", false);
      return json({ error: "voice_failed" }, 502);
    }
    // ---------- 6. the app's last word before a paid session (a budget) ----------
    const refused = await opts.beforeProvider?.(req, { model: modelId, ...(agent && { agent: agent.id }), tools: tools.length });
    if (refused) return refused;
    // the AI SDK's getToken takes no signal: a request gone by now mints nothing, one gone while minting gets nothing
    if (req.signal.aborted) return json({ error: "aborted" }, 499);
    try {
      const minted = await realtime.getToken({ model, sessionConfig, expiresAfterSeconds });
      if (req.signal.aborted) return json({ error: "aborted" }, 499);
      // only these fields: whatever else a provider's result carries stays on the server
      const response: RealtimeTokenResponse = {
        token: minted.token,
        url: minted.url,
        ...(typeof minted.expiresAt === "number" && { expiresAt: minted.expiresAt }),
        tools,
        limits,
      };
      return json(response);
    } catch (err) {
      if ((err as { name?: string }).name === "AbortError" || req.signal.aborted) return json({ error: "aborted" }, 499);
      const id = requestIdOf(err);
      // an app's own model holds a key this handler cannot see (env masking misses it): its status and code only.
      // A model from the env: its message, masked before any line holds it (some providers echo the key back).
      const detail = source ? statusAndCode(err) : maskedProviderError(err, env).message;
      log(`${modelId} could not mint a session credential: ${detail}${id ? ` (request id ${id})` : ""}`, "error", false);
      return json({ error: "voice_failed" }, 502);
    }
  };
}

/**
 * A provider failure as the HTTP status and the provider's error code only, never its text: for a model the app passed
 * in, whose key the handler cannot mask. The AI SDK's mint errors read "… request failed: <status> <body>".
 */
function statusAndCode(err: unknown): string {
  const e = err as { statusCode?: unknown; status?: unknown; message?: unknown } | null;
  const message = String(e?.message ?? "");
  const status =
    typeof e?.statusCode === "number" ? e.statusCode : typeof e?.status === "number" ? e.status : /\b([1-5]\d\d)\b/.exec(message)?.[1];
  const code = /"(?:code|type)"\s*:\s*"([A-Za-z0-9_.-]{1,64})"/.exec(message)?.[1];
  return [status ? `status ${status}` : "no status", code && `code ${code}`].filter(Boolean).join(", ");
}

/** A positive finite option, or its default; anything else throws at start. */
function positive(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`[web-agents/realtime] ${name} must be a positive number of ${name.endsWith("Seconds") ? "seconds" : "ms"}.`);
  return value;
}
