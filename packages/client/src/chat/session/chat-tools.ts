/**
 * Tools the chat answers itself, not the page: a catalog component the person answers in the chat, and later others.
 * They are what `delegate_to_<id>` calls already are (session-executed), made open: a session holds one
 * `ChatToolRegistry`, `runAgent` offers its tools beside the page's and routes their calls here before any page
 * tool, and whatever shows the call (a component in the chat) answers it from outside with `registry.answer`.
 *
 *   const registry = createChatToolRegistry();
 *   registry.register({
 *     name: "pick_shipping", description: "…", inputSchema: { type: "object", properties: {…} },
 *     call: (call, ctx) => ctx.waitForAnswer({ cancelled: cancelOutcome }),   // shows `awaiting-answer`
 *   });
 *   registry.answer(callId, { content: [{ type: "text", text: "Express" }], structuredContent: { outcome: "accept", value: "express" } });
 *
 * Pure (no DOM, no React): `runAgent` uses it, and tests drive it directly.
 */
import { CANCELLED, SERVER_TOOL_NAMES } from "@webmcp-agents/core/internal";
import type { ToolDescriptor, ToolOutput } from "@webmcp-agents/core/internal";

/** One call of a chat-answered tool, as the model made it. */
export interface ChatToolCall {
  id: string;
  name: string;
  input: unknown;
}

/** What a chat-answered tool gets with each call. */
export interface ChatToolContext {
  /** The run's signal: aborts on Stop, on a newer run, and when the session goes away. */
  signal: AbortSignal;
  /**
   * Wait for the call's answer from outside (`registry.answer(call.id, output)`). While it waits the call's state is
   * `awaiting-answer`, so the chat shows it as waiting for the person (never as a page confirmation). There is no
   * timeout: it resolves with `cancelled` when `registry.cancel` names the call or the run's signal aborts.
   */
  waitForAnswer(options?: WaitForAnswerOptions): Promise<ToolOutput>;
}

/** Options for `ChatToolContext.waitForAnswer`. */
export interface WaitForAnswerOptions {
  /**
   * What the call answers when it is cancelled (Stop, a new message, `registry.cancel`). Default: the cancellation
   * error (`CANCELLED`, shown as cancelled). A catalog component passes its `{ outcome: "cancel" }` result instead.
   */
  cancelled?: ToolOutput;
}

/** A tool the chat answers itself. Its descriptor fields are what the model is offered. */
export interface ChatTool extends ToolDescriptor {
  /**
   * Who owns the name when a page tool has it too. `false` (default): the page's tool is the app's own and wins; this
   * one is then neither offered nor called (a catalog component, R-UI-7), and development logs the clash once.
   * `true`: the name belongs to the chat; a page tool of that name is never offered nor called.
   */
  reserved?: boolean;
  /**
   * Answer one call. Resolve with the result the model reads; a throw answers `Error [failed]: …`. Runs in the
   * browser, outside core: no cursor and no page-tool timeout.
   */
  call(call: ChatToolCall, ctx: ChatToolContext): Promise<ToolOutput>;
}

