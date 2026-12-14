/**
 * The wire between the chat's own message shape and AI SDK's UI message
 * stream protocol. Pure: no DOM, so the server handler imports it too.
 *
 *   toUIMessages(history)        AgentMessage[] → UIMessage[] (the server feeds them to convertToModelMessages)
 *   readParts(body, messageId)   an SSE response body → AgentStreamPart[] as they arrive
 */
import type { UIMessage, UIMessageChunk } from "ai";
import { chatErrorCode } from "../customize/errors";
import { CANCELLED, LIMITS, SERVER_TOOL_NAMES } from "../shared";
import type { StepUsage } from "../session/run-events";
import type { AgentMessage, AgentPart, AgentStreamPart, QuotePart, ToolOutput } from "../types";

/** Longest tool text sent back to the model; the rest is cut with a marker. */
export const MAX_TOOL_TEXT = 4000;

/**
 * `structuredContent` the server accepts: a plain object of at most `LIMITS.structuredContentBytes`, measured as the
 * server measures it (`JSON.stringify(c).length`). Anything else is dropped, never cut: the text content, which is
 * what the model reads, stays. A page tool returning a large search result would otherwise get every later request
 * of the conversation refused (the history is stored, so Retry would fail too).
 */
export function fitStructuredContent(output: ToolOutput): ToolOutput {
  const sc = (output as { structuredContent?: unknown }).structuredContent;
  if (sc === undefined) return output;
  let fits = false;
  if (sc !== null && typeof sc === "object" && !Array.isArray(sc)) {
    try {
      fits = JSON.stringify(sc).length <= LIMITS.structuredContentBytes;
    } catch {
      fits = false; // a cycle or a BigInt: not JSON, so not for the server either
    }
  }
  if (fits) return output;
  const { structuredContent: _dropped, ...rest } = output as ToolOutput & { structuredContent?: unknown };
  return rest as ToolOutput;
}

/** The tool's result as the model will read it: long text truncated, oversized `structuredContent` dropped. */
export function toolOutputForModel(output: ToolOutput): ToolOutput {
  return {
    ...fitStructuredContent(output),
    content: output.content.map((c) =>
      c.type === "text" && c.text && c.text.length > MAX_TOOL_TEXT ? { ...c, text: `${c.text.slice(0, MAX_TOOL_TEXT)}…(truncated)` } : c,
    ),
  };
}

