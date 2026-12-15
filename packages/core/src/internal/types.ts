/**
 * The contract between the chat widget and whatever agent drives it, shared by the client and the server: messages,
 * parts and the stream an adapter reports. An adapter owns the model ↔ tool loop; the widget only renders its parts.
 * The server's chat adapter and the on-device one (`@webmcp-agents/client/local`) both implement it.
 */
import type { JSONSchema, ModelContextToolResult } from "../index";
import type { WebAgent } from "../agent";
import type { ChatErrorCode } from "./errors";
import type { RunRef, StepUsage } from "./run-types";

/** A page tool as the model sees it. */
export interface ToolDescriptor {
  name: string;
  description: string;
  inputSchema: JSONSchema;
}

/** What a tool call returns: an MCP result, `{ content, isError? }`. */
export type ToolOutput = ModelContextToolResult;

/** Whether an adapter can run right now (the composer explains anything but `ready`). */
export type AdapterStatus =
  | { state: "ready" }
  /** `code`: why, as a catalog code, so the chat words it in the page's language (`reason` stays for other callers). */
  | { state: "unavailable"; reason: string; code?: ChatErrorCode }
  /** `note`: a caveat for the download card, e.g. "No WebGPU here: a smaller, slower model runs on the CPU." */
  | { state: "needs-download"; bytes?: number; note?: string }
  | { state: "downloading"; progress: number }
  /** Starting up: connecting, or a model already on this device being read from disk (`progress`, 0–1, when known). */
  | { state: "loading"; progress?: number }
  | { state: "error"; error: string };

/** A model an adapter can run, for a picker: what it is good at and what it costs to get. */
export interface ModelChoice {
  id: string;
  /** Short name, e.g. "Qwen3 0.6B". */
  label: string;
  /** One sentence on when to pick it, e.g. "Fastest. Good at short tool calls." */
  brief: string;
  /** Download size in bytes, when known. */
  bytes?: number;
  /** Already on this device: no download. */
  cached?: boolean;
  /** The adapter's default. */
  recommended?: boolean;
  /** The one in use. */
  selected?: boolean;
}

/**
 * Where a tool call is: running, parked on a confirmation the person must click (`awaiting-confirmation`, set from
 * core's `park` event), waiting for the person to answer something the chat itself shows (`awaiting-answer`: a tool
 * the chat answers, such as a catalog component, set by the session while the call waits through
 * `ChatToolContext.waitForAnswer`), or finished. An `awaiting-answer` card never offers Confirm / Decline: nothing on
 * the page is parked. Both waiting states are open: Stop, a reload and a send end them.
 */
export type ToolCallState = "running" | "awaiting-confirmation" | "awaiting-answer" | "done" | "error" | "cancelled";

/**
 * A passage the person quoted from the page, sent with their message (user messages only, before its text part).
 * The server hands it to the model as quoted data, never merged into the person's words.
 */
export interface QuotePart {
  type: "quote";
  /** The passage, at most `LIMITS.quote` (2,000) characters: longer selections are cut at the limit. */
  text: string;
  /** Set when the selection was longer than the limit and `text` holds only its start: the model is told so. */
  shortened?: true;
  /**
   * Where the passage came from: the page's path (same-origin, e.g. "/products/mug"). The server drops a source that
   * is not a same-origin path; the text still reaches the model.
   */
  source?: { path: string };
}

/** A quote as a caller hands it to `send(text, { quotes })`: a `QuotePart` without its `type`. */
export type QuoteInput = Omit<QuotePart, "type">;

/** What can ride on a sent message besides its text (`session.send(text, options)`). */
export interface SendOptions {
  /**
   * Passages the person quoted from the page, in the order they were added; they go before the text. The session
   * keeps the first `LIMITS.quotes` (8), cuts each to `LIMITS.quote` (2,000) characters (marking it `shortened`) and
   * drops empty ones, so a request never fails the server's limits. Default: none.
   */
  quotes?: readonly QuoteInput[];
}

