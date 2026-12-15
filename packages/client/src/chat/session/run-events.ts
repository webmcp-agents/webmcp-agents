/**
 * Run events: what happened in one agent run (a chat turn, a `useWebAgent` / `agent.invoke` call, a sub-agent's run),
 * as plain events any code on the page can subscribe to with `onAgentRun`. `@webmcp-agents/client/telemetry` builds its
 * browser spans from them; an app can send them to its own analytics with no telemetry package at all.
 *
 * Pure and React-free: `runAgent` emits, listeners subscribe. Every event carries the run's {@link RunRef}, the ids the
 * cloud adapter also sends with each step request (`trace` in the body, a `traceparent` header), so browser events and
 * server spans of one run join up.
 */
import { getRegisteredWebTool } from "@webmcp-agents/core";
import { getRedactor, toolSensitivity } from "@webmcp-agents/core/redact";
import type { AgentRunEvent, RunRef } from "@webmcp-agents/core/internal";

export type { AgentRunEvent, RunRef, StepUsage, ToolRunsOn } from "@webmcp-agents/core/internal";

/**
 * Options for {@link onAgentRun}.
 *
 * @experimental
 */
export interface OnAgentRunOptions {
  /**
   * Receive tool inputs and outputs (and a parked call's prompt) as they are, without the page's redaction. For the
   * app's own trusted code only: anything that sends events off the page should keep the default. Default false.
   */
  raw?: boolean;
}

/** A run listener. */
export type AgentRunListener = (event: AgentRunEvent) => void;

interface Subscription {
  listener: AgentRunListener;
  raw: boolean;
  /** Logged its first throw already: a listener that throws on every event logs once. */
  warned: boolean;
}

/**
 * Where the listeners live: a `globalThis` slot (`Symbol.for`), so every copy of this package on the page (source and
 * dist, two bundles) emits to the same listeners.
 */
const LISTENERS = Symbol.for("web-agents.run-listeners");

const subscriptions = (): Set<Subscription> => {
  const slot = globalThis as { [LISTENERS]?: Set<Subscription> };
  slot[LISTENERS] ??= new Set();
  return slot[LISTENERS];
};

/**
 * Subscribe to every agent run on the page: the chat's, `useWebAgent`'s, `agent.invoke`'s and their sub-agents', with
 * cloud and on-device adapters. Returns the function that unsubscribes. A listener that throws never breaks a run (the
 * error is logged once); tool inputs and outputs arrive redacted unless `{ raw: true }`.
 *
 * @experimental Run telemetry is new in 0.5.0: event fields may still change in a minor release.
 *
 * @example
 * import { onAgentRun } from "@webmcp-agents/client/chat";
 *
 * const stop = onAgentRun((e) => {
 *   if (e.type === "tool-finish" && e.state === "error") analytics.track("agent_tool_failed", { tool: e.tool, code: e.code });
 *   if (e.type === "run-finish") analytics.track("agent_run", { reason: e.reason, steps: e.steps, ms: Math.round(e.ms) });
 * });
 */
export function onAgentRun(listener: AgentRunListener, options: OnAgentRunOptions = {}): () => void {
  if (typeof listener !== "function")
    throw new TypeError("onAgentRun(listener) needs a function, e.g. onAgentRun((e) => console.log(e.type)).");
  const sub: Subscription = { listener, raw: options.raw === true, warned: false };
  subscriptions().add(sub);
  return () => {
    subscriptions().delete(sub);
  };
}

/** What a value that cannot be redacted reads as: failing never shows it. */
const HIDDEN = "[REDACTED]";

/** The event as a listener without `raw` gets it: input, output and prompt through the page's redactor. */
function redacted(e: AgentRunEvent): AgentRunEvent {
  try {
    if (e.type === "tool-start" && e.input !== undefined) {
      const marked = toolSensitivity(getRegisteredWebTool(e.tool));
      return { ...e, input: getRedactor()(e.input, { kind: "tool-input", tool: e.tool, sensitive: marked.input }) };
    }
    if (e.type === "tool-finish" && e.output !== undefined) {
      const marked = toolSensitivity(getRegisteredWebTool(e.tool));
      return { ...e, output: getRedactor()(e.output, { kind: "tool-output", tool: e.tool, sensitive: marked.output }) };
    }
    if (e.type === "tool-park") return { ...e, prompt: getRedactor().text(e.prompt) };
  } catch {
    // the redactor never throws by contract; a custom one might: hide the value rather than show it
    if (e.type === "tool-start") return { ...e, input: HIDDEN };
    if (e.type === "tool-finish")
      return { ...e, output: { content: [{ type: "text", text: HIDDEN }], ...(e.output?.isError && { isError: true }) } };
    if (e.type === "tool-park") return { ...e, prompt: HIDDEN };
  }
  return e;
}

