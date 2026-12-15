import { CONFIRM_ATTR, DECLINE_ATTR, UI_HOST_ATTR } from "@webmcp-agents/core";
import { cleanupFixtures, fixture, until } from "@webmcp-agents/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { ToolCallCard } from "../../src/chat/components/ToolCallCard";
import { ChatProvider, type ChatContextValue } from "../../src/chat/customize/context";
import { en } from "../../src/chat/customize/en";
import { createTranslator } from "../../src/chat/customize/translate";
import type { ChatComponents } from "../../src/chat/customize/types";
import type { ToolPart } from "../../src/chat/lib/tool-step";

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });
const call = (over: Partial<ToolPart> = {}): ToolPart => ({
  type: "tool",
  id: "c1",
  name: "add_to_cart",
  input: { qty: 2 },
  state: "done",
  ...over,
});
const chat = (components: Partial<ChatComponents> = {}): ChatContextValue => ({
  t: createTranslator({}, "en"),
  messages: en,
  locale: "en",
  dir: "ltr",
  classNames: {},
  styles: {},
  components,
  unstyled: false,
});
const q = (root: ParentNode, partName: string) => root.querySelector<HTMLElement>(`[data-wa-part="${partName}"]`);
/** The row's own trigger (not a nested row's). */
const trigger = (row: HTMLElement) => q(row, "toolTrigger")!;