/** The text of a tool result, for cards and error messages. */
export const outputText = (output: ToolOutput | undefined): string =>
  (output?.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("\n");

type UIPart = UIMessage["parts"][number];

/** Options for `toUIMessages`. */
export interface ToUIMessagesOptions {
  /**
   * For rendering rather than for the model: open calls stay `input-available` (the model side marks them
   * interrupted), text and reasoning carry a `state`, and messages left empty are kept. Default false.
   */
  forRendering?: boolean;
  /** With `forRendering`: the run is still streaming, so the last text / reasoning part is `streaming`. */
  streaming?: boolean;
}

/**
 * A quote as a UI message part: `data-quote`, so `useChat`-shaped UIs can render it and `convertToModelMessages` never
 * merges it into the person's text (the server turns it into quoted data with `convertDataPart`).
 */
const QUOTE_UI_PART = "data-quote";

/** The data of a `data-quote` UI part: the `QuotePart` without its `type`. */
type QuoteUIData = Omit<QuotePart, "type">;

function toUIPart(part: AgentPart, opts: ToUIMessagesOptions, last: boolean): UIPart | null {
  const state = opts.forRendering ? (opts.streaming && last ? "streaming" : "done") : undefined;
  if (part.type === "text") return part.text || opts.forRendering ? { type: "text", text: part.text, ...(state && { state }) } : null;
  if (part.type === "quote") {
    const data: QuoteUIData = { text: part.text, ...(part.shortened && { shortened: true }), ...(part.source && { source: part.source }) };
    return { type: QUOTE_UI_PART, data } as UIPart;
  }
  if (part.type === "reasoning") {
    return { type: "reasoning", text: part.text, providerMetadata: part.providerMetadata as never, ...(state && { state }) };
  }
  const base = {
    type: "dynamic-tool" as const,
    toolName: part.name,
    toolCallId: part.id,
    input: part.input ?? {},
    // Gemini's thought signatures and OpenAI's item ids ride on the call, like Claude's on its reasoning
    ...(part.providerMetadata && { callProviderMetadata: part.providerMetadata as never }),
  };
  if (part.state === "done" && part.output) return { ...base, state: "output-available", output: toolOutputForModel(part.output) };
  if (opts.forRendering && (part.state === "running" || part.state === "awaiting-confirmation" || part.state === "awaiting-answer"))
    return { ...base, state: "input-available" };
  const errorText =
    part.state === "cancelled"
      ? CANCELLED
      : part.state === "error"
        ? part.error || outputText(part.output) || "The tool failed."
        : "Error [interrupted]: The tool didn't finish (the conversation was interrupted). Check the page before trying again.";
  return { ...base, state: "output-error", errorText };
}

/**
 * The conversation as AI SDK UI messages: for `convertToModelMessages` by default (messages left empty, a reply stopped
 * before it began, are skipped), or for rendering with `forRendering` (see `useAgentChat`).
 */
export function toUIMessages(messages: readonly AgentMessage[], opts: ToUIMessagesOptions = {}): UIMessage[] {
  const out = messages.map((m, i) => ({
    id: m.id,
    role: m.role,
    parts: m.parts
      .map((p, j) => toUIPart(p, opts, i === messages.length - 1 && j === m.parts.length - 1))
      .filter((p): p is UIPart => p !== null),
  }));
  return opts.forRendering ? out : out.filter((m) => m.parts.length > 0);
}

/** Split a server-sent-events body into the JSON chunks of the UI message stream. */
async function* sseChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<UIMessageChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const event = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf("\n\n");
        const data = event
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trimStart())
          .join("\n");
        if (!data || data === "[DONE]") continue;
        yield JSON.parse(data) as UIMessageChunk;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** What the server reports about a step in the stream's message metadata (`createChatHandler({ telemetry })`). */
export interface StepMetadata {
  usage?: StepUsage;
  /** The model id the server ran, e.g. "anthropic/claude-opus-5-5". */
  model?: string;
}

const USAGE_KEYS = ["inputTokens", "outputTokens", "reasoningTokens", "cachedInputTokens", "totalTokens"] as const;

/**
 * The step metadata in a chunk's `messageMetadata`, checked: only finite, non-negative token counts and a short model
 * id pass (the stream comes from a server, but a proxy or an old one may send anything). Undefined when there is none.
 */
export function readStepMetadata(value: unknown): StepMetadata | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { usage, model } = value as { usage?: unknown; model?: unknown };
  const out: StepMetadata = {};
  if (usage && typeof usage === "object") {
    const counts: StepUsage = {};
    for (const key of USAGE_KEYS) {
      const n = (usage as Record<string, unknown>)[key];
      if (typeof n === "number" && Number.isFinite(n) && n >= 0) counts[key] = n;
    }
    if (Object.keys(counts).length) out.usage = counts;
  }
  if (typeof model === "string" && model.length > 0 && model.length <= 200) out.model = model;
  return out.usage || out.model ? out : undefined;
}

/**
 * A server tool's output as a tool result: an MCP-shaped result (`{ content: [...] }`) as it is, anything else (a
 * string, a JSON value) as one text item.
 */
function asToolOutput(output: unknown): ToolOutput {
  if (output && typeof output === "object" && Array.isArray((output as ToolOutput).content)) return output as ToolOutput;
  return { content: [{ type: "text", text: typeof output === "string" ? output : (JSON.stringify(output) ?? "") }] };
}

/** The provider-metadata key the agent server's own call data rides under (`WIRE_KEY` on the server). */
const WIRE_KEY = "webmcp-agents";

/** What the agent server attaches to a `confirm: true` call: its sealed input, or the error a bad input answers. */
function serverCallData(metadata: unknown): { confirm: boolean; sealedInput?: string; error?: string } | undefined {
  const data = (metadata as Record<string, unknown> | undefined)?.[WIRE_KEY] as Record<string, unknown> | undefined;
  if (!data || typeof data !== "object" || data.server !== true) return undefined;
  return {
    confirm: data.confirm === true,
    ...(typeof data.sealedInput === "string" && { sealedInput: data.sealedInput }),
    ...(typeof data.error === "string" && { error: data.error }),
  };
}

