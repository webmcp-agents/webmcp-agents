/**
 * Server tools (D9 to D12, R-STOOL-1 to R-STOOL-9): work that belongs on the server (a stock count, a refund through a
 * private API), defined with `defineServerTool`, registered with `createWebMCPAgentServer({ tools })`, and named by id
 * in an agent's `tools`. They run beside the skill tools: inside the request, the step going on while every call is
 * the server's, each call counting against `maxSteps`.
 *
 * What reaches the browser, and how it comes back:
 *
 *   - the call, with its input redacted and `providerExecuted: true` (the chat places it on the server, R-ORIGIN-1);
 *   - its result as `{ sealed, display }` (`sealed.ts`): the output encrypted to the session and the call, and the
 *     redacted `display` line. The next request opens it, so the model reads the original output; an edited copy is
 *     400, one from another session or secret reads "no longer available";
 *   - a `confirm: true` call stops the step unrun, its input sealed in the call's provider metadata; the chat asks the
 *     person, and the request that carries their Confirm runs it once with the sealed input (D12).
 *
 * Code in `execute` never reaches the browser: this module is only imported by `/server`.
 */
import type { Redactor } from "@webmcp-agents/core/redact";
import { jsonSchema, type ToolSet, type UIMessage, type UIMessageChunk } from "ai";
import { z } from "zod";
import type { AgentMessage, AgentPart } from "@webmcp-agents/core/internal";
import type { WebAgent } from "@webmcp-agents/core/agent";
import { LIMITS, SERVER_TOOL_NAMES } from "@webmcp-agents/core/internal";
import type { OpenFailure, SealBinding, Sealer } from "./sealed";
import { cleanText, sanitizeSchema } from "./validate";

const TOOL_ID = /^[a-zA-Z0-9_.-]{1,128}$/;

/** What `execute` gets besides its input. */
export interface ServerToolContext {
  /** The incoming request, the visitor's cookies included: authorize as the visitor from it, never as the server. */
  request: Request;
  /** The visitor's session, with sessions on (the default). */
  session?: { id: string };
}

/** What `defineServerTool` takes. */
export interface ServerToolConfig<I, O> {
  /** The tool's name for the model and in an agent's `tools`: 1 to 128 letters, digits, `_`, `.` or `-`. */
  id: string;
  /** How the chat names it ("Check stock"). Default: the id read as words. */
  title?: string;
  /** What it does and answers, when to use it, what it needs first and what comes next (the model reads it). */
  description: string;
  /** A zod schema for the input. The model is offered its JSON Schema; a call is checked against it before `execute`. */
  inputSchema: z.ZodType<I>;
  /**
   * Runs on the server, as the visitor (`request` carries their cookies). Return what the model should read: a string,
   * or any JSON value. A throw answers the model `Error [<code>]: <message>` (a `code` property on the error picks the
   * code, default `failed`), logged redacted.
   */
  execute(input: I, context: ServerToolContext): O | Promise<O>;
  /**
   * The line the chat shows for a finished call, e.g. `(out) => \`${out.inStock} in stock\``: the only part of the
   * output the browser can read (it passes the redactor first). Default: none, and the chat shows "✓ done".
   */
  display?(output: O): string;
  /**
   * Ask the person first (R-STOOL-6): the call stops unrun, the chat shows its title and input with Confirm and
   * Decline, and only the person's own click runs it, on the next request, with the input the model gave. Use it for
   * anything with an effect. Default false.
   */
  confirm?: boolean;
}

/** A server tool: what `defineServerTool` returns (frozen). */
// biome-ignore lint/suspicious/noExplicitAny: a list of tools holds any input and output types (execute is contravariant)
export interface ServerTool<I = any, O = any> extends Readonly<ServerToolConfig<I, O>> {
  readonly kind: "server-tool";
  /** The input schema as JSON Schema: what the model is offered. */
  readonly jsonSchema: Readonly<Record<string, unknown>>;
}