describe("a tool call is a trace row (R-CHAT-13, design D15)", () => {
  afterEach(() => cleanupFixtures());

  it("running: says so in its title and data attributes, closed", async () => {
    const screen = await render(<ToolCallCard part={call({ state: "running", output: undefined })} />);
    const row = q(screen.container, "toolCard")!;
    expect(row.classList.contains("wa-chat__tool")).toBe(true);
    expect(row.dataset.state).toBe("running");
    expect(row.dataset.status).toBe("running");
    expect(q(row, "toolName")?.textContent).toBe("Running Add to cart");
    expect(trigger(row).getAttribute("aria-expanded")).toBe("false");
    // the old parts, in the trace's order (D15); `icon` is an svg's, not the row's
    const parts = [row, ...row.querySelectorAll<HTMLElement>("[data-wa-part]")].map((el) => el.dataset.waPart).filter((p) => p !== "icon");
    expect(parts).toEqual([
      "toolCard",
      "toolHead",
      "toolTrigger",
      "toolIcon",
      "toolName",
      "toolState",
      "toolDetail",
      "copyButton",
      "toolInput",
    ]);
  });

  it("done: says what ran, and opens to its arguments and its whole result", async () => {
    const screen = await render(<ToolCallCard part={call({ output: text("Added 2 mugs.") })} />);
    const row = q(screen.container, "toolCard")!;
    expect(row.dataset.status).toBe("done");
    expect(q(row, "toolName")?.textContent).toBe("Ran Add to cart");
    await userEvent.click(trigger(row));
    expect(trigger(row).getAttribute("aria-expanded")).toBe("true");
    expect(q(row, "toolInput")?.textContent).toBe('{\n  "qty": 2\n}');
    expect(q(row, "toolOutput")?.textContent).toBe("Added 2 mugs.");
    expect(row.querySelector(".wa-chat__tool-result")?.textContent).toBe("Added 2 mugs.");
  });

  it("failed: says it failed, and opening it shows the error text without its code", async () => {
    const screen = await render(<ToolCallCard part={call({ state: "error", error: "Error [failed]: Out of stock" })} />);
    const row = q(screen.container, "toolCard")!;
    expect(row.dataset.status).toBe("error");
    expect(q(row, "toolName")?.textContent).toBe("Add to cart failed");
    await userEvent.click(trigger(row));
    expect(q(row, "toolOutput")?.textContent).toBe("Out of stock");
    expect(q(row, "toolError")).not.toBeNull();
  });

  it("declined: says the person declined, and shows none of core's sentence for the model (UX T7)", async () => {
    const error =
      'Error [cancelled]: "place_order" was waiting for the user\'s confirmation; the user declined. Do not call it again unless they ask.';
    const screen = await render(<ToolCallCard part={call({ name: "place_order", input: {}, state: "cancelled", error })} />);
    const row = q(screen.container, "toolCard")!;
    expect(row.dataset.status).toBe("cancelled");
    expect(q(row, "toolName")?.textContent).toBe("You declined Place order");
    expect(row.textContent).not.toContain("Do not call it again");
  });

  it("a long result is clamped behind Show all, never cut with no way to read the rest (UX T5)", async () => {
    const long = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n");
    // inside a `.wa-chat` root: the clamp is a utility, and the chat's utilities apply only there
    const screen = await render(
      <div className="wa-chat">
        <ToolCallCard part={call({ output: text(long) })} />
      </div>,
    );
    const row = q(screen.container, "toolCard")!;
    await userEvent.click(trigger(row));
    const output = q(row, "toolOutput")!;
    expect(output.textContent).toBe(long);
    const clamped = output.getBoundingClientRect().height;
    expect(output.scrollHeight).toBeGreaterThan(clamped);
    const more = [...row.querySelectorAll("button")].find((b) => b.textContent === "Show all")!;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(more);
    expect(more.textContent).toBe("Show less");
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(output.getBoundingClientRect().height).toBeGreaterThan(clamped);
  });

  it("draws a masked value as dots read as hidden, never the token (UX T8)", async () => {
    const screen = await render(<ToolCallCard part={call({ name: "pay", input: { cardNumber: "[REDACTED]" }, output: text("Paid.") })} />);
    const input = q(screen.container, "toolInput")!;
    expect(input.textContent).not.toContain("[REDACTED]");
    expect(input.textContent).toContain("••••hidden");
    expect(input.querySelector('[aria-hidden="true"]')?.textContent).toBe("••••");
  });

  it("components.ToolResult replaces the result, with the text, failed and long", async () => {
    const seen: { text: string; failed: boolean; long: boolean }[] = [];
    // biome-ignore lint/correctness/noComponentHookFactories: a test's own part, passed as a prop
    const ToolResult: ChatComponents["ToolResult"] = ({ partProps, text, failed, long }) => {
      seen.push({ text, failed, long });
      return (
        <output {...partProps} className="mine">
          {text}
        </output>
      );
    };
    const screen = await render(
      <ChatProvider value={chat({ ToolResult })}>
        <ToolCallCard part={call({ state: "error", error: "Error [failed]: Out of stock" })} />
      </ChatProvider>,
    );
    expect(screen.container.querySelector(".mine")?.getAttribute("data-wa-part")).toBe("toolOutput");
    expect(seen.at(-1)).toEqual({ text: "Out of stock", failed: true, long: false });
  });
});

