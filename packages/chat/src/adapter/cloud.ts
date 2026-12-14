/**
 * The cloud adapter: Claude on your server (`/api/chat`, see ../server), tools
 * on the page. Each step POSTs the conversation and the page's current tools;
 * the model's reply streams back; any tool calls run here, one at a time (one
 * page, one cursor), and their results go out with the next step.
 *
 * The history only ever grows at the end (outputs are truncated when they are
 * recorded, not later), so each request repeats the last one's prefix: the
 * model's signed reasoning stays valid and the prompt cache keeps hitting.
 */
import type { AgentServerClient } from "@webmcp-agents/core/agent-server";
import { getRedactor } from "@webmcp-agents/core/redact";
import { en } from "../customize/en";
import type { ChatErrorCode } from "../customize/types";
import type { RunRef } from "../session/run-events";
import { displayName, LIMITS, newId } from "../shared";
import type { AdapterStatus, AgentAdapter, AgentMessage, AgentRunRequest, AgentStreamPart } from "../types";
import { fitStructuredContent, outputText, readParts, type StepMetadata, toolOutputForModel } from "./wire";

/** Options for `createCloudAdapter`. */
export interface CloudAdapterOptions {
  /**
   * The chat endpoint. Default "/api/chat". The agent server's chat route works here too (`"/api/agents/chat"`): its
   * session and availability are then read from the manifest at the parent path.
   */
  api?: string;
  /** The adapter's id (the switcher remembers the choice by it). Default "cloud"; set one per endpoint when a page offers several. */
  id?: string;
  /**
   * Tool steps per user message. One more request follows the last step, and the server answers it without tools,
   * so the model sums up. Default 8; keep it equal to the handler's `maxSteps`.
   */
  maxSteps?: number;
  /** Extra request headers (auth, CSRF), or a function returning them per request. */
  headers?: Record<string, string> | (() => Record<string, string>);
  /**
   * Headers for the request that starts a chat session (`createChatHandler({ session })`), awaited only when the
   * server asks for one (a `401 session_required`): a bot check's token, e.g. `turnstileHeaders({ siteKey })`.
   * A throw is shown as "Couldn't start a chat session". Default: none.
   */
  sessionHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  /** Injectable for tests and custom transports. Default `globalThis.fetch`. */
  fetch?: typeof fetch;
  /**
   * Shown in the adapter switcher. Default: the model the endpoint reports, e.g. "Claude Opus 5.5 (cloud)" or
   * "GPT-5.5 (cloud)" ("Cloud" until the first check answers).
   */
  label?: string;
}

type ErrorPart = Extract<AgentStreamPart, { type: "error" }>;

/** The status codes the endpoint answers with, and the catalog code each one is. */
const ERROR_CODES: Record<number, ChatErrorCode> = {
  400: "bad_request",
  413: "bad_request",
  415: "bad_request",
  429: "rate_limited",
  503: "chat_disabled",
};

/** A failure part: the catalog code (the chat words it) and the English text for callers that are not the UI. */
const fail = (code: ChatErrorCode): ErrorPart => ({ type: "error", error: en.errors[code], code });

/** A 401 that means "no chat session" (`createChatHandler({ session })`), the one refusal worth a retry. */
async function sessionMissing(res: Response): Promise<boolean> {
  const body = (await res
    .clone()
    .json()
    .catch(() => null)) as { error?: string } | null;
  return body?.error === "session_required";
}

/**
 * What a refused or failed request means to the person, as a code: only "not configured" disables the chat. Derived
 * from the status and the body, so a 0.4.0 server (which sends fewer codes) gets the same codes.
 */
async function failure(res: Response): Promise<ErrorPart> {
  const body = (await res.json().catch(() => null)) as { error?: string; reason?: string } | null;
  if (res.status === 401 && body?.error === "session_required") return fail("session");
  if (res.status === 400 && body?.error === "model_not_allowed") return fail("unknown_model");
  if (res.status === 503 && body?.reason === "daily_budget") return fail("daily_limit");
  if (res.status === 503 && body?.error !== "chat_disabled") return fail("busy");
  if (res.status === 429 && Number(res.headers.get("retry-after")) > 3600) return fail("daily_limit");
  return fail(ERROR_CODES[res.status] ?? "unknown");
}