/** One piece of a message. */
export type AgentPart =
  | { type: "text"; text: string }
  /** A quoted passage (user messages only; see `QuotePart`). */
  | QuotePart
  /**
   * The model's reasoning, kept so the next request can send it back (Claude
   * requires its signed thinking alongside its tool calls). Shown as a collapsed thought row (design D16).
   */
  | { type: "reasoning"; text: string; providerMetadata?: Record<string, Record<string, unknown>> }
  | {
      type: "tool";
      id: string;
      name: string;
      input: unknown;
      state: ToolCallState;
      output?: ToolOutput;
      error?: string;
      /** While `awaiting-confirmation`: what the person should click. */
      prompt?: string;
      /**
       * While `awaiting-confirmation`: core's confirm gate is the one waiting (its `park` said `confirm: true`), so the
       * chat offers Confirm and Decline (`confirmProps` / `declineProps`). Absent for any other wait.
       */
      confirm?: true;
      /**
       * Done, and the tool is confirm-gated or destructive (an order placed, a flight booked): the person committed to
       * it, so the chat never restores to before it (`canRestoreTo`).
       */
      committed?: boolean;
      /** A sub-agent's run behind a `delegate_to_<id>` call: the agent's id and its own messages, rendered nested. */
      agent?: { id: string; messages: AgentMessage[] };
      /** Provider data that must travel with the call (Gemini thought signatures, OpenAI item ids), like reasoning's. */
      providerMetadata?: Record<string, Record<string, unknown>>;
      /**
       * Where the call ran: `"server"` for a server tool (and a skill load), which the server ran inside its own
       * response; absent for a page tool (or a call from a server that does not say, R-RUN-5).
       */
      runsOn?: "server";
      /**
       * A server tool's result, sealed by the server (`v1.…`): only the server can open it, so the browser keeps it and
       * sends it back with the conversation. What the person sees is the output's text (the server's `display`).
       */
      sealed?: string;
      /** A `confirm: true` server call's input, sealed by the server: the request that carries the Confirm runs it. */
      sealedInput?: string;
      /** A server call waiting for the person's Confirm in the chat (R-STOOL-6): no page control is involved. */
      serverConfirm?: true;
    };

/** One turn of the conversation. */
export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  parts: AgentPart[];
  /**
   * Where the page was (path, query and hash) when the person sent this message (user), or when the run that wrote it ended (assistant). The
   * session sets it; when the two differ across a turn, the person changed pages themself in between and the model is
   * told so (`withPageMoves`). Never sent to the server as is.
   */
  page?: string;
  /**
   * A reply the person cut short by talking over it in voice mode: they did not hear the rest. The chat marks it, and
   * the next request tells the model so. Set by the session; never sent to the server as is.
   */
  interrupted?: true;
}

/** What an adapter reports while it runs, in order. */
export type AgentStreamPart =
  | { type: "message-start"; messageId: string }
  | { type: "text-delta"; messageId: string; delta: string }
  /**
   * A thought, finished: its whole text and the provider's metadata (Claude's signature), kept and sent back on the
   * next request. `id`: set when the thought was streamed with `reasoning-start` / `reasoning-delta` under the same
   * id; the finished thought then replaces the part those built instead of adding one. Without it (an adapter that
   * only reports finished thoughts), the thought is added as a part of its own.
   */
  | { type: "reasoning"; messageId: string; text: string; providerMetadata?: Record<string, Record<string, unknown>>; id?: string }
  /**
   * Optional: a thought started streaming. The chat shows "Thinking" at once and times the thought from here to its
   * `reasoning` end ("Thought for 5 seconds"). An adapter that sends it sends the thought's deltas under the same
   * `id`, then the finished `reasoning` with that `id`.
   */
  | { type: "reasoning-start"; messageId: string; id: string }
  /** Optional: more of a streaming thought's text (see `reasoning-start`). */
  | { type: "reasoning-delta"; messageId: string; id: string; delta: string }
  | {
      type: "tool-call";
      messageId: string;
      id: string;
      name: string;
      input: unknown;
      providerMetadata?: Record<string, Record<string, unknown>>;
      /** The server runs it (a server tool or a skill load): it is never handed to the page. */
      runsOn?: "server";
      /** A `confirm: true` server call: the chat asks the person, and their Confirm goes with the next request. */
      serverConfirm?: true;
      /** That call's input, sealed by the server. */
      sealedInput?: string;
    }
  /** `sealed`: a server tool's result as the server sealed it (the output holds only its `display`). */
  | { type: "tool-result"; id: string; output: ToolOutput; sealed?: string }
  | { type: "tool-error"; id: string; error: string }
  /**
   * A model step is about to start (before its request goes out). Optional: an adapter that never sends it gets its
   * steps opened by the first part of each step, so its `step-start` events are a little late.
   */
  | { type: "step-start"; step: number }
  /**
   * A model step ended: its reply is complete, before any of its tool calls run. `usage` and `model`: what the server
   * reported for the step, when it did (run events carry them on `step-finish`). An adapter that sends it after the
   * tool calls still works: the step is closed when its first call starts, and the late part is ignored.
   */
  | { type: "step-finish"; step: number; usage?: StepUsage; model?: string }
  | { type: "finish"; reason: "stop" | "max-steps" | "aborted" }
  /**
   * A failure. `code` says which (the chat shows the catalog's text for it, `errors[code]`); `error` is the English
   * text for callers that are not the UI (`agent.invoke`, logs). No code reads as `unknown`. `detail`: the server's
   * explanation under that text (a model error's status and provider message, and a suggested model id), sent in
   * development only, so a misconfigured server says why in the page; shown as is, never translated.
   */
  | { type: "error"; error: string; code?: ChatErrorCode; detail?: string };