describe("a parked confirmation inside its row (R-PRIM-4, design D17)", () => {
  const parked = call({
    name: "place_order",
    input: {},
    state: "awaiting-confirmation",
    confirm: true,
    prompt: 'Click "Place order" to confirm',
  });

  it("is open by default: the question, Show on page, then Confirm and Decline as native buttons with core's markers", async () => {
    const screen = await render(<ToolCallCard part={parked} />);
    const row = q(screen.container, "toolCard")!;
    expect(row.dataset.status).toBe("awaiting");
    expect(trigger(row).getAttribute("aria-expanded")).toBe("true");
    expect(q(row, "toolName")?.textContent).toBe("Place order is waiting for you to confirm");
    const prompt = q(row, "toolPrompt")!;
    expect([...prompt.querySelectorAll("[data-wa-part]")].map((el) => el.getAttribute("data-wa-part"))).toEqual([
      "toolPromptText",
      "showOnPage",
      "toolActions",
      "toolConfirm",
      "toolDecline",
    ]);
    const confirm = q(row, "toolConfirm") as HTMLButtonElement;
    const decline = q(row, "toolDecline") as HTMLButtonElement;
    expect(confirm.tagName).toBe("BUTTON");
    expect(confirm.type).toBe("button");
    expect(confirm.getAttribute(CONFIRM_ATTR)).toBe("place_order");
    expect(decline.getAttribute(DECLINE_ATTR)).toBe("place_order");
    expect(confirm.getAttribute("aria-describedby")).toBe(q(row, "toolPromptText")!.id);
  });

  it("after Confirm or Decline is answered, focus moves to the row's header, never to <body> (UX T1)", async () => {
    const screen = await render(<ToolCallCard part={parked} />);
    (q(screen.container, "toolConfirm") as HTMLButtonElement).focus();
    await screen.rerender(<ToolCallCard part={{ ...parked, state: "done", output: text("Order placed."), confirm: undefined }} />);
    await until(() => document.activeElement?.getAttribute("data-wa-part") === "toolTrigger", 2000, "focus on the row");
    expect(q(screen.container, "toolName")?.textContent).toBe("Ran Place order");
    // answered, the row closes again: only a waiting row is open by default
    expect(trigger(q(screen.container, "toolCard")!).getAttribute("aria-expanded")).toBe("false");
  });

  it("Show on page scrolls to the control the cursor marked, ignoring library UI, else to the tool's element (UX T3)", async () => {
    const page = fixture(
      `<div ${UI_HOST_ATTR}><button type="button" data-agent-active>Chat</button></div><button type="button" data-agent-active>Place order</button>`,
    );
    const [inUi, control] = [...page.querySelectorAll("button")];
    const scrolled = vi.fn();
    const ignored = vi.fn();
    control!.scrollIntoView = scrolled;
    inUi!.scrollIntoView = ignored;
    const screen = await render(<ToolCallCard part={parked} />);
    await userEvent.click(q(screen.container, "showOnPage")!);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(ignored).not.toHaveBeenCalled();
    control!.removeAttribute("data-agent-active");

    const form = fixture('<form toolname="place_order"><button type="submit">Send</button></form>').querySelector("form")!;
    const byName = vi.fn();
    form.scrollIntoView = byName;
    await userEvent.click(q(screen.container, "showOnPage")!);
    expect(byName).toHaveBeenCalledTimes(1);
  });
});

describe("a sub-agent's run is a nested trace", () => {
  const nested = call({ id: "p1", name: "pay", input: {}, state: "done", output: text("Paid.") });
  const delegate = (inner: ToolPart, state: ToolPart["state"] = "done"): ToolPart =>
    call({
      id: "d1",
      name: "delegate_to_checkout",
      input: { task: "Pay for the cart" },
      state,
      agent: {
        id: "checkout",
        messages: [
          { id: "u", role: "user", parts: [{ type: "text", text: "Pay for the cart" }] },
          { id: "a", role: "assistant", parts: [inner, { type: "text", text: "Paid for you." }] },
        ],
      },
    });

  it("lists the sub-agent's own steps inside its row", async () => {
    const screen = await render(<ToolCallCard part={delegate(nested)} />);
    const row = q(screen.container, "toolCard")!;
    expect(row.dataset.agent).toBe("true");
    expect(q(row, "toolName")?.textContent).toBe("The Checkout agent finished");
    const run = q(row, "subagent")!;
    expect(row.contains(run)).toBe(true);
    const inner = q(run, "toolCard")!;
    expect(inner.dataset.status).toBe("done");
    expect(q(inner, "toolName")?.textContent).toBe("Ran Pay");
    expect(run.textContent).toContain("Paid for you.");
    // the agent's answer shows once, in its run: no result block repeats it
    expect([...row.querySelectorAll('[data-wa-part="toolOutput"]')].every((el) => inner.contains(el))).toBe(true);
  });

  it("opens by itself while a call inside the run waits for the person", async () => {
    const waiting = { ...nested, state: "awaiting-confirmation" as const, confirm: true as const, output: undefined };
    const screen = await render(<ToolCallCard part={delegate(waiting, "running")} />);
    const row = q(screen.container, "toolCard")!;
    expect(trigger(row).getAttribute("aria-expanded")).toBe("true");
    expect(q(row, "toolConfirm")?.getAttribute(CONFIRM_ATTR)).toBe("pay");
  });
});
