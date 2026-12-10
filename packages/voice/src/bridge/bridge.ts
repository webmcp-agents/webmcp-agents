/**
 * The bridge tools (D35): `page_tools` and `call_page_tool`. A hosted voice session's tool list is fixed when it
 * starts, but the page's tools change as the person (or the agent) moves around the site. Every hosted session
 * therefore also gets these two generic tools: one lists the page's tools now, the other calls one of them by name.
 *
 * Engine-agnostic: the hosted realtime engine and the ElevenLabs engine run the same definitions and the same handler.
 * Both paths, direct and bridged, end in `context.callTool`, which runs the tool under the cursor, applies the agent's
 * tool selection, answers `Error [unavailable]` for a tool the page no longer has, and keeps a confirm-gated tool
 * waiting for the person's click. The bridge adds no way around any of that.
 *
 * The chat's realtime endpoint (`createRealtimeHandler`) keeps its own copy of the definitions and the instruction
 * line (the server cannot import this package); `test/bridge.test.ts` checks the two copies are identical.
 */
import type { ToolDescriptor, ToolOutput, VoiceContext, VoiceToolCall } from "@webmcp-agents/chat";
import { isDelegateTool } from "@webmcp-agents/chat/agent";

/** The bridge tool that lists the page's tools now. */
export const PAGE_TOOLS = "page_tools";

/** The bridge tool that calls one of the page's tools by name. */
export const CALL_PAGE_TOOL = "call_page_tool";

/** Both bridge tool names. A page tool with one of these names is never offered (it would shadow the bridge). */
export const BRIDGE_TOOL_NAMES: readonly string[] = [PAGE_TOOLS, CALL_PAGE_TOOL];

/** A bridge tool's definition: a name, what the model is told, a JSON Schema for its input. */
export interface BridgeToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}

