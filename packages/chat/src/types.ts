/**
 * The contract between the chat widget and whatever agent drives it. An
 * adapter owns the model ↔ tool loop and reports what happens as a stream of
 * parts; the widget only renders them. The cloud adapter (this package) and
 * the in-browser adapter (@webmcp-agents/local-agent) both implement it.
 */
import type { JSONSchema, ModelContextToolResult } from "@webmcp-agents/core";
import type { WebAgent } from "./agent";
import type { ChatErrorCode } from "./customize/types";
import type { RunRef, StepUsage } from "./session/run-events";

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

/** Where a tool call is: running, parked on a confirmation the person must click, or finished. */
export type ToolCallState = "running" | "awaiting-confirmation" | "done" | "error" | "cancelled";

/** One piece of a message. */
export type AgentPart =
  | { type: "text"; text: string }
  /**
   * The model's reasoning, kept so the next request can send it back (Claude
   * requires its signed thinking alongside its tool calls). Not rendered.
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
      /** While awaiting confirmation: what the person should click. */
      prompt?: string;
      /**
       * Done, and the tool is confirm-gated or destructive (an order placed, a flight booked): the person committed to
       * it, so the chat never restores to before it (`canRestoreTo`).
       */
      committed?: boolean;
      /** A sub-agent's run behind a `delegate_to_<id>` call: the agent's id and its own messages, rendered nested. */
      agent?: { id: string; messages: AgentMessage[] };
      /** Provider data that must travel with the call (Gemini thought signatures, OpenAI item ids), like reasoning's. */
      providerMetadata?: Record<string, Record<string, unknown>>;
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
}

/** What an adapter reports while it runs, in order. */
export type AgentStreamPart =
  | { type: "message-start"; messageId: string }
  | { type: "text-delta"; messageId: string; delta: string }
  | { type: "reasoning"; messageId: string; text: string; providerMetadata?: Record<string, Record<string, unknown>> }
  | {
      type: "tool-call";
      messageId: string;
      id: string;
      name: string;
      input: unknown;
      providerMetadata?: Record<string, Record<string, unknown>>;
    }
  | { type: "tool-result"; id: string; output: ToolOutput }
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
  /** Run a tool on the page (cursor and all). Never rejects: failures come back as `isError` results. */
  callTool(call: { id: string; name: string; input: unknown }): Promise<ToolOutput>;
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
   * What a built-in adapter is, so the chat can word its name in the page's language (`adapter.cloud`,
   * `adapter.cloudNamed`, `adapter.onDevice`) instead of showing `label`. Absent: the chat shows `label` as is (an
   * adapter's explicit label always wins, so adapters given one leave this out).
   */
  readonly labelParts?: { kind: "cloud" | "on-device"; model?: string };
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
}
