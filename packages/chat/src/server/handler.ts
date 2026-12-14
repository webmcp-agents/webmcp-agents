/**
 * `/api/chat` as a web-standard function: `(req: Request) => Promise<Response>`,
 * so it runs on Vercel, in any Node/edge server, and in `vite dev` (see ../vite).
 *
 * The page's tools arrive with every request and are declared without
 * `execute`: the model's tool calls stream back to the browser, which runs them
 * on the live page (cursor and all) and posts the results in the next request.
 * One request = one model step, run by an AI SDK `ToolLoopAgent` built for the
 * request from the registered WebAgent (instructions, tool subset, sub-agents,
 * model), or from the plain assistant prompt when the page set no agent.
 */
import { type ChatServerMessages, serverMessages } from "./messages";
import {
  createAgentUIStream,
  createUIMessageStreamResponse,
  InvalidToolInputError,
  type LanguageModel,
  NoSuchToolError,
  ToolLoopAgent,
  type ToolSet,
} from "ai";
import { toUIMessages } from "../adapter/wire";
import { flattenWebAgents, type WebAgent } from "../agent";
import type { AgentMessage, ToolDescriptor, ToolOutput } from "../types";
import { createRedactor, getRedactor, type RedactOptions, type Redactor } from "@webmcp-agents/core/redact";
import type { ModelId } from "../model-ids";
import { describeModelError, isDev } from "./model-error";
import {
  checkModel,
  type LanguageModelInstance,
  type ModelCheck,
  maskProviderKeys,
  modelAvailability,
  ModelUnavailableError,
  parseModelId,
  type ProviderLanguageModel,
  PROVIDERS,
  providerOptionsFor,
  type ReasoningLevel,
  reportModelCheck,
  resolveModel,
} from "./models";
import { DEFAULT_SYSTEM_PROMPT } from "./system-prompt";
import { type ChatRequest, chatRequestSchema, chatTraceSchema, isCrossSite, LIMITS, readCappedText, samePagePath } from "./validate";
import { type AllowedTool, applyAllowlist, buildAllowlist } from "./allowlist";
import { type ChatSession, type ChatSessionOptions, createSessionKeeper } from "./session";
import {
  capped,
  type ChatObservability,
  type ChatRefusal,
  type ChatRequestContext,
  type ChatTelemetryOptions,
  checkedMetadata,
  findWaitUntil,
  onStreamEnd,
  pickUsage,
  telemetrySettings,
} from "./telemetry";
import { toToolLoopAgentSettings, type WebAgentSettings } from "./web-agent";
import { convertQuotePart, hasQuotes } from "./quotes";
import { SERVER_TOOL_NAMES, validTraceparent } from "../shared";
import { createSkillRegistry, type SkillSources } from "./skills/registry";
import type { ResolvedSkill, Schedule } from "./skills/remote";
import { hideSkillText, rehydrateSkillCalls, skillListing, skillToolSet } from "./skills/tools";
import type { Sealer } from "./sealed";
import {
  newServerToolState,
  recordedIntegrations,
  openServerCalls,
  rehydrateServerCalls,
  SealedTamperedError,
  sealServerStream,
  type ServerTool,
  ServerToolError,
  type ServerToolRequest,
  serverToolSet,
  serverToolsFor,
} from "./server-tools";

/** Claude Opus 5.5 through its own SDK: the roadmap's default. Override with WEB_AGENTS_MODEL (e.g. anthropic/claude-sonnet-5-5). */
export const DEFAULT_MODEL = "anthropic/claude-opus-5-5";

/** The handler's output cap per step when `maxOutputTokens` is not set (the dev server checks models against it). */
export const DEFAULT_MAX_OUTPUT_TOKENS = 8192;

/** How long the first request with an id waits for its model-list check in development, in ms (never in production). */
const MODEL_CHECK_WAIT_MS = 2000;

/** How long a model-list check that could not read the list (`unverified`) is kept before it runs again, in ms. */
const MODEL_CHECK_RETRY_MS = 60_000;

