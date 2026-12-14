import { CONFIRM_ATTR, DECLINE_ATTR, defineWebTool, installAgentVisuals, registerWebTool } from "@webmcp-agents/core";
import { echoForm, fixture, modelContext, resultText, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter } from "../../src/testing";
import { afterEach, beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { toolLabel } from "../../src/chat/components/ToolCallCard";
import type { ChatComponents } from "../../src/chat/customize/types";
import { ar } from "../../src/chat/locales/ar";
import type { ToolOutput } from "@webmcp-agents/core/internal";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The tools this file registered: unregistered after each test, so a failing one leaves none behind. */
const registered = new Set<() => void>();
/** The card's accessible name for `verb` on `name` (its label reads the unique id as words). */
const label = (verb: string, name: string) => `${verb} ${toolLabel(name)}: Click "Place order" to confirm`;

/**
 * A confirm-gated `place_order` on a page button, the agent cursor, and an adapter that calls it once and hands the
 * output back to the test. The page button's own click handler counts in `counts.page`.
 */
function placeOrder() {
  const name = uniqueName("place_order");
  const page = fixture('<button type="button">Place order</button>').querySelector("button") as HTMLButtonElement;
  const counts = { page: 0, executed: 0 };
  page.addEventListener("click", () => counts.page++);
  const unregister = registerWebTool(
    defineWebTool({
      id: name,
      title: "Place order",
      description: "Place the order. Waits for the person's confirmation.",
      requireConfirmation: true,
      execute: () => {
        counts.executed++;
        return "Order placed.";
      },
    }),
  );
  const off = (): void => {
    registered.delete(off);
    unregister();
  };
  registered.add(off);
  let output: ToolOutput | undefined;
  const adapter = mockAdapter(async function* (req) {
    yield { type: "message-start", messageId: "a1" };
    yield { type: "tool-call", messageId: "a1", id: "c1", name, input: {} };
    output = await req.callTool({ id: "c1", name, input: {} });
    yield { type: "tool-result", id: "c1", output };
    yield { type: "finish", reason: "stop" };
  });
  return { name, page, counts, off, adapter, output: () => output };
}

/** Send a message and wait for the card to offer Confirm for `name`. */
async function parked(name: string): Promise<void> {
  await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "order it{Enter}");
  await until(() => q(".wa-chat__tool")?.dataset.status === "awaiting", 5000, "awaiting card");
  await until(() => !!q(`[${CONFIRM_ATTR}="${name}"]`), 3000, "the Confirm button");
}