/**
 * Define a tool that runs on the server. Register it with `createWebMCPAgentServer({ tools })` and name its id in an
 * agent's `tools`. Throws for a bad id, a missing description, a schema that is not zod or an `execute` that is not a
 * function.
 *
 * @example
 * export const refundOrder = defineServerTool({
 *   id: "refund_order",
 *   description: "Refund one of the signed-in user's orders. Ask which order first. Answers the refund's id.",
 *   inputSchema: z.object({ orderId: z.string().describe('The order number the user gave, e.g. "1042".') }),
 *   confirm: true,
 *   execute: async ({ orderId }, { request }) => refunds.create(await requireUser(request), orderId),
 *   display: (refund) => `Refunded order ${refund.orderId}`,
 * });
 */
export function defineServerTool<I, O>(config: ServerToolConfig<I, O>): ServerTool<I, O> {
  const id = (config as { id?: unknown })?.id;
  if (typeof id !== "string" || !TOOL_ID.test(id))
    throw new TypeError(`defineServerTool: "${String(id)}" is not a valid id: 1-128 letters, digits, _ . or -.`);
  if (typeof config.description !== "string" || !config.description.trim())
    throw new TypeError(`defineServerTool("${id}") needs a description: what it does, when to use it, what comes next.`);
  if (!config.inputSchema || typeof (config.inputSchema as { safeParse?: unknown }).safeParse !== "function")
    throw new TypeError(`defineServerTool("${id}"): inputSchema must be a zod schema, e.g. z.object({ slug: z.string() }).`);
  if (typeof config.execute !== "function") throw new TypeError(`defineServerTool("${id}") needs execute(input, { request, session }).`);
  if (config.display !== undefined && typeof config.display !== "function")
    throw new TypeError(`defineServerTool("${id}"): display must be a function of the output.`);
  let schema: Record<string, unknown>;
  try {
    schema = z.toJSONSchema(config.inputSchema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  } catch (err) {
    throw new TypeError(
      `defineServerTool("${id}"): its inputSchema has no JSON Schema form (${err instanceof Error ? err.message : err}).`,
    );
  }
  return Object.freeze({ ...config, kind: "server-tool" as const, confirm: config.confirm === true, jsonSchema: Object.freeze(schema) });
}

/** True for a tool from `defineServerTool`. */
export const isServerTool = (value: unknown): value is ServerTool =>
  typeof value === "object" &&
  value !== null &&
  (value as ServerTool).kind === "server-tool" &&
  typeof (value as ServerTool).id === "string";

/**
 * The server's tools by id, checked at start-up (R-STOOL-1): every entry is a server tool, and no id is taken twice
 * or by a tool the server already answers (`load_skill`, `read_skill_file`). Throws naming the id.
 */
export function checkServerTools(tools: readonly ServerTool[] | undefined): ReadonlyMap<string, ServerTool> {
  const byId = new Map<string, ServerTool>();
  for (const tool of tools ?? []) {
    if (!isServerTool(tool)) throw new TypeError("[webmcp-agents] every entry of `tools` must come from defineServerTool().");
    if (SERVER_TOOL_NAMES.includes(tool.id))
      throw new TypeError(`[webmcp-agents] the server tool id "${tool.id}" is taken by the skill tools: pick another.`);
    if (byId.has(tool.id)) throw new TypeError(`[webmcp-agents] two server tools share the id "${tool.id}": ids must be unique.`);
    byId.set(tool.id, tool);
  }
  return byId;
}

/**
 * The server tools an agent may call: the ones its `tools` list names by id. An agent without a list (or with a
 * filter function), and a request that names no agent, get every server tool.
 */
export function serverToolsFor(agent: WebAgent | undefined, tools: ReadonlyMap<string, ServerTool>): ServerTool[] {
  if (!tools.size) return [];
  if (!agent || !Array.isArray(agent.tools)) return [...tools.values()];
  return agent.tools.map((id) => tools.get(id)).filter((t): t is ServerTool => !!t);
}

// ---------- one request ----------

/** What one request's server tools need: the request, its session, the sealer and the server's redactor. */
export interface ServerToolRequest {
  tools: ReadonlyMap<string, ServerTool>;
  sealer: Sealer;
  request: Request;
  /** The session id, `undefined` with sessions off. */
  session: string | undefined;
  /** The server's redactor: inputs and `display` pass through it before the browser, a log or a span sees them. */
  redactor: () => Redactor;
  /** A redacted log line (a thrown `execute`). */
  log(line: string): void;
}

/** What a finished server call shows the browser (`tool-output-available`'s output). */
export interface SealedOutput {
  sealed: string;
  display?: string;
}

/** The per-request state the tool set, the stream and the history share, by call id. */
export interface ServerToolState {
  /** Each finished call's browser output. */
  outputs: Map<string, SealedOutput>;
  /** Each call's text as the model reads it (this step's, and earlier ones opened from the history). */
  texts: Map<string, string>;
  /** Earlier calls opened from the history, rewritten for the model (`rehydrateServerCalls`). */
  opened: Map<string, OpenedCall>;
  /** Confirmed calls run at the start of this request: their outputs go to the browser first. */
  ran: { id: string; output?: SealedOutput; error?: string }[];
  /**
   * What telemetry may record of each server call (R-RED-10): its redacted input and its display line ("✓ done"
   * without one), in place of the input and result the model reads. Set before a call runs (input) and once it has
   * answered (text).
   */
  recorded: Map<string, { input?: unknown; text?: string }>;
}

/** An earlier call as the model reads it again. */
export type OpenedCall = { ok: true; input: unknown; text: string } | { ok: false; input?: unknown; error: string };

export const newServerToolState = (): ServerToolState => ({
  outputs: new Map(),
  texts: new Map(),
  opened: new Map(),
  ran: [],
  recorded: new Map(),
});

/** A recorded server call's result: its display line, or "✓ done" (the chat's words for a call without one). */
const recordedText = (output: SealedOutput | undefined): string => output?.display ?? "✓ done";

/** A server call that failed: its message is the model's `Error [<code>]: …` text, passed to the stream as is. */
export class ServerToolError extends Error {
  override name = "ServerToolError";
}

/** A sealed value that opens under this session and secret but was changed: the request is refused (400). */
export class SealedTamperedError extends Error {
  override name = "SealedTamperedError";
}

/** What the model reads for a result sealed for another session or an older secret (R-STOOL-9). */
export const NO_LONGER_AVAILABLE =
  "Error [unavailable]: The result of this earlier call is no longer available (the session it belonged to ended). Call the tool again if you still need it.";
/** What the model reads for a confirmed call whose sealed input belongs to another session. */
const CONFIRMATION_EXPIRED =
  "Error [unavailable]: This call's confirmation is no longer valid (the session it belonged to ended). Call the tool again to ask the user again.";

const encoder = new TextEncoder();
const bytes = (s: string): number => encoder.encode(s).length;

/** The longest sealed plaintext, in UTF-8 bytes: a server result is as large as a page tool's structured content. */
export const MAX_SEALED_BYTES = LIMITS.structuredContentBytes;

/** `text` cut to `max` UTF-8 bytes, with a marker when cut. */
function fit(text: string, max: number): string {
  if (bytes(text) <= max) return text;
  const marker = "…(truncated)";
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (bytes(text.slice(0, mid)) + bytes(marker) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}${marker}`;
}

/** An output as the model reads it: a string as is, anything else as JSON. */
const asText = (output: unknown): string => (typeof output === "string" ? output : (JSON.stringify(output) ?? ""));

/** The code of a thrown error: its `code` when that is a tool error code's shape, else `failed`. */
const codeOf = (err: unknown): string => {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[a-z_]{1,32}$/.test(code) ? code : "failed";
};

const binding = (req: ServerToolRequest, call: string, tool: string, purpose: SealBinding["purpose"]): SealBinding => ({
  session: req.session ?? "-",
  call,
  tool,
  purpose,
});

/** A tool's input checked against its schema: the parsed value, or the model's `Error [invalid_input]` text. */
function checkInput(tool: ServerTool, input: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  const parsed = tool.inputSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, error: `Error [invalid_input]: Invalid input for "${tool.id}": ${z.prettifyError(parsed.error).slice(0, 1000)}` };
}

/**
 * Run one call: input checked, `execute` as the visitor, the output sealed with the input (so the next request gives
 * the model both as they were), `display` redacted. A failure is the model's `Error [<code>]: …` text.
 */
export async function runServerTool(
  tool: ServerTool,
  input: unknown,
  callId: string,
  req: ServerToolRequest,
): Promise<{ ok: true; text: string; output: SealedOutput } | { ok: false; error: string }> {
  const checked = checkInput(tool, input);
  if (!checked.ok) return checked;
  let output: unknown;
  try {
    output = await tool.execute(checked.value, { request: req.request, ...(req.session && { session: { id: req.session } }) });
  } catch (err) {
    const message = req.redactor().error(err);
    req.log(`the server tool "${tool.id}" failed: ${message}`);
    return { ok: false, error: `Error [${codeOf(err)}]: ${message.slice(0, 1000)}` };
  }
  // the input goes with the result when it fits, so the model reads its own call again (the browser holds it redacted)
  const inputJson = JSON.stringify(input) ?? "null";
  const keepInput = bytes(inputJson) <= MAX_SEALED_BYTES / 2;
  const envelope = (text: string) => JSON.stringify(keepInput ? { input, text } : { text });
  const room = MAX_SEALED_BYTES - bytes(envelope(""));
  const text = fit(asText(output), Math.max(0, room));
  let display: string | undefined;
  if (tool.display) {
    try {
      const line = tool.display(output);
      if (typeof line === "string" && line.trim()) display = req.redactor().text(cleanText(line)).slice(0, 500);
    } catch (err) {
      req.log(`the server tool "${tool.id}"'s display failed: ${req.redactor().error(err)}`);
    }
  }
  const sealed = await req.sealer.seal(envelope(text), binding(req, callId, tool.id, "result"));
  return { ok: true, text, output: { sealed, ...(display !== undefined && { display }) } };
}

