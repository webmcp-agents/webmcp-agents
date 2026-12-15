/**
 * What a tool call's row says, React-free (design D7: helpers of a hook live in `src/lib`): its title sentence, the
 * label of a tool id, a sub-agent's answer, the arguments and result as the person reads them, masked values, and
 * the call parked for the person anywhere in a message, nested runs included.
 */
import { outputText } from "@webmcp-agents/core/internal";
import { type WebAgentStep } from "@webmcp-agents/core/agent";
import { DELEGATE_PREFIX, isDelegateTool } from "@webmcp-agents/core/internal";
import type { MessageKey, Translate } from "../customize/types";
import { SERVER_TOOL_NAMES } from "@webmcp-agents/core/internal";
import type { AgentMessage, AgentPart } from "@webmcp-agents/core/internal";

/** A tool part of a message. */
export type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** `add_to_cart` → "Add to cart": a tool's id read as words (the page's own naming, not catalog text). */
export const toolLabel = (name: string): string => {
  const words = name.replace(/[_.-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * A sub-agent's answer as its nested run shows it: the text of its last reply, whitespace collapsed ("" when that reply
 * has no text, so the tool's output is the only place the answer is shown).
 */
export function delegateAnswer(part: ToolPart): string {
  const last = part.agent?.messages.filter((m) => m.role === "assistant").at(-1);
  return (last?.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n") ?? "").replace(/\s+/g, " ").trim();
}

/**
 * A skill call (`load_skill`, `read_skill_file`, answered on the server) named from the catalog: "Read skill: <name>",
 * "Read <path> from skill: <name>". Undefined for any other tool, or input without a skill name.
 */
export function skillLabel(call: ToolPart, t: Translate): string | undefined {
  if (!SERVER_TOOL_NAMES.includes(call.name) || !call.input || typeof call.input !== "object") return undefined;
  const { name, path } = call.input as { name?: unknown; path?: unknown };
  if (typeof name !== "string") return undefined;
  return typeof path === "string" ? t("tool.skillFile", { name, path }) : t("tool.skill", { name });
}

/**
 * The call was refused by the person (Decline in the chat, or core's own decline): core ends it `Error [cancelled]`
 * with a sentence for the model that says the user declined. A Stop or a superseded wait is a plain cancel.
 */
export function isDeclined(call: ToolPart): boolean {
  if (call.state !== "cancelled") return false;
  const text = call.error ?? outputText(call.output);
  return /\bthe user declined\b/i.test(text);
}

/** The row's state in one word, as `data-status` has said since 0.4.0 (`awaiting` for a confirmation). */
export const STATUS_DATA: Record<ToolPart["state"], string> = {
  running: "running",
  "awaiting-confirmation": "awaiting",
  "awaiting-answer": "awaiting-answer",
  done: "done",
  error: "error",
  cancelled: "cancelled",
};

/** The short state word (`toolState`, the old chip), from the catalog. */
export const STATE_KEY: Record<ToolPart["state"], MessageKey> = {
  running: "tool.running",
  "awaiting-confirmation": "tool.awaitingConfirmation",
  "awaiting-answer": "tool.awaitingAnswer",
  done: "tool.done",
  error: "tool.failed",
  cancelled: "tool.cancelled",
};

/** What the row's title names: a sub-agent ("Checkout agent"), a skill, or the tool's label. */
export function stepName(call: ToolPart, t: Translate): string {
  if (isDelegateTool(call.name)) return toolLabel(call.name.slice(DELEGATE_PREFIX.length));
  return skillLabel(call, t) ?? toolLabel(call.name);
}

/**
 * The row's title, a sentence from the catalog per state (`step.*`): "Running Add to cart", "Ran Add to cart",
 * "Add to cart failed", "You declined Checkout", "The Checkout agent is working". A skill call reads as its own
 * sentence ("Read skill: returns") once it has run.
 */
export function stepTitle(call: ToolPart, t: Translate): string {
  const name = stepName(call, t);
  if (isDelegateTool(call.name)) {
    const agent = { agent: name };
    if (call.state === "done") return t("step.agentDone", agent);
    if (call.state === "error") return t("step.agentFailed", agent);
    if (call.state === "cancelled") return t("step.agentCancelled", agent);
    return t("step.agentRunning", agent);
  }
  const tool = { tool: name };
  switch (call.state) {
    case "running":
      return t("step.running", tool);
    case "awaiting-confirmation":
      return t(call.confirm ? "step.awaitingConfirmation" : "step.waitingForYou", tool);
    case "awaiting-answer":
      return t("step.awaitingAnswer", tool);
    case "done":
      return skillLabel(call, t) ?? t("step.done", tool);
    case "error":
      return t("step.failed", tool);
    case "cancelled":
      return t(isDeclined(call) ? "step.declined" : "step.cancelled", tool);
  }
}

/** `{ "qty": 2 }` → indented JSON; a string that holds JSON is indented too, any other string is kept. */
export function prettyValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^[[{]/.test(trimmed)) return value;
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

/**
 * The arguments as the row shows them: a sub-agent's task text, nothing for a skill call (its title says which) or
 * for no arguments (`{}`), else the arguments as indented JSON.
 */
export function inputText(call: ToolPart): string {
  if (isDelegateTool(call.name)) {
    const task = call.input && typeof call.input === "object" ? (call.input as { task?: unknown }).task : undefined;
    return typeof task === "string" ? task : "";
  }
  if (SERVER_TOOL_NAMES.includes(call.name)) return "";
  if (!call.input || (typeof call.input === "object" && Object.keys(call.input).length === 0)) return "";
  return prettyValue(call.input);
}

/**
 * The result as the row shows it: a done call's output (none for a sub-agent whose answer its nested run already
 * shows), a failed call's error without its `Error [code]:` prefix. A cancelled or declined call shows none: core's
 * sentence then speaks to the model ("do not call it again"), and the title already says what happened.
 */
export function resultText(call: ToolPart): string {
  if (call.state === "done") return delegateAnswer(call) ? "" : prettyValue(outputText(call.output));
  if (call.state === "error") return (call.error || outputText(call.output)).replace(/^Error(?: \[[a-z_]+\])?:\s*/, "");
  return "";
}

/** A result longer than this many characters, or lines, is clamped in its row until the person asks for all of it. */
export const LONG_RESULT = { chars: 600, lines: 12 } as const;

/** Whether the row clamps `text` behind "Show all". */
export const isLongResult = (text: string): boolean => text.length > LONG_RESULT.chars || text.split("\n").length > LONG_RESULT.lines;

/** The redactor's default token: what a masked value reads as in a call the chat shows (`configureRedaction`). */
export const REDACTED = "[REDACTED]";

/** What the row draws for a masked value instead of the token. */
export const MASK = "••••";

/** A piece of shown text: plain, or a masked value (drawn as `••••`, read as "hidden"). */
export interface TextSegment {
  /** The text itself (the token, for a masked value). */
  text: string;
  /** A masked value. */
  hidden: boolean;
}

/** `text` split around the redactor's token, so a masked value is drawn as dots and read as "hidden". */
export function maskedSegments(text: string): TextSegment[] {
  if (!text.includes(REDACTED)) return text ? [{ text, hidden: false }] : [];
  const out: TextSegment[] = [];
  text.split(REDACTED).forEach((piece, i) => {
    if (i > 0) out.push({ text: REDACTED, hidden: true });
    if (piece) out.push({ text: piece, hidden: false });
  });
  return out;
}

/** `text` as the person copies it: masked values as dots, like they are drawn. */
export const copyableText = (text: string): string => text.split(REDACTED).join(MASK);

/** One step of a sub-agent's run: one of its tool calls, or a reply's text. */
export type NestedStep = { kind: "tool"; part: ToolPart } | { kind: "text"; text: string; key: string };

/** A sub-agent's run as its row lists it: its tool calls and its non-empty replies, in order. */
export function nestedSteps(messages: readonly AgentMessage[]): NestedStep[] {
  return messages.flatMap((m) =>
    m.parts.flatMap((p, i): NestedStep[] => {
      if (p.type === "tool") return [{ kind: "tool", part: p }];
      if (p.type === "text" && p.text.trim()) return [{ kind: "text", text: p.text, key: `${m.id}:${i}` }];
      return [];
    }),
  );
}

/**
 * The call waiting for the person's confirmation in `parts`, searched depth first through sub-agents' runs (a call
 * parked inside a delegate is the one the person must answer), or undefined.
 */
export function findParked(parts: readonly AgentPart[] | undefined): ToolPart | undefined {
  for (const p of parts ?? []) {
    if (p.type !== "tool") continue;
    if (p.state === "awaiting-confirmation") return p;
    const inner = p.agent && findParked(p.agent.messages.flatMap((m) => m.parts));
    if (inner) return inner;
  }
  return undefined;
}

/** Whether `call`, or a call inside its sub-agent's run, waits for the person: the row then opens by itself. */
export const waitsForPerson = (call: ToolPart): boolean => !!findParked([call]);

/** The step a custom `ToolCard` gets: the call as `agent.invoke` reports it (already redacted). */
export const toStep = (p: ToolPart): WebAgentStep => ({
  id: p.id,
  tool: p.name,
  input: p.input,
  state: p.state,
  ...(p.output && { output: p.output }),
  ...(p.error !== undefined && { error: p.error }),
  ...(p.prompt !== undefined && { prompt: p.prompt }),
  ...(p.confirm && { confirm: true as const }),
  ...(p.agent && { agent: p.agent.id }),
});