describe("Confirm and Decline on a parked tool's card", () => {
  let visuals: ReturnType<typeof installAgentVisuals>;
  beforeAll(() => modelContext());
  afterEach(() => {
    for (const off of [...registered]) off();
    visuals?.destroy();
    sessionStorage.clear();
  });

  test("Confirm in the chat runs the tool once and the page control's handler never runs", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, counts, off, adapter, output } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await parked(name);
    const confirm = q<HTMLButtonElement>(`[${CONFIRM_ATTR}="${name}"]`)!;
    const decline = q<HTMLButtonElement>(`[${DECLINE_ATTR}="${name}"]`)!;
    expect(confirm.textContent).toBe("Confirm");
    expect(decline.textContent).toBe("Decline");
    expect(confirm.getAttribute("aria-label")).toBe(label("Confirm", name));
    expect(decline.getAttribute("aria-label")).toBe(label("Decline", name));
    expect(confirm.dataset.waPart).toBe("toolConfirm");
    expect(decline.dataset.waPart).toBe("toolDecline");
    // reading order: the prompt, Show me, Confirm, Decline
    const order = [...q(".wa-chat__confirm")!.querySelectorAll("p, button")].map((el) => el.getAttribute("data-wa-part"));
    expect(order).toEqual(["toolPromptText", "showOnPage", "toolConfirm", "toolDecline"]);

    await user.confirmInChat(name);
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 5000, "done card");
    expect(q(".wa-chat__tool-result")?.textContent).toBe("Order placed.");
    expect(counts.executed).toBe(1);
    expect(counts.page).toBe(0);
    expect(resultText(output()!)).toBe("Order placed.");
    expect(q(`[${CONFIRM_ATTR}]`)).toBeNull();
    await screen.unmount();
    off();
  });

  test("Decline in the chat answers cancelled, shows the card cancelled, and never runs the tool", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, counts, off, adapter, output } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await parked(name);
    await user.declineInChat(name);
    await until(() => q(".wa-chat__tool")?.dataset.status === "cancelled", 5000, "cancelled card");
    expect(counts.executed).toBe(0);
    expect(counts.page).toBe(0);
    expect(resultText(output()!)).toMatch(
      new RegExp(`^Error \\[cancelled\\]: "${name}" was waiting for the user's confirmation; the user declined`),
    );
    await until(() => !document.querySelector(".agent-cursor.is-waiting"), 2000, "the cursor left the control");
    await screen.unmount();
    off();
  });

  test("Enter on the focused Confirm runs the tool once (a keyboard press is the person's own)", async () => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, counts, off, adapter } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await parked(name);
    const confirm = q<HTMLButtonElement>(`[${CONFIRM_ATTR}="${name}"]`)!;
    expect(confirm.tagName).toBe("BUTTON");
    confirm.focus();
    await userEvent.keyboard("{Enter}");
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 5000, "done card");
    expect(counts.executed).toBe(1);
    expect(counts.page).toBe(0);
    // answered, the button is gone and focus is on the row's header, not on <body> (UX T1)
    await until(() => document.activeElement?.getAttribute("data-wa-part") === "toolTrigger", 2000, "focus on the row");
    await screen.unmount();
    off();
  });

  test("a script's click on the card's Confirm or Decline does nothing", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, counts, off, adapter } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await parked(name);
    q<HTMLButtonElement>(`[${CONFIRM_ATTR}="${name}"]`)!.click();
    q<HTMLButtonElement>(`[${DECLINE_ATTR}="${name}"]`)!.click();
    await sleep(300);
    expect(q(".wa-chat__tool")?.dataset.status).toBe("awaiting");
    expect(counts.executed).toBe(0);
    await user.declineInChat(name); // end the call
    await until(() => q(".wa-chat__tool")?.dataset.status === "cancelled", 5000, "cancelled card");
    await screen.unmount();
    off();
  });

  test("Confirm on the page still works, and the card's buttons go away", async () => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, page, counts, off, adapter } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await parked(name);
    await userEvent.click(page);
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 5000, "done card");
    expect(counts.executed).toBe(1);
    expect(q(`[${CONFIRM_ATTR}]`)).toBeNull();
    expect(q(`[${DECLINE_ATTR}]`)).toBeNull();
    await screen.unmount();
    off();
  });

  test("the wait is announced once, politely", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, off, adapter } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    const announcer = q('[data-wa-part="announcer"]')!;
    expect(announcer.getAttribute("aria-live")).toBe("polite");
    const said: string[] = [];
    const watch = new MutationObserver(() => {
      const text = announcer.textContent ?? "";
      if (text && said.at(-1) !== text) said.push(text);
    });
    watch.observe(announcer, { subtree: true, childList: true, characterData: true });
    await parked(name);
    await sleep(500); // the cursor's moves and re-renders while parked do not repeat it
    watch.disconnect();
    expect(said).toEqual([`Waiting for you: ${toolLabel(name)}. Confirm or decline here or on the page.`]);
    await user.confirmInChat(name);
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 5000, "done card");
    await screen.unmount();
    off();
  });

  test("in Arabic the buttons read in Arabic and follow the reading direction", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, off, adapter } = placeOrder();
    const screen = await render(<AgentChat llm={adapter} messages={ar} locale="ar" defaultOpen storageKey={false} />);
    await parked(name);
    const confirm = q<HTMLButtonElement>(`[${CONFIRM_ATTR}="${name}"]`)!;
    const decline = q<HTMLButtonElement>(`[${DECLINE_ATTR}="${name}"]`)!;
    expect(confirm.textContent).toBe("تأكيد");
    expect(decline.textContent).toBe("رفض");
    expect(getComputedStyle(confirm).direction).toBe("rtl");
    // right to left: Confirm, first in reading order, sits to the right of Decline
    expect(confirm.getBoundingClientRect().left).toBeGreaterThan(decline.getBoundingClientRect().left);
    await user.declineInChat(name);
    await until(() => q(".wa-chat__tool")?.dataset.status === "cancelled", 5000, "cancelled card");
    await screen.unmount();
    off();
  });

  test("a wait that is not a confirmation shows its prompt without Confirm or Decline", async () => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const name = uniqueName("confirm_echo");
    const form = echoForm(name, { autosubmit: false });
    await sleep(20);
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "tool-call", messageId: "a1", id: "c1", name, input: { word: "yes" } };
      const output = await req.callTool({ id: "c1", name, input: { word: "yes" } });
      yield { type: "tool-result", id: "c1", output };
      yield { type: "finish", reason: "stop" };
    });
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "go{Enter}");
    await until(() => q(".wa-chat__tool")?.dataset.status === "awaiting", 5000, "awaiting card");
    expect(q(".wa-chat__confirm")?.textContent).toContain("Send it");
    expect(q(`[${CONFIRM_ATTR}]`)).toBeNull();
    expect(q(`[${DECLINE_ATTR}]`)).toBeNull();
    expect(q('[data-wa-part="announcer"]')?.textContent).toBe(`Waiting for you: ${toolLabel(name)}. Confirm on the page to continue.`);
    await until(() => !!form.querySelector("[data-tool-submit-active]"), 3000, "paused submit");
    await userEvent.click(form.querySelector("button")!);
    await until(() => q(".wa-chat__tool")?.dataset.status === "done", 3000, "done card");
    await screen.unmount();
  });

  test("a custom ToolCard that spreads confirmProps and declineProps works the same, and the call is committed", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const { name, counts, off, adapter } = placeOrder();
    // biome-ignore lint/correctness/noComponentHookFactories: a test's own ToolCard, defined once per test and passed as a prop
    const ToolCard: ChatComponents["ToolCard"] = ({ partProps, call, part, confirmProps, declineProps }) => (
      <div {...partProps} data-committed={part.committed ? "" : undefined}>
        <span className="my-name">{call.tool}</span>
        {confirmProps && declineProps && (
          <>
            <button {...confirmProps} className="my-yes">
              Yes
            </button>
            <button {...declineProps} className="my-no">
              No
            </button>
          </>
        )}
      </div>
    );
    const screen = await render(<AgentChat llm={adapter} defaultOpen storageKey={false} components={{ ToolCard }} />);
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "order it{Enter}");
    await until(() => !!q(".my-yes"), 5000, "the custom Confirm");
    expect(q(".my-yes")?.getAttribute(CONFIRM_ATTR)).toBe(name);
    expect(q(".my-no")?.getAttribute(DECLINE_ATTR)).toBe(name);
    expect(q(".my-yes")?.getAttribute("aria-label")).toBe(label("Confirm", name));
    // a scripted click on the custom button does nothing either
    q<HTMLButtonElement>(".my-yes")!.click();
    await sleep(200);
    expect(counts.executed).toBe(0);
    await user.confirmInChat(name);
    await until(() => q(".wa-chat__tool")?.hasAttribute("data-committed") ?? false, 5000, "the committed card");
    expect(counts.executed).toBe(1);
    expect(counts.page).toBe(0);
    expect(q(".my-yes")).toBeNull();
    await screen.unmount();
    off();
  });
});
