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
 * The definitions, the instruction line and the caps are data both sides use, so they live in `@webmcp-agents/core`
 * (the agent server adds them to every realtime session); this file is the page side, the handler.
 */
import type { ToolDescriptor, ToolOutput } from "@webmcp-agents/core/internal";
import type { VoiceContext, VoiceToolCall } from "../../chat/voice-types";
import { BRIDGE_LIMITS, BRIDGE_TOOL_NAMES, CALL_PAGE_TOOL, isDelegateTool, PAGE_TOOLS } from "@webmcp-agents/core/internal";

export {
  BRIDGE_INSTRUCTIONS,
  BRIDGE_LIMITS,
  BRIDGE_TOOLS,
  CALL_PAGE_TOOL,
  END_CALL,
  PAGE_TOOLS,
  type BridgeToolDefinition,
} from "@webmcp-agents/core/internal";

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

/** Whether `name` is one of the bridge tools. */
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

/**
 * A tool result with one text line (`Error [code]: …` and `isError` for a failure).
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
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
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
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

/**
 * The parameters in `input` that the tool's schema does not name, when its schema names its parameters and does not
 * allow others. A hosted model that never saw a tool's schema guesses (`filter_products` with `color` for `colors`),
 * and a tool that ignores unknown keys then runs unfiltered while the model reports the filter as applied.
 */
export function unknownParameters(schema: unknown, input: unknown): string[] {
  const s = schema as { properties?: Record<string, unknown>; additionalProperties?: unknown } | undefined;
  // a schema that names no parameter says nothing about them (a loose tool): only a named list is checked
  if (!s?.properties || !Object.keys(s.properties).length) return [];
  if (s.additionalProperties === true || typeof s.additionalProperties === "object") return [];
  if (typeof input !== "object" || input === null || Array.isArray(input)) return [];
  return Object.keys(input).filter((key) => !(key in s.properties!));
}

/** The error for parameters a tool does not have, naming the ones it has, so the model can call it again right. */
function unknownParametersResult(name: string, unknown: string[], schema: unknown): ToolOutput {
  const props = Object.entries((schema as { properties?: Record<string, { type?: unknown }> }).properties ?? {}).map(([key, value]) =>
    typeof value?.type === "string" ? `${key} (${value.type})` : key,
  );
  return textResult(
    `Error [invalid_input]: ${name} has no parameter ${unknown.map((k) => JSON.stringify(k)).join(", ")}. Its parameters: ${props.join(", ") || "none"}. Call it again with those names.`,
    true,
    { error: { code: "invalid_input", retryable: true } },
  );
}

/** `context.callTool`, which never rejects by contract; a broken context still answers the model. */
async function safeCall(context: VoiceContext, call: VoiceToolCall): Promise<ToolOutput> {
  const schema = context.tools.find((t) => t.name === call.name)?.inputSchema;
  const unknown = unknownParameters(schema, call.input);
  if (unknown.length) return unknownParametersResult(call.name, unknown, schema);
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
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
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