/** @deprecated Anthropic-only effort levels; use `reasoning` ("off" | "low" | "medium" | "high"). */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ChatHandlerOptions {
  /**
   * A LanguageModel instance, or a `"<provider>/<model>"` id resolved with the provider's key from `env`
   * (`anthropic/…`, `openai/…`, `google/…`, `deepseek/…`, `xai/…`, `mistral/…`, `groq/…` (the rest as Groq lists it,
   * e.g. `groq/openai/gpt-oss-120b`), `humain/…` (HUMAIN Node), `openrouter/<vendor>/<model>`, or any `a/b` id through
   * the AI Gateway). A bare `claude-…` id is Anthropic's. Default: env WEB_AGENTS_MODEL ?? `DEFAULT_MODEL`.
   *
   * The prefix is case-insensitive and whitespace around the id is ignored. The first time an id is used with a key,
   * it is checked against the provider's own model list where there is one (`groq/`, `humain/`; see `checkModel`): a
   * miss or a capability problem is logged once, with the closest ids. The check never refuses or delays a production
   * request; in development the first request waits up to 2 s for it, so a 404's message can name the closest id.
   */
  model?: ModelId | LanguageModelInstance;
  /** System prompt. Default `DEFAULT_SYSTEM_PROMPT` (acting on a live page, confirmations, short replies). */
  system?: string;
  /**
   * The agents the page may name (`defineWebAgent`), sub-agents included: their instructions, tool subsets and models
   * are read from here by id. A request naming an agent not in this list is refused (400).
   */
  agents?: readonly WebAgent[];
  /**
   * Output token cap per step. A thinking model's reasoning counts against it, so keep room
   * beyond the visible reply. Default 8192.
   */
  maxOutputTokens?: number;
  /** How hard the model thinks per step, for any provider that has the knob. Default "low": a chat about the page should feel quick. */
  reasoning?: ReasoningLevel;
  /** @deprecated Anthropic's effort levels (wins over `reasoning` when both are set, Anthropic only). */
  effort?: Effort;
  /** Tool steps per user turn; the request after the last one gets no tools, so the model sums up. Default 8 (the cloud adapter's default too). An agent's own `maxSteps` wins. */
  maxSteps?: number;
  /**
   * Runs first; return a Response to short-circuit. A public deployment needs one: rate limits per IP/session, a
   * token budget. Cross-site browser requests are already refused.
   */
  guard?: (req: Request) => Promise<Response | undefined> | Response | undefined;
  /**
   * Runs after the request is validated and chat is known to be enabled, right before the model call: count budgets
   * here, so malformed or refused requests never use them up. Return a Response to refuse.
   */
  beforeModel?: (req: Request, context: BeforeModelContext) => Promise<Response | undefined> | Response | undefined;
  /**
   * Tune the AI SDK `ToolLoopAgent` the handler builds for each request (add `prepareStep`, telemetry, middleware…).
   * The settings carry the model, the instructions and the page's tools already applied; return what to use.
   */
  prepareAgent?: (settings: WebAgentSettings, context: PrepareAgentContext) => WebAgentSettings;
  /**
   * Require a chat session: the GET the page makes first sets a random, signed, httpOnly cookie, and a POST without a
   * valid one gets 401 `session_required` (the cloud adapter then starts a new session and retries once). `true` or
   * `{}` for the defaults; `verify` is where a bot check gates new sessions. Default false.
   */
  session?: boolean | ChatSessionOptions;
  /**
   * The tools a page may offer the model, as tools from `defineWebTool` (their description and schema are taken from
   * here, never from the request) or tool ids (the page's own description is used: tools defined inline in a
   * component). Tool ids the registered agents list are allowed too. Any other tool the request lists is dropped.
   * Default: not set, every tool the page sends is used.
   */
  tools?: readonly AllowedTool[];
  /** Refuse (400) a POST that names no agent, so every conversation runs with a registered agent's instructions. Default false. */
  requireAgent?: boolean;
  /** Where the provider keys, WEB_AGENTS_MODEL and WEB_AGENTS_SESSION_SECRET come from. Default `process.env`. */
  env?: Record<string, string | undefined>;
  /**
   * This handler's redaction rules, for everything it logs (model errors, failed requests, Turnstile) and the error
   * text it sends back: options (`{ keys: (d) => [...d, "tenantSecret"] }`) or a ready `Redactor`. Separate from the
   * page's: whatever a page configures, the server follows these. Request bodies are never logged. Default: the
   * process's redactor (`getRedactor()` from `@webmcp-agents/core/redact`, read at each log line), whose default rules
   * mask passwords, tokens, API keys, emails and card numbers.
   *
   * @example
   * createChatHandler({ agents, redact: { keys: (d) => [...d, "tenantSecret"] } });
   */
  redact?: RedactOptions | Redactor;
  /**
   * The text this handler writes for the model and for clients that are not the chat UI: the tool-budget note, the
   * result of a call to a tool that is not on the page, and a 500's message. Default: English. The chat UI words its
   * own errors from its catalog (`<AgentChat messages>`), by code.
   *
   * @example
   * createChatHandler({ messages: { serverError: "El asistente tuvo un problema. Inténtalo de nuevo." } });
   */
  messages?: ChatServerMessages;
  /**
   * Telemetry for each model step, through the AI SDK's per-call settings (no global state is touched). By default
   * (`{}`), a step's spans carry the request's ids (conversation, run, step, parent call, agent, session) and no content:
   * `recordInputs` and `recordOutputs` are false, the opposite of the AI SDK's own default. The spans go to the AI SDK
   * integrations the app registered (`registerTelemetry`), or to `observability`'s. `false` passes no telemetry setting
   * and sends no usage to the browser; ids are still accepted on the wire.
   *
   * @experimental
   * @example
   * createChatHandler({
   *   agents: [storeAgent],
   *   telemetry: {
   *     metadata: async (req) => ({ "user.id": (await getSession(req))?.userId ?? "anonymous" }),
   *     onRefused: ({ status, error, reason }) => console.warn(JSON.stringify({ at: "chat", status, error, reason })),
   *   },
   * });
   */
  telemetry?: boolean | ChatTelemetryOptions;
  /**
   * An observability layer, e.g. `defineObservability()` from `@webmcp-agents/telemetry`: its AI SDK integrations for
   * each step, the request run inside its trace context (`traceparent`), refusals reported to it, and its `flush` after
   * the stream closes (handed to the host's `waitUntil`). A layer that fails never fails a request. Default: none.
   *
   * @experimental
   */
  observability?: ChatObservability;
  /**
   * Keeps work alive after the response is sent, for `observability.flush`. Default: found on its own: an argument the
   * host passes after the request (a Cloudflare Worker's `ctx`), or Vercel's request context. Without one, the flush
   * runs after the stream closes, capped by the layer's `exportTimeoutMs`, and never delays the stream.
   *
   * @experimental
   * @example
   * import { after } from "next/server";
   * createChatHandler({ observability, waitUntil: (p) => after(p) });
   */
  waitUntil?: (promise: Promise<unknown>) => void;
  /**
   * Agent skills: site knowledge too long for an agent's instructions, in the Agent Skills format. Each skill's name
   * and description are listed to the model; it loads a skill's text (`load_skill`) or one of its files
   * (`read_skill_file`) when a task needs it, answered here within the same request. Skill text never reaches the
   * browser: the stream carries a stub naming the skill, and each later request gets the text from here again. A
   * skill grants nothing: the tools, the allowlist and every confirmation stay as they are (`allowed-tools` is ignored).
   *
   * From `skillsFrom(dir)`, `defineSkill()`, `remoteSkill(url)` and `remoteSkills(origin)`, at most 32 in all. An agent
   * that names skills (`defineWebAgent({ skills })`) sees only those; every name is checked here, when the handler is
   * created. The request body can never add or change a skill. Default none: no skill tool is offered.
   *
   * @example
   * createChatHandler({ agents: [support], skills: [...skillsFrom("skills"), remoteSkill("https://…/SKILL.md", { integrity })] });
   */
  skills?: SkillSources;
}

