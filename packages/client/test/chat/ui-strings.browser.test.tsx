/**
 * The sentinel test for the UI catalog (R-CHAT-8, task 3.8): `<AgentChat ui={catalog}>` rendered with a messages
 * catalog whose every entry is `⟦its.path⟧`, each built-in component driven through its states (shown, waiting, an
 * error, answered, declined, dismissed). In each, no text or read attribute is anything but a marker or the model's
 * and the person's own words, every element carries `data-wa-part` (or is a primitive's own markup, under a
 * `data-slot`, or an icon's drawing), and by the end every `ui*` part was rendered.
 */
import { modelContext, test, until } from "@webmcp-agents/core/testing";
import { mockAdapter, renderChat, text, toolCall } from "../../src/testing";
import { beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import "../../src/chat/styles/chat.css";
import { CHAT_PARTS } from "../../src/chat/customize/parts";
import { catalog } from "../../src/chat/ui";

/** Every model-supplied string starts with "Mx", so one pattern allows them all; plus what the person typed. */
// "Dismiss": React Aria's visually hidden close button around an open popover, worded by React Aria in the chat's locale
const ALLOW = [/Mx[\w .,:'-]*/g, /Try [\w_]+/g, "mx@example.com", "Dismiss"];

const image = "https://example.com/mug.png";
const steps = [
  // ---------- run 1: the components that only show ----------
  toolCall("show_table", {
    title: "Mx Orders",
    columns: [{ label: "Mx Item" }, { label: "Mx Price", align: "end" }],
    rows: [["Mx Mug", "12"]],
  }),
  toolCall("show_details", { title: "Mx Order", items: [{ label: "Mx Status", value: "Mx Shipped" }] }),
  toolCall("show_notice", { title: "Mx Heads up", text: "Mx Stock is low.", tone: "warning" }),
  toolCall("show_list", {
    title: "Mx Mugs",
    items: [{ id: "m1", title: "Mx Blue mug", description: "Mx Stoneware", meta: "Mx 12", url: "https://example.com/m1", image }],
  }),
  toolCall("show_card", {
    title: "Mx Blue mug",
    subtitle: "Mx Stoneware",
    body: "Mx A sturdy mug.",
    image,
    imageAlt: "Mx A blue mug",
    facts: [{ label: "Mx Size", value: "Mx 350 ml" }],
  }),
  text("Mx Shown."),
  // ---------- run 2: every asking component, answered ----------
  toolCall("ask_confirmation", { question: "Mx Place the order", detail: "Mx Two mugs." }),
  toolCall("ask_choice", {
    question: "Mx Which colors",
    multiple: true,
    options: [
      { id: "blue", label: "Mx Blue", description: "Mx In stock" },
      { id: "red", label: "Mx Red" },
    ],
  }),
  toolCall("ask_form", {
    title: "Mx Delivery",
    description: "Mx Where to send it.",
    fields: [
      { name: "name", label: "Mx Name", type: "text", required: true, hint: "Mx As on the door." },
      { name: "qty", label: "Mx Quantity", type: "number" },
      { name: "gift", label: "Mx Gift wrap", type: "boolean" },
      { name: "speed", label: "Mx Speed", type: "choice", options: [{ id: "std", label: "Mx Standard" }] },
      { name: "day", label: "Mx Day", type: "date" },
      { name: "email", label: "Mx Email", type: "email", required: true },
    ],
  }),
  toolCall("show_card", {
    title: "Mx Next",
    actions: [
      { id: "track", label: "Mx Track it", url: "https://example.com/track" },
      { id: "done", label: "Mx Done", primary: true },
    ],
  }),
  toolCall("show_list", { title: "Mx Pick one", selectable: true, items: [{ id: "a", title: "Mx First" }] }),
  text("Mx All set."),
  // ---------- run 3: declined ----------
  toolCall("ask_confirmation", { question: "Mx Cancel the order" }),
  text("Mx Kept."),
  // ---------- run 4: left waiting, then dismissed by the next message (D13); run 5 answers it ----------
  toolCall("ask_choice", { question: "Mx Which size", options: [{ id: "s", label: "Mx Small" }] }),
  text("Mx Moved on."),
];

describe("the UI catalog's strings", () => {
  beforeAll(() => modelContext());

  test("every string comes from the catalog, and every element is a part", { timeout: 60_000 }, async () => {
    const adapter = mockAdapter(steps);
    const chat = await renderChat({ sentinel: true, props: { llm: adapter, ui: catalog, storageKey: false } });
    const { host } = chat;
    const seen = new Set<string>();

    const check = async (state: string) => {
      await new Promise((r) => requestAnimationFrame(r));
      try {
        expect(chat).toHaveNoHardcodedText({ allow: ALLOW });
      } catch (err) {
        throw new Error(`in state "${state}": ${(err as Error).message}`);
      }
      // a primitive's inner markup (its `data-slot` element and what is inside it) and an icon's drawing have no part
      const bare = [...host.querySelectorAll(".wa-chat__ui *, .wa-chat__ui")].filter(
        (el) => !el.hasAttribute("data-wa-part") && !el.closest("[data-slot]") && !el.closest("svg"),
      );
      expect(
        bare.map((el) => el.outerHTML.slice(0, 120)),
        `elements without data-wa-part in "${state}"`,
      ).toEqual([]);
      for (const el of host.querySelectorAll("[data-wa-part]")) seen.add(el.getAttribute("data-wa-part")!);
    };
    const waiting = async (id: string): Promise<HTMLElement> => {
      const find = () => host.querySelector<HTMLElement>(`[data-wa-part="uiComponent"][data-component="${id}"][data-state="waiting"]`);
      await until(() => find() !== null, 4000, `${id} waiting`);
      return find()!;
    };
    const send = (message: string) => userEvent.type(chat.part("input")!, `${message}{Enter}`);
    const click = (el: Element | null | undefined) => userEvent.click(el as HTMLElement);

    // ---------- 1. shown ----------
    await send("Try show");
    // mockAdapter plays a run's steps in one request: wait for run 1's five calls, then for the run to end
    await until(() => adapter.calls.length === 5, 4000, "run 1's five calls");
    await until(() => chat.part("send") !== null, 4000, "run 1 over");
    await check("shown");

    // ---------- 2. asked and answered ----------
    await send("Try ask");
    const confirm = await waiting("ask_confirmation");
    await check("ask_confirmation waiting");
    await click(confirm.querySelector('[data-answer="accept"]'));

    const choice = await waiting("ask_choice");
    await check("ask_choice waiting");
    await click(choice.querySelector('button[type="submit"]'));
    await until(() => choice.querySelector('[data-wa-part="uiError"]') !== null, 2000, "ask_choice's error");
    await check("ask_choice nothing picked");
    // the label: React Aria keeps the input itself visually hidden, out of hit testing
    await click(choice.querySelector('input[value="blue"]')?.closest("label"));
    await click(choice.querySelector('button[type="submit"]'));

    const form = await waiting("ask_form");
    await check("ask_form waiting");
    await click(form.querySelector('button[type="submit"]'));
    await until(() => form.querySelectorAll('[data-wa-part="uiError"]').length === 2, 2000, "ask_form's errors");
    await check("ask_form required errors");
    await userEvent.type(form.querySelector<HTMLInputElement>('[name="name"]')!, "Mx Ada");
    await userEvent.type(form.querySelector<HTMLInputElement>('[name="email"]')!, "not-an-email");
    await click(form.querySelector('button[type="submit"]'));
    await until(() => form.querySelectorAll('[data-wa-part="uiError"]').length === 1, 2000, "the email error");
    await check("ask_form invalid email");
    await userEvent.clear(form.querySelector<HTMLInputElement>('[name="email"]')!);
    await userEvent.type(form.querySelector<HTMLInputElement>('[name="email"]')!, "mx@example.com");
    await userEvent.type(form.querySelector<HTMLInputElement>('[name="qty"]')!, "2");
    await click(form.querySelector('[name="gift"]')?.closest("label"));
    // the choice's list opens in a popover: its options are parts too
    await click(form.querySelector('[data-field="speed"] [data-slot="select-trigger"]'));
    await until(() => document.querySelector('[role="option"]') !== null, 2000, "the speed options");
    for (const el of document.querySelectorAll('[role="listbox"] [data-wa-part]')) seen.add(el.getAttribute("data-wa-part")!);
    await click([...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.includes("Mx Standard")));
    await click(form.querySelector('button[type="submit"]'));

    const card = await waiting("show_card");
    await check("show_card with actions waiting");
    await click(card.querySelector('button[data-answer="done"]'));

    const list = await waiting("show_list");
    await check("show_list selectable waiting");
    await click(list.querySelector('[data-answer="a"]'));
    await until(() => chat.part("send") !== null, 4000, "run 2 over");
    await check("answered");

    // ---------- 3. declined ----------
    await send("Try decline");
    const cancel = await waiting("ask_confirmation");
    await click(cancel.querySelector('[data-answer="decline"]'));
    await until(() => chat.part("send") !== null, 4000, "run 3 over");
    await check("declined");

    // ---------- 4. dismissed: a new message while a question waits ----------
    await send("Try wait");
    await waiting("ask_choice");
    await send("Try skip");
    await until(() => host.querySelector('[data-component="ask_choice"][data-state="dismissed"]') !== null, 4000, "dismissed");
    await until(() => chat.part("send") !== null, 4000, "run 5 over");
    await check("dismissed");

    // ---------- every ui part was rendered at least once ----------
    const expected = CHAT_PARTS.filter((p) => p.startsWith("ui"));
    expect(expected.filter((p) => !seen.has(p))).toEqual([]);
  });
});