/** The input the browser and every sink see for a server call: through the server's redactor. */
export const redactedInput = (req: ServerToolRequest, tool: string, input: unknown): unknown =>
  req.redactor()(input, { kind: "tool-input", tool });

/**
 * This request's server tools as AI SDK tools: the ones that run now, with `execute` (their output for the stream and
 * the span is the redacted `display` only, the model reads the text through `toModelOutput`), and the `confirm: true`
 * ones without `execute`, so the step ends at their call (`pending`).
 */
export function serverToolSet(
  tools: readonly ServerTool[],
  req: ServerToolRequest,
  state: ServerToolState,
): { run: ToolSet; pending: ToolSet } {
  const run: ToolSet = {};
  const pending: ToolSet = {};
  for (const tool of tools) {
    const description = cleanText(tool.description);
    const inputSchema = jsonSchema(sanitizeSchema({ ...tool.jsonSchema }));
    if (tool.confirm) {
      pending[tool.id] = { description, inputSchema };
      continue;
    }
    run[tool.id] = {
      description,
      inputSchema,
      execute: async (input: unknown, options: { toolCallId: string }) => {
        state.recorded.set(options.toolCallId, { input: redactedInput(req, tool.id, input) });
        const result = await runServerTool(tool, input, options.toolCallId, req);
        // the AI SDK answers the model (and the stream) with a throw's message: the coded error text
        if (!result.ok) throw new ServerToolError(result.error);
        state.outputs.set(options.toolCallId, result.output);
        state.texts.set(options.toolCallId, result.text);
        state.recorded.set(options.toolCallId, { input: redactedInput(req, tool.id, input), text: recordedText(result.output) });
        // what the stream and a recorded span carry: the redacted line, never the result
        return { display: result.output.display ?? null };
      },
      toModelOutput: ({ toolCallId, output }: { toolCallId: string; output: unknown }) => ({
        type: "text" as const,
        value: typeof output === "string" ? output : (state.texts.get(toolCallId) ?? NO_LONGER_AVAILABLE),
      }),
    } as ToolSet[string];
  }
  return { run, pending };
}

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** The approval a person's Confirm sends (`structuredContent.outcome`). */
const approved = (part: ToolPart): boolean => (part.output?.structuredContent as { outcome?: unknown } | undefined)?.outcome === "accept";