/**
 * The agent server's base path for a chat endpoint ending in `/chat` (`/api/agents/chat` → `/api/agents`), where its
 * manifest is served; undefined for any other endpoint. The query, if any, is dropped (the manifest takes none).
 */
function manifestUrlOf(api: string): string | undefined {
  const path = api.split(/[?#]/)[0]!;
  if (!/\/chat\/?$/.test(path)) return undefined;
  return path.replace(/\/chat\/?$/, "") || "/";
}

/** After a failed availability check, try again on the next status() call this many ms later. */
const RECHECK_MS = 10_000;

/**
 * The newest messages that fit the server's cap, starting at a user message. Rare (160 messages is a long chat):
 * dropping the oldest turns costs a prompt-cache miss once, which beats a conversation that can't continue.
 */
function window(history: AgentMessage[]): AgentMessage[] {
  if (history.length <= LIMITS.messages) return history;
  let start = history.length - LIMITS.messages;
  while (start < history.length - 1 && history[start]!.role !== "user") start++;
  return history.slice(start);
}

/** The history as the server takes it: a sub-agent's nested run stays in the browser (the server sees the call and its result); `page` stamps stay too (`withPageMoves` already turned a change of page into text). */
const forServer = (history: AgentMessage[]): AgentMessage[] =>
  history.map(({ page: _page, ...m }) => ({
    ...m,
    // a stored result from before the cap (or recorded elsewhere) is fitted here, so the conversation recovers
    parts: m.parts.map((p) =>
      p.type === "tool" ? { ...p, ...(p.agent && { agent: undefined }), ...(p.output && { output: fitStructuredContent(p.output) }) } : p,
    ),
  }));

/** The id pattern the server accepts in `trace` (`chatRequestSchema`), and its step range. */
const TRACE_ID = /^[a-zA-Z0-9_.-]{1,64}$/;
const MAX_TRACE_STEP = 64;

/**
 * The `trace` field of a step request: the run's ids and the step number. Omitted (the request is then untraced, as
 * from a 0.4.0 page) when an id would not pass the server's check or the step is past 64, so the ids can never be
 * the reason a request is refused.
 */
function traceFor(ref: RunRef | undefined, step: number): { conversation: string; run: string; step: number; parent?: string } | undefined {
  if (!ref || step > MAX_TRACE_STEP) return undefined;
  if (!TRACE_ID.test(ref.conversation) || !TRACE_ID.test(ref.run) || (ref.parent !== undefined && !TRACE_ID.test(ref.parent)))
    return undefined;
  return { conversation: ref.conversation, run: ref.run, step, ...(ref.parent !== undefined && { parent: ref.parent }) };
}

/** What the chat adds when it talks to the provider's agent server itself (`model`, or no adapter at all). */
interface ServerChatOptions {
  /** The provider's agent server: status from its manifest, every request through its session. */
  server: AgentServerClient;
  /** The server model name each request carries. Default: none (the server's default). */
  model?: string;
}

/** Each page check said once per page (the adapter is shared, but a second chat may make its own). */
const told = new Set<string>();
const tell = (key: string, say: () => void): void => {
  if (told.has(key)) return;
  told.add(key);
  say();
};

/**
 * A server chat adapter's status, from the manifest the provider read: the page checks (R-CMODEL-3, R-ACC-3,
 * R-MAN-2) happen here, each said once in the console. Before the first message: a model name the server does not
 * define, a challenge the page does not answer, a manifest that could not be read.
 */
function serverStatus(
  server: AgentServerClient,
  model: string | undefined,
  unavailable: (code: ChatErrorCode) => AdapterStatus,
): AdapterStatus {
  const state = server.state();
  if (state.status === "loading") return { state: "loading" };
  if (state.status === "error") {
    // the client logs an unreachable server itself; a missing one only matters now that a chat needs it
    if (state.reason === "missing")
      tell(`missing ${server.endpoint}`, () => console.warn(`[webmcp-agents] ${state.message} The chat is off.`));
    return unavailable("network");
  }
  // the client named the missing prop or the failed challenge
  if (state.session) return unavailable("session");
  const { chat } = state.manifest;
  if (!chat.enabled) return unavailable("chat_disabled");
  if (model !== undefined && chat.models && !chat.models.includes(model)) {
    tell(`model ${server.endpoint} ${model}`, () =>
      console.error(
        `[webmcp-agents] The server has no model named ${JSON.stringify(model)}. Its models: ${chat.models!.join(", ")}. Sending is off until model names one of them.`,
      ),
    );
    return unavailable("unknown_model");
  }
  return { state: "ready" };
}

/** An agent backed by `/api/chat` (a frontier model on your server); tools run on the page. Create it once per page. */
export function createCloudAdapter(opts: CloudAdapterOptions = {}): AgentAdapter {
  return cloudAdapter(opts);
}

/** The chat adapter for the provider's agent server and one of its model names: no GET of its own, no session of its own. */
export function createServerChatAdapter({ server, model }: ServerChatOptions): AgentAdapter {
  return cloudAdapter({ api: server.url("chat"), id: model === undefined ? "server" : `model:${model}`, label: model }, { server, model });
}

function cloudAdapter(opts: CloudAdapterOptions, own?: ServerChatOptions): AgentAdapter {
  const api = opts.api ?? "/api/chat";
  const maxSteps = opts.maxSteps ?? 8;
  const doFetch = (...args: Parameters<typeof fetch>) => (opts.fetch ?? globalThis.fetch)(...args);
  const headers = (): Record<string, string> => ({
    "content-type": "application/json",
    ...(typeof opts.headers === "function" ? opts.headers() : opts.headers),
  });

  // ---------- the agent server (D18): its chat route takes no GET; the session and status are its manifest's ----------
  const parent = manifestUrlOf(api);
  /** The manifest's URL, once a GET on `api` answered 405: from then on every GET goes there. */
  let manifestUrl: string | undefined;
  /**
   * A GET on the endpoint: `api` (`createChatHandler`), or, once that answers 405 on an `…/chat` endpoint, the agent
   * server's manifest at the parent path, which starts the session (`createWebMCPAgentServer`).
   */
  const get = async (init: RequestInit): Promise<{ res: Response; manifest: boolean }> => {
    if (manifestUrl) return { res: await doFetch(manifestUrl, init), manifest: true };
    const res = await doFetch(api, init);
    if (res.status !== 405 || !parent) return { res, manifest: false };
    manifestUrl = parent;
    return { res: await doFetch(manifestUrl, init), manifest: true };
  };

  // ---------- status: a GET, re-tried after a failure ----------
  const unavailable = (code: ChatErrorCode): AdapterStatus => ({ state: "unavailable", reason: en.errors[code], code });
  let status: AdapterStatus = { state: "loading" };
  /** The endpoint's model and provider, from GET: the default label is built from them. */
  let served: { model?: string; provider?: string } = {};
  let checking = false;
  let checkedAt = 0;
  const listeners = new Set<() => void>();
  const setStatus = (next: AdapterStatus): void => {
    if (JSON.stringify(next) === JSON.stringify(status)) return;
    status = next;
    for (const l of listeners) l();
  };
  const check = (): void => {
    if (own) {
      void own.server.load();
      setStatus(serverStatus(own.server, own.model, unavailable));
      return;
    }
    if (checking || (status.state !== "loading" && (status.state === "ready" || Date.now() - checkedAt < RECHECK_MS))) return;
    checking = true;
    get({ headers: headers() })
      .then(async ({ res, manifest }) => {
        if (manifest) {
          // the manifest names models, never a provider's id: the label stays "Cloud"
          const body = (await res.json().catch(() => null)) as { chat?: { enabled?: boolean } } | null;
          setStatus(res.ok && body?.chat?.enabled ? { state: "ready" } : unavailable("chat_disabled"));
          return;
        }
        const body = (await res.json().catch(() => null)) as { enabled?: boolean; model?: string; provider?: string } | null;
        if (body) served = { model: body.model, provider: body.provider };
        setStatus(res.ok && body?.enabled ? { state: "ready" } : unavailable("chat_disabled"));
      })
      .catch(() => setStatus(unavailable("network")))
      .finally(() => {
        checking = false;
        checkedAt = Date.now();
      });
  };

  return {
    id: opts.id ?? "cloud",
    // its server runs server tools (and skills): an agent's server tool ids are not skipped here
    serverTools: true,
    // a getter: the switcher re-renders on status changes, and the model name arrives with the first one
    get label() {
      if (opts.label) return opts.label;
      if (!served.model) return "Cloud";
      // Anthropic through its own SDK keeps the historical label
      return served.provider === "anthropic" && served.model.startsWith("anthropic/claude")
        ? "Claude (cloud)"
        : `${displayName(served.model)} (cloud)`;
    },
    // the chat words the name from these (`adapter.cloud`, `adapter.cloudNamed`); an explicit label wins
    get labelParts() {
      if (opts.label) return undefined;
      if (!served.model) return { kind: "cloud" as const };
      const model = served.provider === "anthropic" && served.model.startsWith("anthropic/claude") ? "Claude" : displayName(served.model);
      return { kind: "cloud" as const, model };
    },
    status() {
      if (typeof window !== "undefined") check();
      return status;
    },
    subscribe(listener) {
      listeners.add(listener);
      // the manifest's changes are this adapter's
      const off = own?.server.subscribe(() => setStatus(serverStatus(own.server, own.model, unavailable)));
      return () => {
        listeners.delete(listener);
        off?.();
      };
    },

    async *run(req: AgentRunRequest): AsyncGenerator<AgentStreamPart> {
      const disable = (part: AgentStreamPart): AgentStreamPart => {
        if (part.type === "error" && part.code === "chat_disabled") setStatus(unavailable("chat_disabled"));
        return part;
      };
      const { signal } = req;
      const history: AgentMessage[] = structuredClone(req.messages);
      const aborted = { type: "finish", reason: "aborted" } as const;
      // the agent's own budget wins; the server applies the same rule
      const steps = req.agent?.maxSteps ?? maxSteps;

      // maxSteps tool steps, then one more request: the server gives it no tools, so the model answers.
      for (let step = 1; step <= steps + 1; step++) {
        if (signal.aborted) return yield aborted;
        yield { type: "step-start", step };

        // ---------- 1. one model step ----------
        let res: Response;
        try {
          const body = JSON.stringify({
            messages: forServer(window(history)),
            tools: req.tools, // read fresh: the page's tools change between steps
            // the model reads it: credentials, hash and sensitive parameters dropped (design §8.3 row 6)
            page: typeof location === "undefined" ? undefined : { url: getRedactor().url(location.href, { for: "model" }) },
            agent: req.agent?.id, // only the id: the server holds the instructions
            // a server model's name, never a provider or a model id (R-CMODEL-2)
            ...(own?.model !== undefined && { model: own.model }),
            // the run's ids, for the server's telemetry: a 0.4.0 server strips the unknown field
            trace: traceFor(req.ref, step),
          });
          // the step's server span sits under this run's (W3C trace context)
          const trace: Record<string, string> = req.ref?.traceparent ? { traceparent: req.ref.traceparent } : {};
          const init: RequestInit = { method: "POST", headers: { ...headers(), ...trace }, signal, body };
          const post = () => doFetch(api, init);
          // the provider's server: its session, read again on a 401
          res = own ? await own.server.fetch("chat", init) : await post();
          // no session yet (run before the first check answered) or it expired: the GET starts one, then retry once
          if (!own && res.status === 401 && (await sessionMissing(res))) {
            let extra: Record<string, string> = {};
            try {
              extra = (await opts.sessionHeaders?.()) ?? {};
            } catch (err) {
              if (signal.aborted) return yield aborted;
              console.warn("[web-agents/chat] couldn't get the session headers:", getRedactor().error(err));
            }
            await get({ headers: { ...headers(), ...extra }, signal });
            res = await post();
          }
        } catch {
          if (signal.aborted) return yield aborted;
          return yield fail("network");
        }
        if (!res.ok || !res.body) return yield disable(await failure(res));
        setStatus({ state: "ready" });

        // ---------- 2. stream the reply into history ----------
        // one assistant message per model step: a response with a skill load and the reply is two (readParts)
        const messageId = newId("a");
        let assistant: AgentMessage = { id: messageId, role: "assistant", parts: [] };
        const response: AgentMessage[] = [assistant];
        history.push(assistant);
        yield { type: "message-start", messageId };
        const calls: { id: string; name: string; input: unknown; runsOn?: "server"; serverConfirm?: true; sealedInput?: string }[] = [];
        let metadata: StepMetadata = {};
        /**
         * A call by id: this response's, in whichever of its messages it sits, else an earlier one (a confirmed server
         * call, answered at the start of this response).
         */
        const toolPart = (id: string) => {
          for (const m of [...response, ...history]) {
            const found = m.parts.find((p) => p.type === "tool" && p.id === id);
            if (found?.type === "tool") return found;
          }
          return undefined;
        };
        try {
          for await (const part of readParts(
            res.body,
            messageId,
            (m) => {
              metadata = { ...metadata, ...m };
            },
            () => newId("a"),
          )) {
            if (part.type === "error") return yield part;
            if (part.type === "message-start") {
              assistant = { id: part.messageId, role: "assistant", parts: [] };
              response.push(assistant);
              history.push(assistant);
            }
            if (part.type === "text-delta") {
              const last = assistant.parts.at(-1);
              if (last?.type === "text") last.text += part.delta;
              else assistant.parts.push({ type: "text", text: part.delta });
            } else if (part.type === "reasoning") {
              assistant.parts.push({ type: "reasoning", text: part.text, providerMetadata: part.providerMetadata });
            } else if (part.type === "tool-call") {
              assistant.parts.push({
                type: "tool",
                id: part.id,
                name: part.name,
                input: part.input,
                state: "running",
                providerMetadata: part.providerMetadata,
                ...(part.runsOn && { runsOn: part.runsOn }),
                ...(part.serverConfirm && { serverConfirm: true as const, sealedInput: part.sealedInput }),
              });
              calls.push(part);
            } else if (part.type === "tool-error" || part.type === "tool-result") {
              // unparseable input (answered with the error), or a call the server answered itself (a skill load):
              // recorded as it came, never run on the page
              const tool = toolPart(part.id);
              if (tool) {
                Object.assign(
                  tool,
                  part.type === "tool-error"
                    ? { state: "error", error: part.error }
                    : { state: "done", output: part.output, ...(part.sealed && { sealed: part.sealed }) },
                );
              }
              const at = calls.findIndex((c) => c.id === part.id);
              if (at !== -1) calls.splice(at, 1);
            }
            yield part;
          }
        } catch {
          if (signal.aborted) return yield aborted;
          return yield fail("network");
        }
        // the step's reply is complete: its usage (when the server sent it) closes it, before any tool runs
        yield { type: "step-finish", step, ...metadata };
        if (calls.length === 0) return yield { type: "finish", reason: "stop" };
        if (step > steps) break; // the summary request still called tools: stop here

        // ---------- 3. run the tool calls on the page, in order ----------
        for (const call of calls) {
          // recorded truncated, once (here and in the session): later requests repeat exactly what this one sends
          const recorded = toolOutputForModel(await req.callTool(call));
          const tool = toolPart(call.id);
          if (tool) Object.assign(tool, { state: recorded.isError ? "error" : "done", output: recorded });
          yield recorded.isError
            ? { type: "tool-error", id: call.id, error: outputText(recorded) }
            : { type: "tool-result", id: call.id, output: recorded };
          if (signal.aborted) return yield aborted;
        }
      }
      yield { type: "finish", reason: "max-steps" };
    },
  };
}

let shared: AgentAdapter | undefined;

/**
 * The adapter `agent.invoke`, `useWebAgent` and `<AgentChat>` use when given none: one `createCloudAdapter()` per
 * page, created on first use, so they share its availability check.
 */
export const getDefaultAdapter = (): AgentAdapter => (shared ??= cloudAdapter({}));