/** What `beforeModel` gets besides the request. */
export interface BeforeModelContext {
  /** The registered agent the request named, if any. */
  agent?: WebAgent;
  /** The request's session id, with `session` on: key per-session limits on it. */
  session?: string;
  /** The run's ids the page sent (`trace`), absent from a 0.4.0 page. @experimental */
  trace?: ChatRequest["trace"];
}

/** What `prepareAgent` gets besides the settings. */
export interface PrepareAgentContext {
  /** The registered agent the request named, if any. */
  agent?: WebAgent;
  /** The request. */
  request: Request;
  /** The request's session id, with `session` on. @experimental */
  session?: string;
  /** The run's ids the page sent (`trace`), absent from a 0.4.0 page. @experimental */
  trace?: ChatRequest["trace"];
}

/** How long `telemetry.metadata` may take before the request goes on without it, in ms. */
const METADATA_TIMEOUT_MS = 2000;
/** The default cap on an observability layer's `flush`, in ms. */
const EXPORT_TIMEOUT_MS = 5000;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The response with a `Set-Cookie` added (a copy: a streamed response's headers may be immutable). */
const withCookie = (res: Response, cookie: string | undefined): Response => {
  if (!cookie) return res;
  const headers = new Headers(res.headers);
  headers.append("set-cookie", cookie);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
};

/**
 * The tool steps this turn has taken, since the last user message: one per assistant message with page tool calls
 * (one request), plus one per skill call (the server ran those steps inside a request; calls made in parallel count
 * once each, never fewer than the steps taken).
 */
function stepsThisTurn(messages: ChatRequest["messages"], runsHere: (name: string) => boolean): number {
  let steps = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === "user") break;
    const calls = m.parts.filter((p) => p.type === "tool");
    const server = calls.filter((p) => runsHere(p.name)).length;
    steps += server + (calls.length > server ? 1 : 0);
  }
  return steps;
}

async function readBody(req: Request): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    // also makes a cross-site browser POST a preflighted request
    return { ok: false, response: json({ error: "bad_request", message: "Send JSON (content-type: application/json)" }, 415) };
  }
  const text = await readCappedText(req, LIMITS.bodyBytes);
  if (text === null) return { ok: false, response: json({ error: "bad_request", message: "Request body too large" }, 413) };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, response: json({ error: "bad_request", message: "Body is not JSON" }, 400) };
  }
}

/**
 * What `createWebMCPAgentServer` hands the chat core besides the public options: it reads the request first (the model
 * name, the agent), so the core asks it which model and which page tools a request gets. Internal: never exported
 * from the package.
 */