/** A server call's output as the browser may hold it: `{ sealed, display }` (D10). */
function sealedOutput(output: unknown): { sealed: string; display?: string } | undefined {
  const o = output as { sealed?: unknown; display?: unknown } | null;
  if (!o || typeof o !== "object" || typeof o.sealed !== "string") return undefined;
  return { sealed: o.sealed, ...(typeof o.display === "string" && o.display && { display: o.display }) };
}

/**
 * Turn a UI message stream response into stream parts for the assistant
 * message `messageId`. Text arrives as deltas; each tool call once its input
 * is complete; a thought as it streams (`reasoning-start`, `reasoning-delta`), then whole and signed once it ends
 * (`reasoning` with its `id`, to be sent back next request).
 * A call the server answered itself (an agent skill: `tool-output-available` / `tool-output-error` after its
 * `tool-input-available`) follows its `tool-call` as a `tool-result` / `tool-error`: the adapter records it as
 * finished and never hands it to `callTool`. Provider-executed calls and preliminary outputs are skipped.
 * `onMetadata`: the step's usage and model, when the server sends them (in the `finish` chunk's `messageMetadata`,
 * or a `message-metadata` chunk); a server that sends none (0.4.0) never calls it.
 *
 * One response can hold several model steps (a skill load, then the reply). Each step is its own assistant message,
 * as a page-tool run's steps are (one request each): `convertToModelMessages` reads an assistant message as one model
 * turn, so a load and the reply in one message would put the reply before the skill's text on the next request. With
 * `nextMessage`, a `start-step` after parts have arrived opens a new message (`message-start` with its id) and later
 * parts carry that id.
 */