/** The two bridge tools, as every hosted session gets them (the endpoint adds them; ElevenLabs' setup registers them). */
export const BRIDGE_TOOLS: readonly BridgeToolDefinition[] = [
  {
    name: PAGE_TOOLS,
    description:
      "Lists the tools the page has right now, with what each does and the input it takes. Use it after any navigation or when you need a tool that is not in your list; then call one with call_page_tool. Takes no input.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: CALL_PAGE_TOOL,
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

/** The line every hosted session's instructions end with: when to use the bridge. */
export const BRIDGE_INSTRUCTIONS =
  "Your tool list was fixed when this conversation started, but the page's tools change as the page changes. After a navigation, or when you need a tool that is not in your list, call page_tools to see the page's tools now and call one with call_page_tool. A tool in your list can still have gone from the page: its result then says so.";

/** Whether `name` is one of the two bridge tools. */
/**
 * The caps a hosted session's tool traffic keeps, the same as the typed chat's (`LIMITS` and `MAX_TOOL_TEXT` in
 * `@webmcp-agents/chat`, which exports them from no browser entry yet; `test/bridge-copies.test.ts` keeps them equal to
 * the server's): a tool result's text, its structured content, the tool list, a description and an input schema.
 */
export const BRIDGE_LIMITS = {
  /** Characters of a tool result the model reads; the rest is cut with a marker, as the typed chat does. */
  text: 4000,
  /** A result's `structuredContent`, as JSON characters; larger is dropped (the text stays). */
  structuredContentBytes: 8192,
  /** Tools listed (`page_tools`) or offered at the start. */
  tools: 48,
  /** Characters of a tool description; longer is cut. */
  description: 1024,
  /** An input schema, as JSON characters; a tool with a larger one is left out, as the server refuses it. */
  schemaBytes: 8192,
} as const;

/** `text` cut to `max` characters with the typed chat's marker. */
const cap = (text: string, max: number = BRIDGE_LIMITS.text): string => (text.length > max ? `${text.slice(0, max)}…(truncated)` : text);

/** The JSON length of `value`, or Infinity when it is not JSON (a cycle, a BigInt). */
function jsonLength(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export const isBridgeTool = (name: string): boolean => BRIDGE_TOOL_NAMES.includes(name);

/** The server's allowlist as the endpoint reports it: a tool's name, with the server's own descriptor when it pinned one. */
export interface AllowedPageTool {
  name: string;
  /** Set when the server defines this tool (`defineWebTool` in its allowlist): the model sees this, not the page's. */
  description?: string;
  /** Set with `description`. */
  inputSchema?: Record<string, unknown>;
}

/** Options for {@link runBridgeTool} and {@link pageTools}. */
export interface BridgeOptions {
  /**
   * The server's allowlist (from the endpoint), or `null` / absent when the server has none and every page tool may
   * be offered. A tool outside it is neither listed nor callable through the bridge, as it was not offered at start.
   */
  allowlist?: readonly AllowedPageTool[] | null;
}

/** What `page_tools` answers (also its `structuredContent`). */
export interface PageToolsResult {
  tools: ToolDescriptor[];
  /** How many tools were left out by the caps (too many, or a schema too large). Absent when none. */
  omitted?: number;
}

/** A compiled allowlist: whether a name passes, and its pinned descriptor. */
interface Allow {
  has(name: string): boolean;
  pinned(name: string): ToolDescriptor | undefined;
}

function compile(allowlist: readonly AllowedPageTool[] | null | undefined): Allow {
  if (!allowlist) return { has: () => true, pinned: () => undefined };
  const byName = new Map(allowlist.map((t) => [t.name, t]));
  return {
    has: (name) => byName.has(name),
    pinned: (name) => {
      const t = byName.get(name);
      return t?.description !== undefined && t.inputSchema ? { name, description: t.description, inputSchema: t.inputSchema } : undefined;
    },
  };
}

/** Whether a session may call `name` at all (direct or bridged): not a bridge or delegate tool, and allowed by the server. */
export function mayCall(name: string, options: BridgeOptions = {}): boolean {
  return !isBridgeTool(name) && !isDelegateTool(name) && compile(options.allowlist).has(name);
}

/**
 * The page's tools now, as a hosted session may see them: `context.tools` (already through the agent's selection)
 * without the bridge's own names and sub-agent delegates (they do not run in a hosted session), through the server's
 * allowlist, a pinned tool shown with the server's descriptor. Capped as the server caps a tool list
 * (`BRIDGE_LIMITS`): descriptions cut, a tool whose schema is too large left out, at most 48 tools.
 */
export function pageTools(context: Pick<VoiceContext, "tools">, options: BridgeOptions = {}): ToolDescriptor[] {
  return listPageTools(context, options).tools;
}

/** {@link pageTools} with how many tools the caps left out. */
function listPageTools(context: Pick<VoiceContext, "tools">, options: BridgeOptions): PageToolsResult {
  const allow = compile(options.allowlist);
  const fitting = context.tools
    .filter((t) => !isBridgeTool(t.name) && !isDelegateTool(t.name) && allow.has(t.name))
    .map((t) => allow.pinned(t.name) ?? { name: t.name, description: t.description, inputSchema: t.inputSchema })
    .map((t) => ({ ...t, description: (t.description ?? "").slice(0, BRIDGE_LIMITS.description) }));
  const total = fitting.length;
  const tools = fitting.filter((t) => jsonLength(t.inputSchema ?? {}) <= BRIDGE_LIMITS.schemaBytes).slice(0, BRIDGE_LIMITS.tools);
  return { tools, ...(total > tools.length && { omitted: total - tools.length }) };
}

/** A tool result with one text line (`Error [code]: …` and `isError` for a failure). */
export function textResult(text: string, isError = false, structuredContent?: Record<string, unknown>): ToolOutput {
  return { content: [{ type: "text", text }], ...(isError && { isError: true }), ...(structuredContent && { structuredContent }) };
}

/** The error a call to a tool the session may not reach answers: the same words `context.callTool` uses. */
export function unavailableResult(name: string): ToolOutput {
  return textResult(`Error [unavailable]: The page has no tool named "${name}" right now. Call page_tools to see the tools it has.`, true, {
    error: { code: "unavailable", retryable: false },
  });
}

/**
 * Run a tool call a hosted session made: a bridge tool here, any other through `context.callTool` (after the server's
 * allowlist). Never rejects: a failure is an `isError` result for the model.
 *
 *   - `page_tools`: `{ tools: [{ name, description, inputSchema }] }`, as JSON text and as `structuredContent`.
 *   - `call_page_tool({ name, arguments })`: that tool's own result, its card in the chat under the call's id. A bridge
 *     or delegate name, or one outside the allowlist, answers `Error [unavailable]`; a missing or non-string `name`
 *     answers `Error [invalid_input]`.
 */
export async function runBridgeTool(context: VoiceContext, call: VoiceToolCall, options: BridgeOptions = {}): Promise<ToolOutput> {
  if (call.name === PAGE_TOOLS) {
    const listed = listPageTools(context, options);
    return textResult(JSON.stringify(listed), false, { ...listed });
  }
  if (call.name === CALL_PAGE_TOOL) {
    const input = (call.input ?? {}) as { name?: unknown; arguments?: unknown };
    if (typeof input.name !== "string" || !input.name)
      return textResult('Error [invalid_input]: call_page_tool needs "name": a tool name from page_tools.', true, {
        error: { code: "invalid_input", retryable: true },
      });
    if (!mayCall(input.name, options)) return unavailableResult(input.name);
    return safeCall(context, { ...(call.id !== undefined && { id: call.id }), name: input.name, input: input.arguments ?? {} });
  }
  if (!mayCall(call.name, options)) return unavailableResult(call.name);
  return safeCall(context, call);
}

/** `context.callTool`, which never rejects by contract; a broken context still answers the model. */
async function safeCall(context: VoiceContext, call: VoiceToolCall): Promise<ToolOutput> {
  try {
    return await context.callTool(call);
  } catch (err) {
    return textResult(`Error [failed]: ${err instanceof Error ? err.message : String(err)}`, true, {
      error: { code: "failed", retryable: false },
    });
  }
}

/**
 * A tool result as a hosted model reads it, within the typed chat's limits: the text parts joined (cut at
 * `BRIDGE_LIMITS.text` with "…(truncated)"), else the structured content as JSON when it fits
 * `BRIDGE_LIMITS.structuredContentBytes` (larger is dropped, as the typed chat drops it). A failure keeps its
 * `Error [code]: …` first line.
 */
export function resultForModel(output: ToolOutput): string {
  const text = output.content
    .map((part) => (part.type === "text" && typeof part.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("\n");
  if (text) return cap(text);
  const sc = output.structuredContent;
  if (sc && typeof sc === "object" && !Array.isArray(sc) && jsonLength(sc) <= BRIDGE_LIMITS.structuredContentBytes)
    return cap(JSON.stringify(sc));
  return output.isError ? "Error [failed]: The tool failed without saying why." : "Done.";
}