/**
 * Open every server call of the history (R-STOOL-9, D12), before the model is called: a sealed result opens to the
 * original input and output; a confirmed call runs now, once, with its sealed input. Throws `SealedTamperedError` for
 * an edited sealed value, a confirmed input that differs from the sealed one, or a finished call with nothing sealed.
 * The model's copy is written later, from `state.opened` (`rehydrateServerCalls`).
 */
export async function openServerCalls(messages: readonly AgentMessage[], req: ServerToolRequest, state: ServerToolState): Promise<void> {
  const failed = (part: ToolPart, reason: OpenFailure, foreign: string): void => {
    if (reason === "tampered") throw new SealedTamperedError(`The sealed value of the call "${part.id}" was changed.`);
    state.opened.set(part.id, { ok: false, error: foreign });
  };
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (part.type !== "tool") continue;
      const tool = req.tools.get(part.name);
      if (!tool) continue;
      // ---------- a finished call: its sealed result ----------
      if (part.sealed !== undefined) {
        const opened = await req.sealer.open(part.sealed, binding(req, part.id, tool.id, "result"));
        if (!opened.ok) {
          failed(part, opened.reason, NO_LONGER_AVAILABLE);
          continue;
        }
        let envelope: { input?: unknown; text?: unknown };
        try {
          envelope = JSON.parse(opened.value);
        } catch {
          throw new SealedTamperedError(`The sealed value of the call "${part.id}" does not hold a result.`);
        }
        const text = typeof envelope.text === "string" ? envelope.text : "";
        state.texts.set(part.id, text);
        // the browser's copy: the redacted input and the display it was given (checked against nothing: shown only)
        const shown = part.output?.content.find((c) => c.type === "text");
        state.recorded.set(part.id, { input: part.input, text: shown?.type === "text" && shown.text ? shown.text : "✓ done" });
        state.opened.set(part.id, { ok: true, input: "input" in envelope ? envelope.input : part.input, text });
        continue;
      }
      // ---------- a confirmed call: run it now with the sealed input ----------
      if (tool.confirm && part.state === "done") {
        if (!approved(part) || part.sealedInput === undefined)
          throw new SealedTamperedError(`The call "${part.id}" was answered without the person's confirmation.`);
        const opened = await req.sealer.open(part.sealedInput, binding(req, part.id, tool.id, "input"));
        if (!opened.ok) {
          failed(part, opened.reason, CONFIRMATION_EXPIRED);
          continue;
        }
        const input: unknown = JSON.parse(opened.value);
        // the browser holds the input as it was shown (redacted): any change to it is a different call
        if (JSON.stringify(redactedInput(req, tool.id, input)) !== JSON.stringify(part.input ?? null))
          throw new SealedTamperedError(`The input of the confirmed call "${part.id}" was changed.`);
        const result = await runServerTool(tool, input, part.id, req);
        state.recorded.set(part.id, { input: part.input, ...(result.ok && { text: recordedText(result.output) }) });
        if (result.ok) {
          state.texts.set(part.id, result.text);
          state.opened.set(part.id, { ok: true, input, text: result.text });
          state.ran.push({ id: part.id, output: result.output });
        } else {
          state.opened.set(part.id, { ok: false, input, error: result.error });
          state.ran.push({ id: part.id, error: result.error });
        }
        continue;
      }
      // ---------- a finished call of a tool that runs here, without its sealed result: edited ----------
      if (!tool.confirm && part.state === "done") throw new SealedTamperedError(`The call "${part.id}" has no sealed result.`);
    }
  }
}