export async function* readParts(
  body: ReadableStream<Uint8Array>,
  messageId: string,
  onMetadata?: (metadata: StepMetadata) => void,
  nextMessage?: () => string,
): AsyncGenerator<AgentStreamPart> {
  const reasoning = new Map<string, { text: string; providerMetadata?: Record<string, Record<string, unknown>> }>();
  /** Calls this stream handed over as `tool-call`s: only their outputs are read (a provider's own are not ours). */
  const calls = new Set<string>();
  /** Whether the current message has a part yet: the first step's `start-step` (and an empty step's) opens none. */
  let filled = false;
  for await (const chunk of sseChunks(body)) {
    if (chunk.type === "start-step") {
      if (nextMessage && filled) {
        messageId = nextMessage();
        filled = false;
        yield { type: "message-start", messageId };
      }
      continue;
    }
    if (
      chunk.type === "text-delta"
        ? Boolean(chunk.delta)
        : chunk.type === "reasoning-start" || chunk.type === "reasoning-end" || chunk.type === "tool-input-error"
    )
      filled = true;
    if (chunk.type === "tool-input-available" && (!chunk.providerExecuted || serverCallData(chunk.providerMetadata))) filled = true;
    switch (chunk.type) {
      case "start":
      case "finish":
      case "message-metadata": {
        const metadata = onMetadata && readStepMetadata(chunk.messageMetadata);
        if (metadata) onMetadata?.(metadata);
        break;
      }
      case "text-delta":
        if (chunk.delta) yield { type: "text-delta", messageId, delta: chunk.delta };
        break;
      // A thought streams as it comes (the chat shows "Thinking" and times it), and ends as one `reasoning` part
      // with the whole text and the signature: that part, not the deltas, is what is kept and sent back.
      case "reasoning-start":
        reasoning.set(chunk.id, { text: "", providerMetadata: chunk.providerMetadata as never });
        yield { type: "reasoning-start", messageId, id: chunk.id };
        break;
      case "reasoning-delta": {
        const r = reasoning.get(chunk.id);
        if (r && chunk.delta) {
          r.text += chunk.delta;
          yield { type: "reasoning-delta", messageId, id: chunk.id, delta: chunk.delta };
        }
        break;
      }
      case "reasoning-end": {
        const r = reasoning.get(chunk.id);
        reasoning.delete(chunk.id);
        // The signature arrives on the end chunk.
        const providerMetadata = (chunk.providerMetadata ?? r?.providerMetadata) as never;
        yield { type: "reasoning", messageId, text: r?.text ?? "", providerMetadata, ...(r && { id: chunk.id }) };
        break;
      }
      case "tool-input-available": {
        // where it runs (D11): the agent server marks its own calls `providerExecuted` (with its key in the metadata);
        // a skill load is the server's too. A provider's own executed tool (a web search) is not ours: skipped.
        const data = chunk.providerExecuted ? serverCallData(chunk.providerMetadata) : undefined;
        if (chunk.providerExecuted && !data) break;
        calls.add(chunk.toolCallId);
        const server = !!data || SERVER_TOOL_NAMES.includes(chunk.toolName);
        const { [WIRE_KEY]: _own, ...provider } = (chunk.providerMetadata ?? {}) as Record<string, unknown>;
        yield {
          type: "tool-call",
          messageId,
          id: chunk.toolCallId,
          name: chunk.toolName,
          input: chunk.input,
          providerMetadata: (Object.keys(provider).length ? provider : undefined) as never,
          ...(server && { runsOn: "server" as const }),
          ...(data?.confirm && data.sealedInput && { serverConfirm: true as const, sealedInput: data.sealedInput }),
        };
        // a confirm-gated call with input its schema refuses: answered at once, nothing is asked
        if (data?.confirm && data.error) {
          calls.delete(chunk.toolCallId);
          yield { type: "tool-error", id: chunk.toolCallId, error: data.error };
        }
        break;
      }
      case "tool-input-error":
        // The model produced input that doesn't parse: it's still a call the model expects an answer to.
        yield { type: "tool-call", messageId, id: chunk.toolCallId, name: chunk.toolName, input: chunk.input };
        yield {
          type: "tool-error",
          id: chunk.toolCallId,
          error: chunk.errorText.startsWith("Error") ? chunk.errorText : `Error [invalid_input]: ${chunk.errorText}`,
        };
        break;
      case "tool-output-available":
        // the server answered the call itself (a skill load, a server tool): done, with what the server sent (D23). A
        // server call answered here without being called in this response is a confirmed one, run at its start (D12).
        if (chunk.preliminary) break;
        {
          const sealed = sealedOutput(chunk.output);
          if (!calls.delete(chunk.toolCallId) && !(chunk.providerExecuted && sealed)) break;
          if (sealed) {
            // the browser holds the result only sealed; what it shows is the server's `display` (D10)
            const content = sealed.display ? [{ type: "text" as const, text: sealed.display }] : [];
            yield { type: "tool-result", id: chunk.toolCallId, output: { content }, sealed: sealed.sealed };
            break;
          }
          const output = asToolOutput(chunk.output);
          if (output.isError) yield { type: "tool-error", id: chunk.toolCallId, error: outputText(output) || "The tool failed." };
          else yield { type: "tool-result", id: chunk.toolCallId, output };
        }
        break;
      case "tool-output-error":
        if (calls.delete(chunk.toolCallId) || chunk.providerExecuted)
          yield { type: "tool-error", id: chunk.toolCallId, error: chunk.errorText };
        break;
      case "error":
        yield errorPart(chunk.errorText);
        break;
    }
  }
}

// `Error [<code>]: <sentence>`, then the development detail on the lines after it (the handler's model errors, D18).
const CODED_ERROR = /^Error \[([a-z_]+)\]: ([^\n]*)(?:\n([\s\S]*))?$/;

/**
 * A stream's error text as an error part. The handler sends a model failure as `Error [<code>]: <sentence>` so the
 * widget can show its own translated text for the code; a code the catalog lacks reads as `unknown`. Text without the
 * prefix (an older server) is the error as is, with no code.
 */
function errorPart(text: string): Extract<AgentStreamPart, { type: "error" }> {
  const coded = CODED_ERROR.exec(text);
  if (!coded) return { type: "error", error: text };
  const [, code, sentence, detail] = coded;
  return { type: "error", error: sentence ?? "", code: chatErrorCode(code), ...(detail && { detail }) };
}