/** The chat-answered tools of one session, and the calls of theirs waiting for an answer. */
export interface ChatToolRegistry {
  /** Add a tool; returns its removal. Throws when the name is taken here, is not a valid tool name, or is a server tool's. */
  register(tool: ChatTool): () => void;
  /** The tool registered under `name`. */
  get(name: string): ChatTool | undefined;
  /** Every registered tool, in registration order. */
  list(): readonly ChatTool[];
  /**
   * Answer the waiting call `callId` with `output` (what a component does when the person answers). False when no
   * call by that id is waiting (already answered, cancelled, or never asked): an answer counts once.
   */
  answer(callId: string, output: ToolOutput): boolean;
  /**
   * Cancel the waiting call `callId`, or every waiting call: each resolves with its `cancelled` output. Returns the
   * ids cancelled. The session calls it on Stop; a send while a question waits does it before the new run (D13).
   */
  cancel(callId?: string): string[];
  /** The ids of the calls waiting for an answer, oldest first. */
  waiting(): readonly string[];
  /** Called whenever a tool is added or removed, or a call starts or stops waiting. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** The tool-name rule of the chat server's request schema. */
const TOOL_NAME = /^[a-zA-Z0-9_.-]{1,128}$/;

const cancelledOutput: ToolOutput = { content: [{ type: "text", text: CANCELLED }], isError: true };

type Wait = (id: string, signal: AbortSignal, options?: WaitForAnswerOptions) => Promise<ToolOutput>;

/** Each registry's wait function: internal to the session (a component answers a call, it never waits on one). */
const waits = new WeakMap<ChatToolRegistry, Wait>();

/** A new, empty registry: one per session (`runAgent({ chatTools })`). */
export function createChatToolRegistry(): ChatToolRegistry {
  const tools = new Map<string, ChatTool>();
  const pending = new Map<string, { promise: Promise<ToolOutput>; resolve(output: ToolOutput): void; cancelled: ToolOutput }>();
  const listeners = new Set<() => void>();
  const changed = (): void => {
    for (const l of [...listeners]) {
      try {
        l();
      } catch (err) {
        console.error("[web-agents/chat] a chat tool listener threw:", err);
      }
    }
  };
  const settle = (id: string, output: ToolOutput): boolean => {
    const waiting = pending.get(id);
    if (!waiting) return false;
    pending.delete(id);
    waiting.resolve(output);
    changed();
    return true;
  };

  const registry: ChatToolRegistry = {
    register(tool) {
      if (!TOOL_NAME.test(tool.name)) throw new TypeError(`"${tool.name}" is not a valid tool name: 1-128 letters, digits, _ . or -.`);
      if (SERVER_TOOL_NAMES.includes(tool.name)) throw new TypeError(`"${tool.name}" is a name the chat server answers itself.`);
      if (tools.has(tool.name)) throw new TypeError(`A chat tool named "${tool.name}" is already registered.`);
      tools.set(tool.name, tool);
      changed();
      return () => {
        if (tools.get(tool.name) !== tool) return;
        tools.delete(tool.name);
        changed();
      };
    },
    get: (name) => tools.get(name),
    list: () => [...tools.values()],
    answer: (callId, output) => settle(callId, output),
    cancel(callId) {
      const ids = callId === undefined ? [...pending.keys()] : pending.has(callId) ? [callId] : [];
      for (const id of ids) settle(id, pending.get(id)!.cancelled);
      return ids;
    },
    waiting: () => [...pending.keys()],
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  waits.set(registry, (id, signal, options = {}) => {
    const cancelled = options.cancelled ?? cancelledOutput;
    // one wait per call: asking again gets the same answer
    const existing = pending.get(id);
    if (existing) return existing.promise;
    if (signal.aborted) return Promise.resolve(cancelled);
    let resolve!: (output: ToolOutput) => void;
    const promise = new Promise<ToolOutput>((r) => {
      resolve = r;
    });
    const onAbort = (): void => void settle(id, cancelled);
    pending.set(id, {
      promise,
      resolve: (output) => {
        signal.removeEventListener("abort", onAbort);
        resolve(output);
      },
      cancelled,
    });
    signal.addEventListener("abort", onAbort, { once: true });
    changed();
    return promise;
  });
  return registry;
}

/** Wait for the answer of call `id` in `registry` (what `ChatToolContext.waitForAnswer` does). */
export function waitForAnswer(
  registry: ChatToolRegistry,
  id: string,
  signal: AbortSignal,
  options?: WaitForAnswerOptions,
): Promise<ToolOutput> {
  const wait = waits.get(registry);
  if (!wait) throw new TypeError("This registry was not made by createChatToolRegistry().");
  return wait(id, signal, options);
}

/** Bundlers replace `process.env.NODE_ENV` with a string; there is no `process` in a browser otherwise. */
declare const process: { env: { NODE_ENV?: string } };

/** True in development builds (a bundler replaces the expression; no `process` reads as production). */
function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

const loggedClashes = new Set<string>();
const loggedDropped = new Set<string>();

/**
 * Development only, once per agent: the app passed chat tools (`ui`, `chatTools`) but the agent's `tools` list lets
 * none of them through (R-UI-8: they follow the agent's selection like page tools), so the model is never offered one.
 * Silent otherwise: an agent that keeps some of them chose which.
 */
export function warnDroppedChatTools(
  agentId: string | undefined,
  selected: readonly ToolDescriptor[],
  registry: ChatToolRegistry | undefined,
): void {
  if (!agentId || loggedDropped.has(agentId) || !isDevelopment()) return;
  const chat = registry?.list() ?? [];
  if (!chat.length) return;
  const kept = new Set(selected.map((t) => t.name));
  if (chat.some((t) => kept.has(t.name))) return;
  loggedDropped.add(agentId);
  const names = chat.slice(0, 3).map((t) => `"${t.name}"`);
  console.warn(
    `[web-agents/chat] The chat has ${chat.length} chat tool(s) (${names.join(", ")}${chat.length > 3 ? ", …" : ""}), but agent "${agentId}" lists none of them in its tools, so the model is offered none. Add the ones it may use to its tools (e.g. tools: [..., ${names[0]}]).`,
  );
}

/**
 * What the model is offered from the page's tools and the chat's (before an agent's `tools` filter): the page's
 * tools without server-reserved names and without names a reserved chat tool owns, then each chat tool whose name
 * no page tool has (a reserved one always). A non-reserved chat tool that a page tool shadows is logged once in
 * development.
 */
export function offeredTools(page: readonly ToolDescriptor[], registry: ChatToolRegistry | undefined): ToolDescriptor[] {
  const chat = registry?.list() ?? [];
  const reserved = new Set(chat.filter((t) => t.reserved).map((t) => t.name));
  const own = page.filter((t) => !SERVER_TOOL_NAMES.includes(t.name) && !reserved.has(t.name));
  const pageNames = new Set(own.map((t) => t.name));
  const offered = chat.filter((t) => {
    if (t.reserved || !pageNames.has(t.name)) return true;
    if (!loggedClashes.has(t.name) && isDevelopment()) {
      loggedClashes.add(t.name);
      console.warn(`[web-agents/chat] the page has a tool named "${t.name}", like a chat tool: the page's tool is offered.`);
    }
    return false;
  });
  return [...own, ...offered.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))];
}

/**
 * The chat tool that answers a call to `name`, given the page's tools now: a reserved one always, another only while
 * no page tool has its name (`offeredTools`' rule, so a call goes where the offer pointed).
 */
export function resolveChatTool(
  name: string,
  page: readonly ToolDescriptor[],
  registry: ChatToolRegistry | undefined,
): ChatTool | undefined {
  const tool = registry?.get(name);
  if (!tool) return undefined;
  return tool.reserved || !page.some((t) => t.name === name) ? tool : undefined;
}