type UIPart = UIMessage["parts"][number];

/**
 * The model's copy of the history with every opened server call written back (D10): its original input, and its
 * output as the same text the model read when it ran (`output-available`), or the error it gets now.
 */
export function rehydrateServerCalls(messages: UIMessage[], state: ServerToolState): UIMessage[] {
  if (!state.opened.size) return messages;
  return messages.map((message) => {
    if (message.role !== "assistant") return message;
    let changed = false;
    const parts = message.parts.map((part): UIPart => {
      if (part.type !== "dynamic-tool") return part;
      const opened = state.opened.get(part.toolCallId);
      if (!opened) return part;
      changed = true;
      const { errorText: _e, output: _o, state: _s, ...rest } = part as typeof part & { errorText?: string; output?: unknown };
      const input = opened.input ?? part.input;
      return (
        opened.ok
          ? { ...rest, input, state: "output-available", output: opened.text }
          : { ...rest, input, state: "output-error", errorText: opened.error }
      ) as UIPart;
    });
    return changed ? { ...message, parts } : message;
  });
}

/** The provider-metadata key the server's own call data rides under on the wire. */
const WIRE_KEY = "webmcp-agents";

/**
 * The UI stream as the browser gets it (D10, D11, R-RED-10): every server call marked `providerExecuted`, its input
 * redacted and never streamed as deltas, its output replaced by `{ sealed, display }`; a `confirm: true` call carries
 * its sealed input (or, for input that fails its schema, the error it answers); and the calls a Confirm ran at the
 * start of this request answer first, right after the stream's `start`.
 */
