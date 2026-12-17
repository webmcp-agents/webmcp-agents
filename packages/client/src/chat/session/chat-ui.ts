/**
 * The session's side of the UI catalog (D12): a catalog component as a chat-answered tool, the result an answer
 * becomes, and one call of a component as a chat renders it (`ChatUICall`).
 *
 * This is all the main entry knows of the catalog: it calls a component's own `parse`, `asks` and `render`, and never
 * imports a component (they live in `@webmcp-agents/client/ui`, R-UI-1). Pure apart from `toolError`.
 */
import { toolError } from "@webmcp-agents/core";
import { LIMITS } from "@webmcp-agents/core/internal";
import type { AgentPart, ToolDescriptor, ToolOutput } from "@webmcp-agents/core/internal";
import type {
  ChatAnswerOutcome,
  ChatCatalog,
  ChatCatalogInput,
  ChatComponent,
  ChatComponentResult,
  ChatComponentState,
  ChatInputCheck,
  ChatUICall,
} from "../ui/types";
import type { ChatTool, ChatToolRegistry } from "./chat-tools";

type ToolPart = Extract<AgentPart, { type: "tool" }>;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** What the model reads for each outcome (English: the model's language, not the page's). */
const OUTCOME_TEXT: Record<ChatAnswerOutcome | "shown", string> = {
  accept: "The user answered.",
  decline: "The user declined.",
  cancel: "The user did not answer: they wrote a message or stopped instead. Read their message; ask again only if it still matters.",
  shown: "Shown to the user.",
};

/**
 * The result a call answers (D12): readable text plus `{ outcome, value | values }` in `structuredContent`. A plain
 * object goes as `values` (a form), anything else as `value`. Over `LIMITS.structuredContentBytes` the data is cut
 * (`truncated: true`) and the text says so.
 */
export function answerOutput(outcome: ChatAnswerOutcome | "shown", value?: unknown): ToolOutput {
  const data: ChatComponentResult = { outcome };
  if (outcome === "accept" && value !== undefined) {
    if (isRecord(value)) data.values = value;
    else data.value = value;
  }
  const answer = data.values ?? data.value;
  let json = answer === undefined ? "" : JSON.stringify(answer);
  let structured: ChatComponentResult = data;
  if (JSON.stringify(data).length > LIMITS.structuredContentBytes) {
    structured = { outcome, truncated: true };
    json = `${json.slice(0, LIMITS.structuredContentBytes - 200)}…(truncated)`;
  }
  const text = json ? `${OUTCOME_TEXT[outcome]} Answer: ${json}` : OUTCOME_TEXT[outcome];
  return { content: [{ type: "text", text }], structuredContent: { ...structured } };
}

/**
 * What a question waiting in the chat answers when the person said their answer out loud in voice mode instead of
 * clicking it: their words, for the model to take as the answer. The card shows as dismissed (`outcome: "cancel"`).
 * Without it the call waited for ever, and the hosted model never got another tool's follow-up (it asks once every
 * call of its reply has a result).
 */
export function spokenAnswerOutput(words: string): ToolOutput {
  const kept = words.length > 500 ? `${words.slice(0, 500)}…` : words;
  const said = JSON.stringify(kept);
  return {
    content: [{ type: "text", text: `The user answered out loud instead of in the chat: ${said}. Take that as their answer.` }],
    // `spoken`: the person's words, which the card shows as the answer; their own turn already asked the model for a
    // reply, so a hosted engine asks for no follow-up
    structuredContent: { outcome: "cancel", spoken: kept },
  };
}

/**
 * A component as a tool the chat answers: its input is checked (`Error [invalid_input]: …` when wrong, nothing
 * renders), then a component that asks waits for the person (no timeout; cancelled → `outcome: "cancel"`), and one
 * that asks nothing answers "shown" at once. Not reserved: a page tool with the same name wins (D3, R-UI-7).
 */
export function catalogTool(component: ChatComponent<any, any>): ChatTool {
  return {
    name: component.id,
    description: component.description,
    inputSchema: component.inputSchema as Record<string, unknown>,
    async call(call, ctx) {
      const checked = await component.parse(call.input);
      if (!checked.ok) return toolError("invalid_input", `${component.id}: ${checked.error}`);
      if (!component.asks(checked.value)) return answerOutput("shown");
      return ctx.waitForAnswer({ cancelled: answerOutput("cancel") });
    },
  };
}

/**
 * `ui` as a list. An object of components by name (`{ askChoice, showCard }`, `{ ...catalog, showSeatMap }`) gives
 * its components in the order written, each once: spreading the built-in catalog in brings every component under
 * its index and again under its name.
 */
