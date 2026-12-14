import { CONFIRM_ATTR, defineWebTool, installAgentVisuals, registerWebTool } from "@webmcp-agents/core";
import { fixture, modelContext, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";
import { afterEach, beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { CHAT_PARTS } from "../../src/chat/customize/parts";

/**
 * R-CHAT-10: a page that passes none of the new props (`textSelection`, `ui`, `transcriber`, `speaker`, `voice`) gets
 * the v0.6.0 chat, apart from Confirm and Decline on a parked tool's card.
 *
 * `V060_PARTS` is `CHAT_PARTS` as released, copied from git, not from memory:
 * `git show @webmcp-agents/chat@0.6.0:packages/chat/src/customize/parts.ts`.
 */
const V060_PARTS = [
  "root",
  "launcher",
  "panel",
  "header",
  "title",
  "close",
  "newChat",
  "adapterSwitcher",
  "modelPicker",
  "modelOption",
  "messages",
  "message",
  "bubble",
  "text",
  "reasoning",
  "toolCard",
  "toolName",
  "toolState",
  "toolInput",
  "toolOutput",
  "toolPrompt",
  "subagent",
  "suggestions",
  "suggestion",
  "composer",
  "input",
  "send",
  "stop",
  "downloadCard",
  "progress",
  "error",
  "empty",
  "resizer",
  "status",
  "working",
  "restore",
  "restoreConfirm",
  "restoreCancel",
  "adapterOption",
  "adapterDot",
  "modelLabel",
  "modelSelect",
  "modelMeta",
  "emptyTitle",
  "emptyHint",
  "suggestionItem",
  "scroll",
  "messageBody",
  "workingDot",
  "workingLabel",
  "jumpToLatest",
  "restoreAsk",
  "restoreActions",
  "restored",
  "toolHead",
  "toolPromptText",
  "showOnPage",
  "downloadTitle",
  "downloadText",
  "downloadMeta",
  "downloadActions",
  "downloadButton",
  "progressBar",
  "errorText",
  "errorDetail",
  "retry",
  "field",
  "announcer",
  "icon",
] as const;

/** The only parts a v0.6.0 page may newly see: the row with Confirm and Decline on a parked tool's card. */
const CONFIRM_PARTS = ["toolActions", "toolConfirm", "toolDecline"] as const;

/**
 * The trace's own elements (design D15: same names, new structure): a tool row's trigger, icon and details, a code
 * block's copy button, a failed result's frame, a sub-agent's list of steps. New elements of parts a v0.6.0 page had,
 * never a new feature.
 */
const TRACE_PARTS = ["toolTrigger", "toolIcon", "toolDetail", "copyButton", "toolError", "subagentSteps"] as const;

/**
 * The empty full-viewport layer after the panel that tooltips and popovers render into: structure, never a feature
 * (it holds nothing until an overlay opens, and lets every pointer event through).
 */
const LAYER_PARTS = ["overlays"] as const;

const ALLOWED = new Set<string>([...V060_PARTS, ...CONFIRM_PARTS, ...TRACE_PARTS, ...LAYER_PARTS]);
const isConfirmPart = (p: string) => (CONFIRM_PARTS as readonly string[]).includes(p);

/** Every `data-wa-part` on the page, in document order. */
const partsIn = (root: ParentNode = document): string[] =>
  [...root.querySelectorAll("[data-wa-part]")].map((el) => el.getAttribute("data-wa-part") ?? "");

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);

/** Parts outside v0.6.0's list plus the confirm row; empty when the page renders only what it rendered before. */
const unexpected = (parts: readonly string[]) => [...new Set(parts.filter((p) => !ALLOWED.has(p)))];

/**
 * A confirm-gated `place_order` on a page button, and an adapter that says a sentence, calls it once and finishes.
 * The same shape as `confirm-in-chat.browser.test.tsx`.
 */
function placeOrder() {
  const name = uniqueName("place_order");
  fixture('<button type="button">Place order</button>');
  const off = registerWebTool(
    defineWebTool({
      id: name,
      title: "Place order",
      description: "Place the order. Waits for the person's confirmation.",
      requireConfirmation: true,
      execute: () => "Order placed.",
    }),
  );
  const adapter = mockAdapter(async function* (req) {
    yield { type: "message-start", messageId: "a1" };
    yield { type: "text-delta", messageId: "a1", delta: "Placing your order." };
    yield { type: "tool-call", messageId: "a1", id: "c1", name, input: {} };
    const output = await req.callTool({ id: "c1", name, input: {} });
    yield { type: "tool-result", id: "c1", output };
    yield { type: "finish", reason: "stop" };
  });
  return { name, off, adapter };
}

describe("a v0.6.0 page that upgrades without changing its code (R-CHAT-10)", () => {
  let visuals: ReturnType<typeof installAgentVisuals> | undefined;
  beforeAll(() => modelContext());
  afterEach(() => {
    visuals?.destroy();
    visuals = undefined;
    sessionStorage.clear();
  });

  test("CHAT_PARTS still names every v0.6.0 part, in the same order", () => {
    const current: readonly string[] = CHAT_PARTS;
    for (const p of V060_PARTS) expect(current, `CHAT_PARTS lost "${p}"`).toContain(p);
    expect(current.filter((p) => (V060_PARTS as readonly string[]).includes(p))).toEqual([...V060_PARTS]);
  });

  test("closed, open and empty, the chat renders only v0.6.0 parts, and the composer's in v0.6.0's order", async () => {
    const { off, adapter } = placeOrder();
    const closed = await render(<AgentChat llm={adapter} storageKey={false} />);
    await until(() => !!host(), 3000, "the chat");
    expect(unexpected(partsIn())).toEqual([]);
    await closed.unmount();

    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await until(() => !!q("textarea"), 3000, "the composer");
    const parts = partsIn();
    expect(unexpected(parts)).toEqual([]);
    expect(parts.some(isConfirmPart)).toBe(false);
    // v0.6.0's Composer: the form, the field, the box, then Send (with its icon); no microphone, no quote chips.
    const composer = q('[data-wa-part="composer"]')!;
    expect([composer.getAttribute("data-wa-part"), ...partsIn(composer)]).toEqual(["composer", "field", "input", "send", "icon"]);
    await screen.unmount();
    off();
  });

  test("a parked tool's row adds only Confirm and Decline (and the trace's own elements), in the trace's order", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, off, adapter } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "order it{Enter}");
    await until(() => q(".wa-chat__tool")?.dataset.status === "awaiting", 5000, "awaiting card");
    await until(() => !!q(`[${CONFIRM_ATTR}="${name}"]`), 3000, "the Confirm button");

    const parts = partsIn();
    expect(unexpected(parts)).toEqual([]);

    // Confirm and Decline live in the parked card, nowhere else.
    const card = q('[data-wa-part="toolCard"]')!;
    const inCard = partsIn(card).filter(isConfirmPart);
    expect(parts.filter(isConfirmPart)).toEqual(inCard);
    expect(inCard).toEqual([...CONFIRM_PARTS]);

    // The row in the trace's order (D15): its head (trigger, icon, title, state), then its details: the question,
    // "Show on page", then the confirm row. The call has no arguments, so no input block.
    const cardParts = ["toolCard", ...partsIn(card)].filter((p) => p !== "icon");
    const traceCard = [
      "toolCard",
      "toolHead",
      "toolTrigger",
      "toolIcon",
      "toolName",
      "toolState",
      "toolDetail",
      "toolPrompt",
      "toolPromptText",
      "showOnPage",
    ];
    expect(cardParts).toEqual([...traceCard, ...CONFIRM_PARTS]);

    // Answered, the card is a v0.6.0 card again: the row goes with the wait.
    await user.confirmInChat(name);
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 5000, "done card");
    const after = partsIn();
    expect(unexpected(after)).toEqual([]);
    expect(after.some(isConfirmPart)).toBe(false);
    expect(q(".wa-chat__tool-result")?.textContent).toBe("Order placed.");

    await screen.unmount();
    off();
  });
});
