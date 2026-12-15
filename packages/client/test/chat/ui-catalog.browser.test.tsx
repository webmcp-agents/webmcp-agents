/**
 * The UI catalog in `<AgentChat>` (R-UI-1 to R-UI-11): what is offered, each built-in component, answers as the tool's
 * result, a question that never locks the chat (send and Stop cancel it, D13), restore and reload (R-UI-6), an app's
 * own component, and the text-and-safe-links rule.
 */
import { defineWebTool, registerWebTool } from "@webmcp-agents/core";
import { modelContext, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { type MockAdapter, mockAdapter, text, toolCall } from "../../src/testing";
import { afterEach, beforeAll, describe, expect, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { AgentChat } from "../../src/chat/components/AgentChat";
import type { AgentMessage, AgentPart, AgentStreamPart, ToolDescriptor, ToolOutput } from "@webmcp-agents/core/internal";
import { askChoice, askConfirmation, askForm, catalog, defineChatComponent, showCard, showList, showTable } from "../../src/chat/ui";

type ToolPart = Extract<AgentPart, { type: "tool" }>;

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);
const component = (id: string) => q(`[data-wa-part="uiComponent"][data-component="${id}"]`);
const names = (tools: readonly ToolDescriptor[]) => tools.map((t) => t.name);
/** An option's or a yes/no field's label: React Aria keeps the input itself visually hidden, out of hit testing. */
const labelOf = (root: Element, selector: string) => root.querySelector(selector)!.closest("label")!;

/** The tool parts of a request's messages (what the model reads), by call id. */
const toolPart = (messages: readonly AgentMessage[], id: string): ToolPart | undefined =>
  messages.flatMap((m) => m.parts).find((p): p is ToolPart => p.type === "tool" && p.id === id);

/**
 * What each call answered, by call id: the `tool-result` the model reads on its next step. `mockAdapter` plays all of a
 * run's steps inside one `run()` (one request per run; the cloud adapter makes one per step), so a test reads the
 * answer from the run's stream, not from a second request.
 */
const results = new Map<string, { state: "done" | "error"; output: ToolOutput; error?: string }>();

/** The adapter, its runs' `tool-result` parts recorded in `results`. */
function track(adapter: MockAdapter): MockAdapter {
  const play = adapter.run.getMockImplementation()!;
  async function* tap(parts: AsyncIterable<AgentStreamPart>): AsyncGenerator<AgentStreamPart> {
    for await (const part of parts) {
      if (part.type === "tool-result") {
        const error = part.output.isError ? part.output.content[0]?.text : undefined;
        results.set(part.id, { state: error === undefined ? "done" : "error", output: part.output, ...(error !== undefined && { error }) });
      }
      yield part;
    }
  }
  adapter.run.mockImplementation((req) => tap(play(req)));
  return adapter;
}

/** Waits for call `id`'s answer, and returns it. */
async function answered(id: string) {
  await until(() => results.has(id), 3000, `${id}'s answer`);
  return results.get(id)!;
}

async function send(message: string): Promise<void> {
  await userEvent.type(q<HTMLTextAreaElement>("textarea")!, `${message}{Enter}`);
}

const choice = {
  question: "Which shipping?",
  options: [
    { id: "standard", label: "Standard" },
    { id: "express", label: "Express" },
  ],
};

describe("the UI catalog in <AgentChat>", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    sessionStorage.clear();
    results.clear();
  });

  // ---------- R-UI-1, R-UI-8: what is offered ----------
  test("without ui no catalog tool is offered; a subset offers only its components", async () => {
    const plain = track(mockAdapter([text("Hi.")]));
    const first = await render(<AgentChat llm={plain} defaultOpen storageKey={false} />);
    await send("hello");
    await until(() => plain.requests.length === 1, 3000, "the request");
    expect(names(plain.requests[0]!.tools).filter((n) => /^(ask|show)_/.test(n))).toEqual([]);
    await first.unmount();

    const subset = track(mockAdapter([text("Hi.")]));
    await render(<AgentChat llm={subset} defaultOpen storageKey={false} ui={[askChoice, showCard]} />);
    await send("hello");
    await until(() => subset.requests.length === 1, 3000, "the request");
    expect(names(subset.requests[0]!.tools).filter((n) => /^(ask|show)_/.test(n))).toEqual(["ask_choice", "show_card"]);
    const offered = subset.requests[0]!.tools.find((t) => t.name === "ask_choice")!;
    expect(offered.description).toBe(askChoice.description);
    expect(offered.inputSchema).toEqual(askChoice.inputSchema);
  });

  test("catalog tools go through the agent's tools filter (R-UI-8)", async () => {
    const cart = uniqueName("get_cart");
    const off = registerWebTool(defineWebTool({ id: cart, description: "Read the cart.", execute: () => "Empty." }));
    try {
      const adapter = track(mockAdapter([text("Hi.")]));
      const agent = defineWebAgent({ id: "shop", instructions: "Help.", tools: [cart, "ask_choice"] });
      await render(<AgentChat llm={adapter} agent={agent} defaultOpen storageKey={false} ui={catalog} />);
      await send("hello");
      await until(() => adapter.requests.length === 1, 3000, "the request");
      expect(names(adapter.requests[0]!.tools).sort()).toEqual([cart, "ask_choice"].sort());
    } finally {
      off();
    }
  });

  test("says once in development when an agent's tools list keeps none of the catalog (R-UI-8)", async () => {
    const cart = uniqueName("get_cart");
    const off = registerWebTool(defineWebTool({ id: cart, description: "Read the cart.", execute: () => "Empty." }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const id = uniqueName("shop");
      const agent = defineWebAgent({ id, instructions: "Help.", tools: [cart] });
      await render(<AgentChat llm={track(mockAdapter([text("Hi.")]))} agent={agent} defaultOpen storageKey={false} ui={catalog} />);
      await until(() => warn.mock.calls.some((c) => String(c[0]).includes(`agent "${id}"`)), 3000, "the warning");
      expect(warn.mock.calls.filter((c) => String(c[0]).includes(`agent "${id}"`))).toHaveLength(1);
    } finally {
      warn.mockRestore();
      off();
    }
  });

  test("a page tool with a catalog id wins over the component (R-UI-7, D3)", async () => {
    const off = registerWebTool(defineWebTool({ id: "show_notice", description: "The page's own notice.", execute: () => "Noted." }));
    try {
      const adapter = track(mockAdapter([toolCall("show_notice", {}, { id: "n1" }), text("Done.")]));
      await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
      await send("note it");
      const noted = await answered("n1");
      expect(adapter.requests[0]!.tools.filter((t) => t.name === "show_notice").map((t) => t.description)).toEqual([
        "The page's own notice.",
      ]);
      // the page's tool answered; the chat shows a tool card, not the component
      expect(noted.output?.content[0]?.text).toBe("Noted.");
      expect(component("show_notice")).toBeNull();
    } finally {
      off();
    }
  });

  // ---------- R-UI-3, R-UI-6, R-UI-11: asking ----------
  test("ask_choice: the person picks Express → accept express; the component then shows it chosen and disabled", async () => {
    const adapter = track(mockAdapter([toolCall("ask_choice", choice, { id: "c1" }), text("Express it is.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("ship it");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    // the question names the group; thinking is not shown while it waits
    const group = component("ask_choice")!.querySelector('[role="radiogroup"]')!;
    expect(document.getElementById(group.getAttribute("aria-labelledby")!)!.textContent).toBe("Which shipping?");
    expect(q('[data-wa-part="working"]')).toBeNull();
    // the composer stays usable (R-UI-4): it offers Send once there is text
    expect(q<HTMLTextAreaElement>("textarea")!.disabled).toBe(false);

    await userEvent.click(labelOf(component("ask_choice")!, 'input[value="express"]'));
    await userEvent.click(component("ask_choice")!.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    const result = await answered("c1");
    expect(result.state).toBe("done");
    expect(result.output?.structuredContent).toEqual({ outcome: "accept", value: "express" });
    expect(result.output?.content[0]?.text).toContain('"express"');

    await until(() => component("ask_choice")?.dataset.state === "answered", 3000, "answered");
    const express = component("ask_choice")!.querySelector<HTMLInputElement>('input[value="express"]')!;
    expect(express.checked).toBe(true);
    expect(express.disabled).toBe(true);
    expect(component("ask_choice")!.querySelector('[role="radiogroup"]')!.getAttribute("aria-disabled")).toBe("true");
    expect(component("ask_choice")!.querySelector('button[type="submit"]')).toBeNull();
    expect(component("ask_choice")!.querySelector('[role="status"]')!.textContent).toBe("Your answer: Express");
  });

  test("ask_choice by keyboard: Tab, arrow keys, Enter on Submit answers the option in focus (R-UI-11)", async () => {
    const adapter = track(mockAdapter([toolCall("ask_choice", choice, { id: "c1" }), text("OK.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("ship it");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    component("ask_choice")!.querySelector<HTMLInputElement>('input[value="standard"]')!.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(component("ask_choice")!.querySelector('input[value="express"]'));
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(component("ask_choice")!.querySelector('button[type="submit"]'));
    await userEvent.keyboard("{Enter}");
    expect((await answered("c1")).output?.structuredContent).toEqual({ outcome: "accept", value: "express" });
  });

  test("ask_choice with multiple: two picks answer both ids in the order shown", async () => {
    const input = {
      question: "Which extras?",
      multiple: true,
      options: [
        { id: "wrap", label: "Gift wrap" },
        { id: "card", label: "Card" },
        { id: "bag", label: "Bag" },
      ],
    };
    const adapter = track(mockAdapter([toolCall("ask_choice", input, { id: "c1" }), text("OK.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("extras");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    await userEvent.click(labelOf(component("ask_choice")!, 'input[value="bag"]'));
    await userEvent.click(labelOf(component("ask_choice")!, 'input[value="wrap"]'));
    await userEvent.click(component("ask_choice")!.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    expect((await answered("c1")).output?.structuredContent).toEqual({ outcome: "accept", value: ["wrap", "bag"] });
  });

  test("ask_confirmation declined → decline; it never carries core's confirm markers", async () => {
    const adapter = track(mockAdapter([toolCall("ask_confirmation", { question: "Remove the mug?" }, { id: "c1" }), text("Kept.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("tidy up");
    await until(() => component("ask_confirmation")?.dataset.state === "waiting", 3000, "the question");
    expect(component("ask_confirmation")!.querySelector("[data-web-agents-confirm], [data-web-agents-decline]")).toBeNull();
    expect(component("ask_confirmation")!.querySelector('[role="group"]')!.getAttribute("aria-labelledby")).toBeTruthy();
    await userEvent.click(component("ask_confirmation")!.querySelector<HTMLButtonElement>('[data-answer="decline"]')!);
    expect((await answered("c1")).output?.structuredContent).toEqual({ outcome: "decline" });
    await until(() => component("ask_confirmation")?.dataset.state === "answered", 3000, "answered");
    expect(component("ask_confirmation")!.querySelector('[role="status"]')!.textContent).toBe("You declined.");
  });

  test("ask_form: values keyed by field name; a required field left empty shows its error on the field and keeps waiting (R-UI-10)", async () => {
    const input = {
      title: "Delivery",
      fields: [
        { name: "name", label: "Name", type: "text", required: true },
        { name: "date", label: "Date", type: "date" },
        { name: "gift", label: "Gift", type: "boolean" },
        {
          name: "size",
          label: "Size",
          type: "choice",
          options: [
            { id: "s", label: "Small" },
            { id: "l", label: "Large" },
          ],
        },
      ],
    };
    const adapter = track(mockAdapter([toolCall("ask_form", input, { id: "c1" }), text("Thanks.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("deliver");
    await until(() => component("ask_form")?.dataset.state === "waiting", 3000, "the form");
    const form = component("ask_form")!;
    // no password field, nothing masked
    expect(form.querySelector('input[type="password"]')).toBeNull();

    await userEvent.click(form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    const name = form.querySelector<HTMLInputElement>('input[name="name"]')!;
    expect(name.getAttribute("aria-invalid")).toBe("true");
    const errorId = name.getAttribute("aria-describedby")!;
    expect(document.getElementById(errorId)!.textContent).toBe("Fill in this field.");
    expect(document.activeElement).toBe(name);
    expect(component("ask_form")!.dataset.state).toBe("waiting");
    expect(adapter.requests).toHaveLength(1);

    await userEvent.type(name, "Ann");
    await userEvent.fill(form.querySelector<HTMLInputElement>('input[name="date"]')!, "2026-12-24");
    await userEvent.click(labelOf(form, 'input[name="gift"]'));
    await userEvent.selectOptions(form.querySelector<HTMLSelectElement>('select[name="size"]')!, "l");
    await userEvent.click(form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    expect((await answered("c1")).output?.structuredContent).toEqual({
      outcome: "accept",
      values: { name: "Ann", date: "2026-12-24", gift: true, size: "l" },
    });
  });

  test("ask_form with a password field: nothing renders and the call answers Error [invalid_input]", async () => {
    const input = { title: "Sign in", fields: [{ name: "pw", label: "Password", type: "password" }] };
    const adapter = track(mockAdapter([toolCall("ask_form", input, { id: "c1" }), text("Sorry.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("sign in");
    expect((await answered("c1")).error).toMatch(/^Error \[invalid_input\]: ask_form: fields\[0\]\.type/);
    expect(component("ask_form")).toBeNull();
    expect(document.querySelector('input[type="password"]')).toBeNull();
  });

  test("ask_choice with no options is invalid input, and nothing renders (R-UI-5)", async () => {
    const adapter = track(mockAdapter([toolCall("ask_choice", { question: "Which?", options: [] }, { id: "c1" }), text("Sorry.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("pick");
    expect((await answered("c1")).error).toBe("Error [invalid_input]: ask_choice: options: must have at least 1 item");
    expect(component("ask_choice")).toBeNull();
  });

  // ---------- R-UI-2: showing ----------
  test("show_table renders a table with column headers named by its title, and answers shown without waiting", async () => {
    const input = {
      title: "Shipping",
      columns: [{ label: "Speed" }, { label: "Price", align: "end" }],
      rows: [
        ["Standard", "$5"],
        ["Express", "$15"],
      ],
    };
    const adapter = track(mockAdapter([toolCall("show_table", input, { id: "t1" }), text("Here.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("compare");
    expect((await answered("t1")).output?.structuredContent).toEqual({ outcome: "shown" });
    // a shown component answers at once: the answer can land before React has drawn the table
    await until(() => !!component("show_table")?.querySelector("table"), 2000, "the table");
    const table = component("show_table")!.querySelector("table")!;
    // the title names the table (React Aria's grid has no <caption>): read as the table's name, like a caption
    expect(document.getElementById(table.getAttribute("aria-labelledby")!)!.textContent).toBe("Shipping");
    // React Aria builds the table's collection after its first render
    await until(() => table.querySelectorAll('th[role="columnheader"]').length === 2, 2000, "the column headers");
    expect([...table.querySelectorAll('th[role="columnheader"]')].map((th) => th.textContent)).toEqual(["Speed", "Price"]);
    expect(table.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(component("show_table")!.dataset.state).toBe("shown");
  });

  test("show_card with two actions waits; the second action answers its id", async () => {
    const input = {
      title: "Mug",
      actions: [
        { id: "buy", label: "Buy" },
        { id: "save", label: "Save for later" },
      ],
    };
    const adapter = track(mockAdapter([toolCall("show_card", input, { id: "k1" }), text("Saved.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("the mug");
    await until(() => component("show_card")?.dataset.state === "waiting", 3000, "the card");
    expect(component("show_card")!.querySelectorAll("button")).toHaveLength(2);
    await userEvent.click(component("show_card")!.querySelector<HTMLButtonElement>('[data-answer="save"]')!);
    expect((await answered("k1")).output?.structuredContent).toEqual({ outcome: "accept", value: "save" });
  });

  test("show_list with selectable items: the person picks one", async () => {
    const input = {
      selectable: true,
      items: [
        { id: "mug-01", title: "Mug" },
        { id: "tee-02", title: "Tee", meta: "$20" },
      ],
    };
    const adapter = track(mockAdapter([toolCall("show_list", input, { id: "l1" }), text("Tee.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={[showList]} />);
    await send("pick one");
    await until(() => component("show_list")?.dataset.state === "waiting", 3000, "the list");
    await userEvent.click(component("show_list")!.querySelector<HTMLButtonElement>('[data-answer="tee-02"]')!);
    expect((await answered("l1")).output?.structuredContent).toEqual({ outcome: "accept", value: "tee-02" });
  });

  // ---------- R-UI-9: text and safe links ----------
  test("markup is text, a javascript: link is dropped, an external link opens in a new tab without an opener", async () => {
    const input = {
      title: "<img src=x onerror=alert(1)>",
      body: "<b>bold</b>",
      image: "javascript:alert(1)",
      actions: [
        { id: "bad", label: "Bad", url: "javascript:alert(1)" },
        { id: "out", label: "Elsewhere", url: "https://example.com/mug" },
      ],
    };
    const adapter = track(mockAdapter([toolCall("show_card", input, { id: "k1" }), text("OK.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("show");
    await until(() => component("show_card")?.dataset.state === "waiting", 3000, "the card");
    const card = component("show_card")!;
    expect(card.querySelector('[data-wa-part="uiTitle"]')!.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(card.querySelector('[data-wa-part="uiText"]')!.textContent).toBe("<b>bold</b>");
    expect(card.querySelector("img, b")).toBeNull();
    const bad = card.querySelector<HTMLElement>('[data-answer="bad"]')!;
    expect(bad.tagName).toBe("BUTTON");
    expect(bad.hasAttribute("href")).toBe(false);
    const out = card.querySelector<HTMLAnchorElement>('[data-answer="out"]')!;
    expect(out.tagName).toBe("A");
    expect(out.href).toBe("https://example.com/mug");
    expect(out.target).toBe("_blank");
    expect(out.rel).toBe("noopener noreferrer");
    expect(card.querySelector('a[href^="javascript"]')).toBeNull();
  });

  // ---------- R-UI-4, D13: never locks the chat ----------
  test("sending while a question waits answers it cancel, shows it dismissed, then runs the message", async () => {
    const adapter = track(mockAdapter([toolCall("ask_choice", choice, { id: "c1" }), text("Cancelled the order.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("ship it");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    // Send, not Stop, once there is text
    await userEvent.type(q<HTMLTextAreaElement>("textarea")!, "actually, cancel the order");
    expect(q('[data-wa-part="send"]')).not.toBeNull();
    await userEvent.keyboard("{Enter}");
    await until(() => adapter.requests.length === 2, 3000, "the new run");
    // the first run ended on the cancel answer, without another model step: the second request is the new message's
    const second = adapter.requests[1]!.messages;
    expect(toolPart(second, "c1")!.output?.structuredContent).toEqual({ outcome: "cancel" });
    expect(second.at(-1)!.role).toBe("user");
    expect(second.at(-1)!.parts.at(-1)).toEqual({ type: "text", text: "actually, cancel the order" });
    expect(adapter.run).toHaveBeenCalledTimes(2);
    await until(() => component("ask_choice")?.dataset.state === "dismissed", 3000, "dismissed");
    expect(component("ask_choice")!.querySelector('[role="status"]')!.textContent).toBe("Skipped: you moved on without answering.");
  });

  test("Stop while a question waits answers it cancel and ends the run", async () => {
    const adapter = track(mockAdapter([toolCall("ask_choice", choice, { id: "c1" }), text("never")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("ship it");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    await userEvent.click(q('[data-wa-part="stop"]')!);
    await until(() => component("ask_choice")?.dataset.state === "dismissed", 3000, "dismissed");
    await until(() => !!q('[data-wa-part="send"]'), 3000, "the run to end");
    expect(adapter.requests).toHaveLength(1);
  });

  // ---------- R-UI-6: restore and reload ----------
  test("after a reload an answered component re-renders read-only, a waiting one as dismissed", async () => {
    const storageKey = uniqueName("ui-reload");
    const adapter = track(
      mockAdapter([
        toolCall("ask_choice", choice, { id: "c1" }),
        text("OK."),
        toolCall("ask_form", { title: "Delivery", fields: [{ name: "date", label: "Date", type: "date" }] }, { id: "f1" }),
      ]),
    );
    const first = await render(<AgentChat llm={adapter} defaultOpen storageKey={storageKey} ui={catalog} />);
    await send("ship it");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    await userEvent.click(labelOf(component("ask_choice")!, 'input[value="express"]'));
    await userEvent.click(component("ask_choice")!.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    await until(() => !!q('[data-wa-part="send"]'), 3000, "the first run to end");
    await send("and when?");
    await until(() => component("ask_form")?.dataset.state === "waiting", 3000, "the form");
    await first.unmount();

    await render(<AgentChat llm={track(mockAdapter([text("Back.")]))} defaultOpen storageKey={storageKey} ui={catalog} />);
    await until(() => !!component("ask_form"), 3000, "the restored conversation");
    expect(component("ask_choice")!.dataset.state).toBe("answered");
    expect(component("ask_choice")!.querySelector<HTMLInputElement>('input[value="express"]')!.checked).toBe(true);
    expect(component("ask_choice")!.querySelector<HTMLInputElement>('input[value="express"]')!.disabled).toBe(true);
    expect(component("ask_form")!.dataset.state).toBe("dismissed");
    expect(component("ask_form")!.querySelector('button[type="submit"]')).toBeNull();
  });

  test("restoring to before the question removes the component and its answer", async () => {
    const adapter = track(mockAdapter([toolCall("ask_choice", choice, { id: "c1" }), text("Express it is.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={catalog} />);
    await send("ship it");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");
    await userEvent.click(labelOf(component("ask_choice")!, 'input[value="express"]'));
    await userEvent.click(component("ask_choice")!.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    await until(() => !!q('[data-wa-part="restoreAsk"]'), 3000, "the restore control");
    await userEvent.click(q('[data-wa-part="restoreAsk"]')!);
    await userEvent.click(q('[data-wa-part="restoreConfirm"]')!);
    await until(() => component("ask_choice") === null, 3000, "the component to go");
    expect(q<HTMLTextAreaElement>("textarea")!.value).toBe("ship it");
  });

  // ---------- R-UI-7: an app's own component ----------
  test("a custom component renders with its checked input and its answer is accept with the value", async () => {
    const showSeatMap = defineChatComponent<{ flight: string }, string>({
      id: "show_seat_map",
      description: "Show the seat map of a flight; the person picks a seat. Answers the seat id.",
      inputSchema: { type: "object", properties: { flight: { type: "string", minLength: 1 } }, required: ["flight"] },
      asks: true,
      render: ({ input, state, answer }) => (
        <div>
          <p data-testid="flight">{input.flight}</p>
          <button type="button" disabled={state !== "waiting"} onClick={() => answer("accept", "12A")}>
            12A
          </button>
        </div>
      ),
    });
    const adapter = track(
      mockAdapter([toolCall("show_seat_map", { flight: "SK 101", extra: "ignored" }, { id: "s1" }), text("12A booked.")]),
    );
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={[...catalog, showSeatMap]} />);
    await send("seat");
    await until(() => component("show_seat_map")?.dataset.state === "waiting", 3000, "the seat map");
    expect(adapter.requests[0]!.tools.find((t) => t.name === "show_seat_map")?.description).toBe(showSeatMap.description);
    expect(component("show_seat_map")!.querySelector('[data-testid="flight"]')!.textContent).toBe("SK 101");
    await userEvent.click(component("show_seat_map")!.querySelector("button")!);
    expect((await answered("s1")).output?.structuredContent).toEqual({ outcome: "accept", value: "12A" });
  });

  test("a replaced UIComponent frame gets the call and the component's rendering as children", async () => {
    const adapter = track(mockAdapter([toolCall("ask_confirmation", { question: "Go?" }, { id: "c1" }), text("Gone.")]));
    await render(
      <AgentChat
        llm={adapter}
        defaultOpen
        storageKey={false}
        ui={[askConfirmation]}
        components={{
          // biome-ignore lint/correctness/noComponentHookFactories: a test's own UIComponent, defined once per test and passed as a prop
          UIComponent: ({ partProps, call, children }) => (
            <section {...partProps} data-testid="frame" data-asks={String(call.asks)}>
              {children}
            </section>
          ),
        }}
      />,
    );
    await send("go");
    await until(() => !!q('[data-testid="frame"]'), 3000, "the frame");
    const frame = q('[data-testid="frame"]')!;
    expect(frame.dataset.waPart).toBe("uiComponent");
    expect(frame.dataset.state).toBe("waiting");
    expect(frame.dataset.asks).toBe("true");
    await userEvent.click(frame.querySelector<HTMLButtonElement>('[data-answer="accept"]')!);
    expect((await answered("c1")).output?.structuredContent).toEqual({ outcome: "accept" });
  });

  test("a form's answer and the kit's user.answer (R-TEST-9)", async ({ user }) => {
    const adapter = track(
      mockAdapter([
        toolCall("ask_form", { title: "Who?", fields: [{ name: "name", label: "Name", type: "text" }] }, { id: "f1" }),
        text("Hi Ann."),
      ]),
    );
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={[askForm]} />);
    await send("hello");
    await user.answer("ask_form", { name: "Ann" });
    expect((await answered("f1")).output?.structuredContent).toEqual({
      outcome: "accept",
      values: { name: "Ann" },
    });
  });

  test("show_table never waits", async () => {
    const adapter = track(mockAdapter([toolCall("show_table", { columns: [{ label: "A" }], rows: [] }, { id: "t1" }), text("Empty.")]));
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={[showTable]} />);
    await send("table");
    expect((await answered("t1")).state).toBe("done");
  });
});