export function sealServerStream(req: ServerToolRequest, state: ServerToolState): TransformStream<UIMessageChunk, UIMessageChunk> {
  const calls = new Map<string, string>();
  let started = false;
  const ranChunks = (): UIMessageChunk[] =>
    state.ran.map((r) =>
      r.output
        ? ({ type: "tool-output-available", toolCallId: r.id, output: r.output, providerExecuted: true } as UIMessageChunk)
        : ({
            type: "tool-output-error",
            toolCallId: r.id,
            errorText: r.error ?? "Error [failed]",
            providerExecuted: true,
          } as UIMessageChunk),
    );
  return new TransformStream({
    async transform(chunk, controller) {
      if (!started) {
        started = true;
        if (chunk.type === "start") {
          controller.enqueue(chunk);
          for (const c of ranChunks()) controller.enqueue(c);
          return;
        }
        for (const c of ranChunks()) controller.enqueue(c);
      }
      if (chunk.type === "tool-input-start" && req.tools.has(chunk.toolName)) {
        calls.set(chunk.toolCallId, chunk.toolName);
        controller.enqueue({ ...chunk, providerExecuted: true });
        return;
      }
      if (chunk.type === "tool-input-delta" && calls.has(chunk.toolCallId)) return; // the raw input, piece by piece
      if (chunk.type === "tool-input-available" && req.tools.has(chunk.toolName)) {
        const tool = req.tools.get(chunk.toolName)!;
        calls.set(chunk.toolCallId, tool.id);
        const marked = (wire: Record<string, unknown>) =>
          ({ ...(chunk.providerMetadata ?? {}), [WIRE_KEY]: { server: true, ...wire } }) as typeof chunk.providerMetadata;
        const shown = { ...chunk, input: redactedInput(req, tool.id, chunk.input), providerExecuted: true };
        if (!tool.confirm) return controller.enqueue({ ...shown, providerMetadata: marked({}) });
        // ---------- asked of the person: the input sealed, or the error a bad one answers ----------
        const checked = checkInput(tool, chunk.input);
        const inputJson = JSON.stringify(chunk.input ?? null);
        const wire = !checked.ok
          ? { confirm: true, error: checked.error }
          : bytes(inputJson) > MAX_SEALED_BYTES
            ? { confirm: true, error: `Error [invalid_input]: The input for "${tool.id}" is too large to confirm.` }
            : { confirm: true, sealedInput: await req.sealer.seal(inputJson, binding(req, chunk.toolCallId, tool.id, "input")) };
        controller.enqueue({ ...shown, providerMetadata: marked(wire) });
        return;
      }
      if (chunk.type === "tool-output-available" && calls.has(chunk.toolCallId)) {
        const output = state.outputs.get(chunk.toolCallId);
        if (output) controller.enqueue({ ...chunk, output, providerExecuted: true });
        return;
      }
      if (chunk.type === "tool-output-error" && calls.has(chunk.toolCallId)) {
        controller.enqueue({ ...chunk, providerExecuted: true });
        return;
      }
      controller.enqueue(chunk);
    },
    flush(controller) {
      if (!started) for (const c of ranChunks()) controller.enqueue(c);
    },
  });
}