export interface ChatCoreHooks {
  /**
   * The model for this request, given the agent it named: an id or an instance. When set, it wins over the agent's own
   * `model` and the handler's, and the server has already refused a request whose model is not set up.
   */
  modelOf?(req: Request, agent: WebAgent | undefined): ModelId | LanguageModelInstance | undefined;
  /** The output cap per step for this request's model, when the server's model entry sets one; beats `maxOutputTokens`. */
  maxOutputTokensOf?(req: Request): number | undefined;
  /**
   * The page tools the model is offered for this agent, pinned descriptors in place (the server's allowlist from its
   * agents). When set, it replaces `tools` and the agent's own filter; the agent's delegate tools are still added.
   */
  toolsFor?(agent: WebAgent | undefined, offered: readonly ToolDescriptor[]): ToolDescriptor[];
  /**
   * The server's own tools (`createWebMCPAgentServer({ tools })`, D9): checked at start-up, offered next to the skill
   * tools, their results sealed with `sealer` to the request's session (`sessionOf`).
   */
  serverTools?: {
    tools: ReadonlyMap<string, ServerTool>;
    sealer: Sealer;
    sessionOf(req: Request): string | undefined;
  };
}

/** Create the `/api/chat` handler. GET reports whether chat is configured; POST runs one model step. */
export function createChatHandler(opts: ChatHandlerOptions = {}): (req: Request, ...host: unknown[]) => Promise<Response> {
  return createChatCore(opts);
}