/**
 * @internal Deliver `e` to every listener, in the order they subscribed: raw listeners get it as is, the others the
 * redacted copy (made once). A listener that throws is logged once and never stops the run or the other listeners.
 */
export function emitRun(e: AgentRunEvent): void {
  const subs = subscriptions();
  if (subs.size === 0) return;
  const raw = Object.freeze(e);
  let safe: AgentRunEvent | undefined;
  for (const sub of [...subs]) {
    try {
      if (!sub.raw && !safe) safe = Object.freeze(redacted(e));
      sub.listener(sub.raw ? raw : (safe as AgentRunEvent));
    } catch (err) {
      if (sub.warned) continue;
      sub.warned = true;
      console.error("[web-agents/chat] an onAgentRun listener threw (logged once per listener):", getRedactor().error(err));
    }
  }
}

// ---------- ids ----------

/** The kit's deterministic id source (`@webmcp-agents/core/testing/setup`), the same slot `newId` reads. */
const ID_SLOT = Symbol.for("web-agents.ids");
const idSource = (): ((prefix: string) => string) | undefined => (globalThis as { [ID_SLOT]?: (prefix: string) => string })[ID_SLOT];

/** Random bytes as lowercase hex; `getRandomValues` exists in every browser and in Node 19+, secure context or not. */
function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") crypto.getRandomValues(buf);
  else for (let i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A version-4 UUID from random bytes: `crypto.randomUUID` needs a secure context, plain http on a LAN IP has none. */
function uuidFallback(): string {
  const h = randomHex(16).split("");
  h[12] = "4";
  h[16] = ((Number.parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/**
 * @internal A run or conversation id: `crypto.randomUUID()` (unique across pages and tabs), or the test kit's
 * deterministic id for `prefix` (`run-1`, `conversation-1`) when it installed one.
 */
export function runId(prefix: "run" | "conversation"): string {
  const fromKit = idSource()?.(prefix);
  if (fromKit) return fromKit;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {
      // not a secure context
    }
  }
  return uuidFallback();
}

/** `bytes` of hex for a W3C id: random, or derived from the kit's id for `prefix` (so tests see the same header). */
function traceHex(prefix: "trace" | "span", bytes: number): string {
  const fromKit = idSource()?.(prefix);
  if (!fromKit) {
    const hex = randomHex(bytes);
    return /^0+$/.test(hex) ? `${hex.slice(0, -1)}1` : hex; // an all-zero id is invalid
  }
  // FNV-1a over the kit's id, stretched to the length: stable per id, never all zero
  let out = "";
  for (let round = 0; out.length < bytes * 2; round++) {
    let h = 0x811c9dc5 ^ round;
    for (const ch of `${fromKit}#${round}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    out += (h || 1).toString(16).padStart(8, "0");
  }
  return out.slice(0, bytes * 2);
}

/**
 * @internal The ids of a new run. A root run starts a new trace; a sub-agent's run (`parent`: the delegate call and
 * the delegating run's ref) shares its parent's conversation and trace id, with a span id of its own.
 */
export function newRunRef(conversation: string, parent?: { call: string; of: RunRef }): RunRef {
  const traceId = parent?.of.traceparent?.split("-")[1] ?? traceHex("trace", 16);
  const spanId = traceHex("span", 8);
  return {
    conversation,
    run: runId("run"),
    ...(parent && { parent: parent.call }),
    sampled: parent?.of.sampled === true,
    // read on every request: a run-start listener that records the run flips the flag before the first one
    get traceparent(): string {
      return `00-${traceId}-${spanId}-${this.sampled ? "01" : "00"}`;
    },
  };
}
