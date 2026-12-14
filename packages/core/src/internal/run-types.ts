/**
 * The shapes of a run's events and ids: read by the chat that emits them, the server whose spans join them, and the
 * testing kit that records them. Types only.
 */
import type { ToolOutput } from "./types";

/**
 * Which run an event belongs to. The same ids travel with every step request of the run (`trace` in the body), so the
 * server's spans carry them too.
 *
 * @experimental Part of the run telemetry introduced in 0.5.0; field names may still change in a minor release.
 */
export interface RunRef {
  /** The conversation: the same for every turn of one chat (kept across a reload and a restore; a new chat gets a new one). */
  conversation: string;
  /** This run: one user turn, one `agent.invoke`, or one sub-agent run. */
  run: string;
  /** For a sub-agent's run: the id of the `delegate_to_<id>` call that started it. */
  parent?: string;
  /**
   * The run's W3C trace context (`00-<trace id>-<span id>-<flags>`): sent as the `traceparent` header of every step
   * request, so the server's step spans sit under this run. A sub-agent's run shares its parent's trace id. The flags
   * are `01` (sampled) only while {@link RunRef.sampled} is true, else `00`; it is read when each request is sent.
   */
  traceparent?: string;
  /**
   * Whether something on the page records this run's span, so the server may hang its step spans under it (the
   * `traceparent`'s sampled flag). Default false: the server then keeps its own root span, rather than pointing at a
   * parent no backend will ever receive. A listener that records the run sets it to true when it gets `run-start`,
   * which is delivered before the run's first step request is built (`@webmcp-agents/client/telemetry`'s `observeAgents` does,
   * once consent and its sampling keep the run). A sub-agent's run starts with its parent's value.
   */
  sampled?: boolean;
}

/**
 * Token usage of one model step, as the server reports it (`createWebMCPAgentServer({ telemetry: { usageToClient } })`).
 * Every field is optional: a provider reports what it knows.
 *
 * @experimental
 */
export interface StepUsage {
  /** Prompt tokens, cached ones included. */
  inputTokens?: number;
  /** Generated tokens, reasoning included. */
  outputTokens?: number;
  /** Of `outputTokens`, the ones spent reasoning. */
  reasoningTokens?: number;
  /** Of `inputTokens`, the ones read from the provider's prompt cache. */
  cachedInputTokens?: number;
  /** All tokens of the step. */
  totalTokens?: number;
}

/**
 * One thing that happened in a run, in order: `run-start`, then per model step `step-start` … `step-finish`, then per
 * tool call `tool-start` (`tool-park`, `tool-yield` while it runs) … `tool-finish`, and last `run-finish`. A sub-agent's
 * events sit between its delegate call's `tool-start` and `tool-finish`, with `ref.parent` set to that call. Times
 * (`at`) are `performance.now()`; durations are milliseconds.
 *
 * `input` and `output` are redacted with the page's redactor (`configureRedaction`, and the tool's own `sensitive`
 * fields) unless the listener subscribed with `{ raw: true }`.
 *
 * @experimental
 */
export type AgentRunEvent =
  /** A run began. `adapter`: the adapter's id ("cloud", "local"…); `agent`: the agent's id, when one runs. */
  | { type: "run-start"; ref: RunRef; agent?: string; adapter: string; at: number }
  /** A model step began. `step` counts from 1 within the run; `tools`: how many tools the model was offered. */
  | { type: "step-start"; ref: RunRef; step: number; tools: number; at: number }
  /**
   * A model step ended. `ms`: from `step-start`; `firstTokenMs`: until the first text, reasoning or tool call arrived;
   * `usage` and `model`: what the server reported (absent from an on-device run, or with `usageToClient: false`);
   * `toolCalls`: how many tools the step called.
   */
  | {
      type: "step-finish";
      ref: RunRef;
      step: number;
      ms: number;
      firstTokenMs?: number;
      model?: string;
      usage?: StepUsage;
      toolCalls: number;
    }
  /**
   * A tool call began: on the page (or, for `delegate_to_<id>`, a sub-agent's run in the browser), or on the server
   * (`runsOn: "server"`: a server tool or a skill load, which the server ran inside its response). `input`: what the
   * model sent (a server call's comes redacted by the server). `runsOn` is always set by
   * the chat; absent (an event built elsewhere) reads as `"page"`.
   */
  | { type: "tool-start"; ref: RunRef; step: number; call: string; tool: string; at: number; input?: unknown; runsOn?: ToolRunsOn }
  /** The call is waiting for the person (a confirm-gated submit). `prompt`: what they are asked to do. */
  | { type: "tool-park"; ref: RunRef; call: string; tool: string; prompt: string; at: number }
  /** The person interacted with the page while the call ran, and the cursor got out of the way. */
  | { type: "tool-yield"; ref: RunRef; call: string; reason: string; at: number }
  /**
   * The call ended. `ms`: from `tool-start`; `waitedMs`: of that, the time spent parked for the person; `state`: how it
   * ended (`cancelled` when the run was stopped or the person cancelled); `code`: the error code of a failed call.
   */
  | {
      type: "tool-finish";
      ref: RunRef;
      call: string;
      tool: string;
      ms: number;
      waitedMs: number;
      state: "done" | "error" | "cancelled";
      code?: string;
      output?: ToolOutput;
      /** Where the call ran (a server call's `output` holds only its `display`, never its result). Absent reads as `"page"`. */
      runsOn?: ToolRunsOn;
    }
  /**
   * The run ended. `steps`: model steps taken; `error` and `code` for `reason: "error"` (`error` is the catalog's
   * English text for the code, never the conversation). Nothing of this run is emitted after it.
   */
  | {
      type: "run-finish";
      ref: RunRef;
      reason: "stop" | "max-steps" | "aborted" | "error";
      ms: number;
      steps: number;
      error?: string;
      code?: string;
    };

/**
 * Where a tool call ran: `"page"` (the page's tools, the chat's own, sub-agents) or `"server"` (a server tool or a
 * skill load). A chat talking to an older server reads every call as `"page"` (R-RUN-5).
 *
 * @experimental
 */
export type ToolRunsOn = "page" | "server";