/** What an adapter gets for one run (one user message, possibly many model steps). */
export interface AgentRunRequest {
  /** The conversation so far, ending with the new user message. */
  messages: AgentMessage[];
  /**
   * The page's tools right now. A getter: tools change as the page changes (a
   * form hides itself, a route swaps), so read it fresh before every model call.
   */
  readonly tools: ToolDescriptor[];
  /** Aborts when the person presses Stop. */
  signal: AbortSignal;
  /**
   * Run a tool on the page (cursor and all). Never rejects: failures come back as `isError` results. A call the
   * server marked `serverConfirm` (a `confirm: true` server tool) is not run here: it waits for the person's Confirm
   * in the chat, and its result is their answer, which the next request carries to the server.
   */
  callTool(call: {
    id: string;
    name: string;
    input: unknown;
    runsOn?: "server";
    serverConfirm?: true;
    sealedInput?: string;
  }): Promise<ToolOutput>;
  /**
   * The agent running this turn (`defineWebAgent`), when the page set one. `tools` is already filtered through it.
   * Adapters that run in the browser read `instructions` and `maxSteps`; the cloud adapter sends only `id`.
   */
  agent?: WebAgent;
  /**
   * The run's ids (conversation, run, the delegate call of a sub-agent's run, the trace context). The cloud adapter
   * sends them with every step request (`trace` in the body, a `traceparent` header) so the server's telemetry joins
   * the browser's. Absent when the adapter is driven outside `runAgent`.
   *
   * @experimental
   */
  ref?: RunRef;
}

/** An agent the chat can talk to: the model ↔ tool loop behind a stream of parts. */
export interface AgentAdapter {
  readonly id: string;
  /** Shown in the adapter switcher, e.g. "Claude (cloud)". */
  readonly label: string;
  /**
   * What a built-in adapter is, so the chat can word its name in the page's language (`adapter.server`,
   * `adapter.serverNamed`, `adapter.onDevice`) instead of showing `label`. Absent: the chat shows `label` as is (an
   * adapter's explicit label always wins, so adapters given one leave this out).
   */
  readonly labelParts?: { kind: "server" | "on-device"; model?: string };
  /** Current availability. Absent means always ready. */
  status?(): AdapterStatus;
  /** Status changes (a download progressing, the cloud check finishing). */
  subscribe?(listener: () => void): () => void;
  /** Opt-in heavy setup, e.g. a model download, started by the person's click. Aborting `signal` cancels it. */
  prepare?(signal?: AbortSignal): Promise<void>;
  /** The models the person can pick from (the chat shows a picker when there is more than one). */
  models?(): readonly ModelChoice[];
  /** Switch to one of `models()`; the status then reports what the new model needs. Rejects while a run is in flight. */
  selectModel?(id: string): Promise<void>;
  run(req: AgentRunRequest): AsyncIterable<AgentStreamPart>;
  /**
   * The adapter talks to a server that runs server tools (the agent server's chat adapter does). Absent or false (an on-device
   * model): an agent's server tool ids are skipped, and the console says so once per agent (R-STOOL-7).
   */
  readonly serverTools?: boolean;
}

/**
 * The languages a transcriber, speaker or engine handles: BCP 47 primary subtags (`"en"`, `"ar"`, `"es"`), or `"any"`
 * when it takes whatever it is given. Matched on the primary subtag, so `"es"` covers `"es-ES"`.
 */
export type VoiceLanguages = readonly string[] | "any";