export function toCatalog(ui: ChatCatalogInput | undefined): ChatCatalog | undefined {
  if (!ui || Array.isArray(ui)) return ui as ChatCatalog | undefined;
  if (typeof ui !== "object") return undefined;
  const found = new Set<ChatCatalog[number]>();
  for (const value of Object.values(ui)) {
    if (value && typeof value === "object" && typeof value.id === "string" && typeof value.render === "function") found.add(value);
  }
  return [...found];
}

/** Register every component of `catalog` in `registry`; returns the removal of all of them. Throws on a repeated id. */
export function registerCatalog(registry: ChatToolRegistry, catalog: ChatCatalog): () => void {
  const removals: (() => void)[] = [];
  try {
    for (const component of catalog) removals.push(registry.register(catalogTool(component)));
  } catch (err) {
    for (const remove of removals) remove();
    throw err;
  }
  return () => {
    for (const remove of removals) remove();
  };
}

/** The result a done call carries, when it is a catalog answer. */
function resultOf(output: ToolOutput | undefined): ChatComponentResult | undefined {
  const data = output?.structuredContent;
  const outcome = data?.outcome;
  if (outcome !== "accept" && outcome !== "decline" && outcome !== "cancel" && outcome !== "shown") return undefined;
  return data as unknown as ChatComponentResult;
}

/** A component's full check of one input (`parse`: the schema subset, then `validate`), kept per input object. */
const parsed = new WeakMap<ChatComponent<any, any>, WeakMap<object, ChatInputCheck<unknown> | "async">>();

/**
 * The same validation the call runs (`parse`), synchronously: the check, or `"async"` when the component's validator
 * answers with a promise (the call itself is then the one to wait for).
 */
function parseNow(component: ChatComponent<any, any>, input: unknown): ChatInputCheck<unknown> | "async" {
  const key = input !== null && typeof input === "object" ? input : undefined;
  let byInput = parsed.get(component);
  const cached = key && byInput?.get(key);
  if (cached) return cached;
  let result: ReturnType<typeof component.parse>;
  try {
    result = component.parse(input);
  } catch (err) {
    result = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  const value = result instanceof Promise ? "async" : result;
  if (result instanceof Promise) result.catch(() => {}); // the call reports a failure; this copy is only for rendering
  if (key) {
    if (!byInput) {
      byInput = new WeakMap();
      parsed.set(component, byInput);
    }
    byInput.set(key, value);
  }
  return value;
}

/**
 * One catalog call as a chat renders it, or `undefined` when `part` is not one: its name is not in `catalog`, a page
 * tool has that name now (the page's tool answered it), it failed (the tool card shows the error), or its input has
 * not passed the validation the call uses (the schema subset and the component's `validate`; with an async
 * validator, nothing renders before the call itself has validated it, R-UI-5). An asking call is `pending`, its
 * controls inert, until the call really waits (`awaiting-answer`); `answer` does nothing before (R-UI-3).
 */
export function uiCallOf(
  part: ToolPart,
  catalog: ChatCatalog | undefined,
  pageTools: readonly ToolDescriptor[],
  answer: (callId: string, output: ToolOutput) => boolean,
): ChatUICall | undefined {
  const component = catalog?.find((c) => c.id === part.name);
  if (!component || part.state === "error" || pageTools.some((t) => t.name === part.name)) return undefined;
  // past validation: the call validated the input before it could wait or answer (a failure would be `error`)
  const validatedByCall = part.state === "awaiting-answer" || part.state === "done";
  let checked = parseNow(component, part.input);
  if (checked === "async") {
    if (!validatedByCall) return undefined;
    checked = component.check(part.input);
  }
  if (!checked.ok) return undefined;
  const asks = component.asks(checked.value);
  const result = part.state === "done" ? resultOf(part.output) : undefined;
  let state: ChatComponentState;
  if (part.state === "awaiting-answer") state = asks ? "waiting" : "shown";
  else if (part.state === "running" || part.state === "awaiting-confirmation") state = asks ? "pending" : "shown";
  else if (part.state === "cancelled") state = asks ? "dismissed" : "shown";
  else if (!result || result.outcome === "shown") state = "shown";
  else state = result.outcome === "cancel" && !result.spoken ? "dismissed" : "answered";
  return {
    id: part.id,
    name: part.name,
    component,
    input: checked.value,
    asks,
    state,
    result,
    answer: (outcome, value) => {
      if (part.state !== "awaiting-answer") return;
      answer(part.id, answerOutput(outcome, value));
    },
  };
}