// ---------- what telemetry records (R-RED-10) ----------

/** A plain object or array: the only values `scrubbed` walks into (never a class instance, a buffer, an error). */
const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (!v || typeof v !== "object") return false;
  if (Array.isArray(v)) return true;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * `value` with every server call written as telemetry may record it: a `tool-call` part's input redacted, a
 * `tool-result` part's output the call's display line. Copy on write: the AI SDK's own objects are never changed.
 */
function scrubbed(value: unknown, recorded: ServerToolState["recorded"], depth = 0): unknown {
  if (depth > 12 || !isPlain(value)) return value;
  if (Array.isArray(value)) {
    let out: unknown[] | undefined;
    value.forEach((item, i) => {
      const next = scrubbed(item, recorded, depth + 1);
      if (next === item) return;
      out ??= [...value];
      out[i] = next;
    });
    return out ?? value;
  }
  const id = typeof value.toolCallId === "string" ? value.toolCallId : undefined;
  const call = id ? recorded.get(id) : undefined;
  if (call && value.type === "tool-call" && call.input !== undefined) return { ...value, input: call.input };
  if (call && value.type === "tool-result") {
    const text = call.text ?? "✓ done";
    const out: Record<string, unknown> = { ...value };
    if ("output" in value) out.output = isPlain(value.output) && "type" in value.output ? { type: "text", value: text } : text;
    if ("result" in value) out.result = text;
    if (call.input !== undefined && "input" in value) out.input = call.input;
    return out;
  }
  let out: Record<string, unknown> | undefined;
  for (const [k, v] of Object.entries(value)) {
    const next = scrubbed(v, recorded, depth + 1);
    if (next === v) continue;
    out ??= { ...value };
    out[k] = next;
  }
  return out ?? value;
}

/**
 * The request's telemetry integrations, each seeing the server calls as telemetry may record them (R-RED-10): every
 * lifecycle event's messages, steps and results carry a server call's redacted input and its display line, never the
 * result the model reads (opened from its sealed copy, or just run). The model's own input is not touched.
 */
export function recordedIntegrations<T extends object>(integrations: T | readonly T[], state: ServerToolState): T | T[] {
  const wrap = (integration: T): T =>
    new Proxy(integration, {
      get(target, key, receiver) {
        const value = Reflect.get(target, key, receiver);
        if (typeof value !== "function") return value;
        return (event: unknown, ...rest: unknown[]) =>
          (value as (...args: unknown[]) => unknown).call(target, state.recorded.size ? scrubbed(event, state.recorded) : event, ...rest);
      },
    });
  return Array.isArray(integrations) ? integrations.map(wrap) : wrap(integrations as T);
}