/** The chat handler with the server's hooks (`createWebMCPAgentServer`); `createChatHandler` is this with none. */
export function createChatCore(
  opts: ChatHandlerOptions = {},
  hooks: ChatCoreHooks = {},
): (req: Request, ...host: unknown[]) => Promise<Response> {
  const env = opts.env ?? (typeof process === "undefined" ? {} : process.env);
  const configured = typeof opts.model === "string" ? opts.model.trim() : env.WEB_AGENTS_MODEL?.trim() || DEFAULT_MODEL;
  // reported and resolved as normalized (`Groq/…` → `groq/…`); an id that doesn't parse fails on use, as before
  const modelId = ((): string => {
    try {
      return parseModelId(configured).id;
    } catch {
      return configured;
    }
  })();
  const instance = typeof opts.model === "object" ? (opts.model as ProviderLanguageModel) : undefined;
  const registry = flattenWebAgents(opts.agents ?? []);
  const level: ReasoningLevel = opts.effort
    ? opts.effort === "xhigh" || opts.effort === "max"
      ? "high"
      : opts.effort
    : (opts.reasoning ?? "low");
  let warnedUnavailable = false;
  const text = serverMessages(opts.messages);
  // its own rules when given; otherwise the process's, read at each line so a later configureRedaction applies
  const own = opts.redact === undefined || typeof opts.redact === "function" ? opts.redact : createRedactor(opts.redact);
  const redactor = (): Redactor => own ?? getRedactor();
  // on top of the redactor: its patterns miss some keys (a Groq `gsk_…`, HUMAIN's), so this server's own key values go too
  const mask = (line: string): string => maskProviderKeys(line, env);
  const sessions = opts.session ? createSessionKeeper(opts.session === true ? {} : opts.session, env, own) : undefined;
  const allowlist = opts.tools ? buildAllowlist(opts.tools, registry.values()) : undefined;
  const telemetry: ChatTelemetryOptions | false =
    opts.telemetry === false ? false : opts.telemetry === true || !opts.telemetry ? {} : opts.telemetry;
  const observability = opts.observability;
  // every skill and every name an agent uses, checked now (a bad one throws while the handler is created)
  const skills =
    opts.skills?.length || [...registry.values()].some((a) => a.skills?.length)
      ? createSkillRegistry(opts.skills ?? [], registry.values(), (level, line) =>
          console[level](`[web-agents/chat] ${mask(redactor().text(line))}`),
        )
      : undefined;
  const noSkills = new Map<string, ResolvedSkill>();
  /** Page tools named like a server tool, already reported (development only). */
  const shadowed = new Set<string>();
  const ownTools: ReadonlyMap<string, ServerTool> = hooks.serverTools?.tools ?? new Map();
  /** A name the server answers itself: a skill tool, or one of its server tools. */
  const answeredHere = (name: string): boolean => SERVER_TOOL_NAMES.includes(name) || ownTools.has(name);
  /** A tool the server runs inside the request (the step goes on after it): every one but a `confirm: true` tool. */
  const runsHere = (name: string): boolean => SERVER_TOOL_NAMES.includes(name) || (ownTools.has(name) && !ownTools.get(name)!.confirm);

  // ---------- telemetry's failures: logged once each, never the request's ----------
  const warned = new Set<string>();
  const warnOnce = (what: string, err: unknown): void => {
    if (warned.has(what)) return;
    warned.add(what);
    console.error(`[web-agents/chat] ${what} failed (logged once; the chat is unaffected): ${redactor().error(err)}`);
  };

  /** The layer's `flush`, capped, handed to the host's `waitUntil` when there is one; never awaited by the response. */
  const flush = (host: readonly unknown[]): void => {
    if (!observability) return;
    let pending: Promise<unknown>;
    try {
      pending = Promise.resolve(observability.flush());
    } catch (err) {
      pending = Promise.reject(err);
    }
    const ms = observability.exportTimeoutMs ?? EXPORT_TIMEOUT_MS;
    const done = capped(pending, ms > 0 ? ms : EXPORT_TIMEOUT_MS, (err) => warnOnce("observability.flush", err));
    try {
      findWaitUntil(opts.waitUntil, host)?.(done);
    } catch (err) {
      warnOnce("waitUntil", err);
    }
  };

  /** Tell `onRefused` and the layer, without content (the reason is redacted all the same). Never throws. */
  const report = (info: ChatRefusal, req: Request): void => {
    const safe: ChatRefusal = {
      status: info.status,
      error: redactor().text(info.error).slice(0, 64),
      ...(info.reason !== undefined && { reason: redactor().text(String(info.reason)).slice(0, 200) }),
      ...(info.trace && { trace: info.trace }),
    };
    if (telemetry && typeof telemetry.onRefused === "function") {
      try {
        telemetry.onRefused(safe, req);
      } catch (err) {
        warnOnce("telemetry.onRefused", err);
      }
    }
    try {
      observability?.refused?.(safe, req);
    } catch (err) {
      warnOnce("observability.refused", err);
    }
  };

  /**
   * Return `res`, a refusal, after reporting it. `error` / `reason` default to what its JSON body says (a guard's or
   * `beforeModel`'s own response), read from a copy, briefly.
   */
  const refuse = async (res: Response, req: Request, host: readonly unknown[], info: Partial<ChatRefusal> = {}): Promise<Response> => {
    let { error, reason } = info;
    if (error === undefined && res.headers.get("content-type")?.includes("json")) {
      const body = (await Promise.race([
        res
          .clone()
          .json()
          .catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 200)),
      ])) as { error?: unknown; reason?: unknown } | null;
      if (typeof body?.error === "string") error = body.error;
      if (reason === undefined && typeof body?.reason === "string") reason = body.reason;
    }
    report(
      { status: res.status, error: error ?? "refused", ...(reason !== undefined && { reason }), ...(info.trace && { trace: info.trace }) },
      req,
    );
    flush(host);
    return res;
  };

  /** The default model's availability (an instance is always available). */
  const availability = () =>
    instance
      ? { enabled: true, provider: "custom", message: "", missingEnv: [], viaGateway: false, hint: "" }
      : modelAvailability(modelId, env);

  // ---------- model id guidance: an offline hint and the provider's model list, once per id and key ----------
  type GuideEntry = { pending: Promise<ModelCheck>; result?: ModelCheck; retryAt?: number };
  const checks = new Map<string, GuideEntry>();
  const hinted = new Set<string>();
  /**
   * The model-list check for `id` with this env's key: started (and its hint logged) on first use, then reused. A
   * check that could not read the provider's list (`unverified`: slow, down) runs again after `MODEL_CHECK_RETRY_MS`,
   * so one blip on the first request doesn't silence the check for the life of the process.
   */
  const guide = (id: string): GuideEntry => {
    const spec = PROVIDERS[parseModelId(id).provider];
    const once = `${parseModelId(id).id}\n${spec ? (env[spec.envKey] ?? "") : ""}`;
    const check = checks.get(once);
    if (check && !(check.retryAt !== undefined && check.retryAt <= Date.now())) return check;
    if (!hinted.has(once)) {
      hinted.add(once);
      const { hint } = modelAvailability(id, env);
      // a disabled id already says its hint in the 503; an enabled one (a gateway key, a bare id) says it here, once
      if (hint) console.warn(`[web-agents/chat] ${mask(redactor().text(`${parseModelId(id).id}: ${hint}`))}`);
    }
    const entry: GuideEntry = {
      pending: checkModel(id, env, { maxOutputTokens: opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS }).then((result) => {
        entry.result = result;
        // a provider with a list that couldn't be read: try again later (one without a list stays unverified)
        if (result.status === "unverified" && spec?.models && spec && env[spec.envKey]) entry.retryAt = Date.now() + MODEL_CHECK_RETRY_MS;
        try {
          reportModelCheck(id, env, result, (line) => console.warn(`[web-agents/chat] ${mask(redactor().text(line))}`));
        } catch {
          // a log line never fails a request
        }
        return result;
      }),
    };
    checks.set(once, entry);
    return entry;
  };
  /** In development, wait up to 2 s for the check; in production return at once (it runs in the background). */
  const settle = async (check: { pending: Promise<ModelCheck> }): Promise<void> => {
    if (!isDev()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([check.pending, new Promise<void>((resolve) => (timer = setTimeout(resolve, MODEL_CHECK_WAIT_MS)))]);
    clearTimeout(timer);
  };

  /** The model for a request: the server's pick, else the agent's own id, else the handler's (an instance wins over ids). */
  const modelFor = async (
    agent: WebAgent | undefined,
    req: Request,
  ): Promise<{ model: LanguageModel; provider: string; id: string; check?: ReturnType<typeof guide> }> => {
    const picked = hooks.modelOf?.(req, agent);
    if (typeof picked === "object") {
      const own = picked as ProviderLanguageModel;
      return { model: own, provider: "custom", id: (own as { modelId?: string }).modelId ?? "custom" };
    }
    if (picked === undefined && instance && !agent?.model) return { model: instance, provider: "custom", id: instance.modelId ?? "custom" };
    const id = parseModelId(picked ?? agent?.model ?? modelId).id;
    // The check settles (in development) before the model is built: never refuses, the provider's answer decides, but
    // it explains a 404, and its cached list tells resolveModel a model can't stream on the first request (D16). A
    // disabled id is not checked: resolveModel throws for it, and its 503 already says the hint.
    const check = modelAvailability(id, env).enabled ? guide(id) : undefined;
    if (check) await settle(check);
    return { ...(await resolveModel(id, env)), id, check };
  };

  return async (req, ...host) => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (req.method !== "GET" && req.method !== "POST") return refuse(json({ error: "method_not_allowed" }, 405), req, host);

    if (isCrossSite(req)) return refuse(json({ error: "forbidden", message: "Cross-site requests are not allowed." }, 403), req, host);
    const blocked = await opts.guard?.(req);
    if (blocked) return refuse(blocked, req, host);
    const available = availability();
    if (req.method === "GET") {
      const res = json({
        enabled: available.enabled,
        model: instance ? (instance.modelId ?? "custom") : modelId,
        provider: available.provider,
        agents: [...registry.keys()],
      });
      if (!sessions || !available.enabled) return res;
      // the page's first request: start a session, or keep the one it has (renewed when due)
      const current = await sessions.read(req);
      if (!current) return withCookie(res, await sessions.issue(req));
      return withCookie(res, sessions.due(current) ? await sessions.issue(req, current) : undefined);
    }

    // with the server's own pick, the server checked the request's model already (resolveModel still answers 503)
    if (!available.enabled && !hooks.modelOf) {
      if (!warnedUnavailable) {
        warnedUnavailable = true;
        console.warn(`[web-agents/chat] chat is disabled: ${redactor().text(available.message)}`);
      }
      return refuse(json({ error: "chat_disabled", message: available.message }, 503), req, host, { error: "chat_disabled" });
    }
    // before the body is read: a request without a session costs nothing
    let session: ChatSession | undefined;
    if (sessions) {
      session = await sessions.read(req);
      if (!session)
        return refuse(
          json({ error: "session_required", message: "No chat session: GET this endpoint first (the page does)." }, 401),
          req,
          host,
          {
            error: "session_required",
          },
        );
    }
    const body = await readBody(req);
    if (!body.ok) {
      const status = body.response.status;
      return refuse(body.response, req, host, {
        error: "bad_request",
        reason: status === 413 ? "body_too_large" : status === 415 ? "not_json_content_type" : "not_json",
      });
    }
    const parsed = chatRequestSchema.safeParse(body.value);
    if (!parsed.success) {
      const issues = parsed.error.issues.slice(0, 10);
      const first = issues[0]?.path.join(".");
      // the trace ids, when they were the valid part: the refusal still joins its run
      const traced = chatTraceSchema.safeParse((body.value as { trace?: unknown } | null)?.trace);
      return refuse(json({ error: "bad_request", issues }, 400), req, host, {
        error: "bad_request",
        reason: first?.startsWith("trace") ? "invalid_trace" : first || "invalid_body",
        ...(traced.success && { trace: traced.data }),
      });
    }
    const { messages, page, trace } = parsed.data;
    // a page tool may not take a name the server answers itself (D3): dropped, said once in development
    const offered = parsed.data.tools.filter((t) => {
      if (!answeredHere(t.name)) return true;
      if (isDev() && !shadowed.has(t.name)) {
        shadowed.add(t.name);
        const whose = ownTools.has(t.name) ? "a server tool" : "the server's skills";
        console.warn(
          `[web-agents/chat] The page offers a tool named "${t.name}": that name belongs to ${whose}, so the page's tool is dropped.`,
        );
      }
      return false;
    });
    const agent = parsed.data.agent ? registry.get(parsed.data.agent) : undefined;
    const pageTools = hooks.toolsFor ? hooks.toolsFor(agent, offered) : allowlist ? applyAllowlist(offered, allowlist) : offered;
    if (parsed.data.agent && !agent) {
      return refuse(
        json(
          { error: "bad_request", message: `Unknown agent "${parsed.data.agent}": register it with createChatHandler({ agents }).` },
          400,
        ),
        req,
        host,
        { error: "bad_request", reason: "unknown_agent", trace },
      );
    }
    if (opts.requireAgent && !agent) {
      return refuse(
        json({ error: "bad_request", message: "Name an agent: this endpoint only runs its registered agents." }, 400),
        req,
        host,
        {
          error: "bad_request",
          reason: "agent_required",
          trace,
        },
      );
    }
    const refused = await opts.beforeModel?.(req, { agent, session: session?.id, trace });
    if (refused) return refuse(refused, req, host, { trace });
    const renewal = session && sessions?.due(session) ? await sessions.issue(req, session) : undefined;
    const context: ChatRequestContext = {
      agent,
      session: session?.id,
      trace,
      traceparent: validTraceparent(req.headers.get("traceparent")),
    };

    const maxSteps = agent?.maxSteps ?? opts.maxSteps ?? 8;
    const stepsTaken = stepsThisTurn(messages, runsHere);
    const budgetSpent = stepsTaken >= maxSteps;

    // ---------- the model call, inside the layer's trace context when there is one ----------
    const serve = async (): Promise<Response> => {
      try {
        const { model, provider, id, check } = await modelFor(agent, req);
        // ---------- skills: the agent's, available now (a remote first fetch waits; a revalidation never does) ----------
        const schedule: Schedule = (work) => {
          const quiet = work.catch(() => {});
          try {
            findWaitUntil(opts.waitUntil, host)?.(quiet);
          } catch (err) {
            warnOnce("waitUntil", err);
          }
        };
        const skillSet = skills ? await skills.resolve(agent?.skills, schedule) : noSkills;
        const offerSkills = !budgetSpent && skillSet.size > 0;
        /** Each skill call's stub for the browser, by call id (filled by the tools' `execute`). */
        const stubs = new Map<string, ToolOutput>();
        // ---------- server tools: earlier calls opened (a confirmed one run now), this agent's offered (D9, D10, D12) ----------
        const own = hooks.serverTools;
        const toolState = newServerToolState();
        const toolReq: ServerToolRequest | undefined = own && {
          tools: own.tools,
          sealer: own.sealer,
          request: req,
          session: own.sessionOf(req),
          redactor,
          log: (line) => console.error(`[web-agents/chat] ${mask(redactor().text(line))}`),
        };
        if (toolReq) await openServerCalls(messages as AgentMessage[], toolReq, toolState);
        const serverSet =
          toolReq && !budgetSpent ? serverToolSet(serverToolsFor(agent, own!.tools), toolReq, toolState) : { run: {}, pending: {} };
        const serverRun = { ...(offerSkills ? skillToolSet(skillSet, stubs) : {}), ...serverSet.run };
        // the server's allowlist already applied the agent's list: only its delegate tools are left to add
        let settings = toToolLoopAgentSettings(hooks.toolsFor && agent ? { ...agent, tools: undefined } : agent, {
          model,
          tools: pageTools,
          path: samePagePath(page?.url, req.headers.get("origin")),
          base: opts.system ?? DEFAULT_SYSTEM_PROMPT,
          extraInstructions: budgetSpent ? text.toolBudget : undefined,
          toolSet: budgetSpent ? {} : undefined,
          maxOutputTokens: hooks.maxOutputTokensOf?.(req) ?? opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
          providerOptions: provider === "custom" ? undefined : providerOptionsFor(provider, level, id),
          skills: offerSkills ? skillListing(skillSet) : undefined,
          serverTools: Object.keys(serverRun).length ? serverRun : undefined,
          pendingTools: serverSet.pending,
          stepsLeft: maxSteps - stepsTaken,
          budgetNote: text.toolBudget,
          quotes: hasQuotes(messages),
        });
        if (telemetry) settings = { ...settings, ...(await requestTelemetry(telemetry, req, context)) };
        // recorded content shows a server call's display, never its result (R-RED-10)
        const integrations = settings.telemetry?.integrations;
        if (toolReq && integrations)
          settings = { ...settings, telemetry: { ...settings.telemetry, integrations: recordedIntegrations(integrations, toolState) } };
        if (opts.prepareAgent) settings = opts.prepareAgent(settings, { agent, request: req, session: session?.id, trace });
        // The AI SDK's default `onError` prints the raw error (a provider's message can echo a key): the stream's
        // `onError` below logs it, redacted. An app that sets its own through `prepareAgent` keeps it.
        const loop = new ToolLoopAgent<never, ToolSet>({ onError: () => {}, ...settings });
        const usageToClient = telemetry !== false && telemetry.usageToClient !== false;
        const stream = await createAgentUIStream({
          agent: loop,
          // every skill call's answer written again from this server's copy: the browser's version never counts (D23)
          // and every server call's from its sealed copy, opened above (D10)
          uiMessages: rehydrateServerCalls(rehydrateSkillCalls(toUIMessages(messages as AgentMessage[]), skillSet), toolState),
          // each quote as an escaped `<quote page="…">` block, in place before the person's text (D20)
          convertDataPart: convertQuotePart,
          abortSignal: req.signal,
          sendReasoning: true,
          // the step's usage and model on the stream's last chunk (`finish`), for the browser's run events
          messageMetadata: usageToClient
            ? ({ part }) => {
                if (part.type !== "finish") return undefined;
                try {
                  const usage = pickUsage(part.totalUsage);
                  return { ...(usage && { usage }), model: id };
                } catch {
                  return undefined;
                }
              }
            : undefined,
          onError: (err) => {
            // A bad tool call goes back to the model as that call's error: say exactly what was wrong.
            if (NoSuchToolError.isInstance(err)) return text.notOnPage(err.toolName);
            if (InvalidToolInputError.isInstance(err)) return `Error [invalid_input]: Invalid input for "${err.toolName}": ${err.message}`;
            // a server tool's failure: already the model's coded, redacted text
            if (err instanceof ServerToolError) return mask(err.message);
            const { code, sentence, detail, log } = describeModelError(err, undefined, redactor(), check?.result?.suggestions[0]);
            console.error(`[web-agents/chat] model error: ${mask(log)}`);
            const upstream = (err as { statusCode?: unknown } | null)?.statusCode;
            report({ status: 502, error: "model_error", ...(typeof upstream === "number" && { reason: String(upstream) }), trace }, req);
            // The widget picks its (translated) text by code: the tool-error convention, `Error [<code>]: <text>`. A
            // detail (development only) goes on the next line, shown under it.
            return mask(`Error [${code}]: ${sentence}${detail ? `\n${detail}` : ""}`);
          },
        });
        // the browser gets a stub for each skill answer, never the skill's text
        // and a server call's result only sealed, with its redacted input and `display` (D10, R-RED-10)
        const hidden = stream.pipeThrough(hideSkillText(stubs));
        const streamed = createUIMessageStreamResponse({
          stream: toolReq ? hidden.pipeThrough(sealServerStream(toolReq, toolState)) : hidden,
        });
        const res = withCookie(streamed, renewal);
        if (!observability) return res;
        if (!res.body) {
          flush(host);
          return res;
        }
        // flushed once the stream ends (read, cancelled or failed): never before, and never holding it
        return new Response(
          onStreamEnd(res.body, () => flush(host)),
          { status: res.status, statusText: res.statusText, headers: res.headers },
        );
      } catch (err) {
        // an edited sealed value: refused before any model call (R-STOOL-9)
        if (err instanceof SealedTamperedError) {
          return refuse(json({ error: "bad_request", reason: "sealed_tampered", message: err.message }, 400), req, host, {
            error: "bad_request",
            reason: "sealed_tampered",
            trace,
          });
        }
        if (err instanceof ModelUnavailableError) {
          console.error(`[web-agents/chat] ${mask(redactor().error(err))}`);
          return refuse(json({ error: "chat_disabled", message: mask(err.message) }, 503), req, host, {
            error: "chat_disabled",
            reason: "model_unavailable",
            trace,
          });
        }
        // the message only, redacted: never the request (its body holds the conversation) nor a provider's echo of a key
        console.error(`[web-agents/chat] request failed: ${mask(redactor().error(err))}`);
        return refuse(json({ error: "server_error", message: text.serverError }, 500), req, host, { error: "server_error", trace });
      }
    };
    if (!observability) return serve();

    // A layer that fails must not fail the request: served without it, and never twice.
    let served: Promise<Response> | undefined;
    const once = (): Promise<Response> => (served ??= serve());
    try {
      const res = await observability.withContext(req, once);
      if (res instanceof Response) return res;
    } catch (err) {
      warnOnce("observability.withContext", err);
    }
    return once();
  };

  /** The request's telemetry settings: the ids, the app's `metadata` (capped, checked), the layer's part. */
  async function requestTelemetry(
    options: ChatTelemetryOptions,
    req: Request,
    context: ChatRequestContext,
  ): Promise<Pick<WebAgentSettings, "telemetry" | "runtimeContext">> {
    let extra = {};
    if (options.metadata) {
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`metadata took longer than ${METADATA_TIMEOUT_MS} ms`)), METADATA_TIMEOUT_MS);
        });
        try {
          extra = checkedMetadata(await Promise.race([Promise.resolve().then(() => options.metadata!(req, context)), late]));
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        warnOnce("telemetry.metadata", err);
      }
    }
    let layer = {};
    if (observability) {
      try {
        layer = observability.telemetry(context) ?? {};
      } catch (err) {
        warnOnce("observability.telemetry", err);
      }
    }
    return telemetrySettings(options, context, extra, layer);
  }
}
