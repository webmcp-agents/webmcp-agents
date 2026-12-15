/**
 * Review fixes on the built-in components, rendered alone (each falls back to English outside a chat): a call not yet
 * waiting is inert and says so (fix 2), a default that does not fit is never sent (fix 4), "pick one" is announced and
 * moves focus to the options (fix 5), and focus lands on the answer note, not `<body>`, after an answer (fix 6). R-UI-11
 * on the primitives: a set of choices is one tab stop, and a required field's error is linked to it and focused.
 */
import { test, until } from "@webmcp-agents/core/testing";
import { describe, expect, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useState } from "react";
import { answerOutput } from "../../src/chat/session/chat-ui";
import { askChoice, askConfirmation, askForm, showCard, showList } from "../../src/chat/ui";
import type { ChatAnswerOutcome, ChatComponent, ChatComponentResult, ChatComponentState } from "../../src/chat/ui/types";

/** One component as the chat would render a call of it: `answer` moves it to `answered`, like the session does. */
function Harness({
  component,
  input,
  initial = "waiting",
  onAnswer,
}: {
  component: ChatComponent<any, any>;
  input: unknown;
  initial?: ChatComponentState;
  onAnswer?: (outcome: ChatAnswerOutcome, value?: unknown) => void;
}) {
  const [state, setState] = useState<ChatComponentState>(initial);
  const [result, setResult] = useState<ChatComponentResult>();
  return (
    <div data-wa-part="uiComponent" data-web-agents-ui="chat">
      {component.render({
        id: "call-1",
        input,
        state,
        result,
        answer: (outcome, value) => {
          if (state !== "waiting") return;
          onAnswer?.(outcome, value);
          setResult(answerOutput(outcome, value).structuredContent as unknown as ChatComponentResult);
          setState("answered");
        },
      })}
    </div>
  );
}

const choice = {
  question: "Which shipping?",
  options: [
    { id: "std", label: "Standard" },
    { id: "exp", label: "Express" },
  ],
};
const status = () => document.querySelector<HTMLElement>('[data-wa-part="uiStatus"]');

describe("pending: a call the person cannot answer yet (fix 2)", () => {
  test("every control is disabled and the group is aria-busy; a card's action is not a link", async () => {
    const onAnswer = vi.fn();
    const screen = await render(
      <>
        <Harness component={askConfirmation} input={{ question: "Remove it?" }} initial="pending" onAnswer={onAnswer} />
        <Harness component={askChoice} input={choice} initial="pending" onAnswer={onAnswer} />
        <Harness
          component={showCard}
          input={{ title: "Mug", actions: [{ id: "go", label: "Open", url: "https://example.com/mug" }] }}
          initial="pending"
          onAnswer={onAnswer}
        />
      </>,
    );
    // React Aria's radios are native inputs it disables itself; `:disabled` covers both those and the buttons
    for (const b of screen.container.querySelectorAll("button, input")) expect(b.matches(":disabled"), b.outerHTML).toBe(true);
    expect(screen.container.querySelectorAll('[aria-busy="true"]')).toHaveLength(3);
    expect(screen.container.querySelector("a")).toBeNull();
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe("ask_form defaults (fix 4)", () => {
  test("a default that does not fit is not sent; one that fits is", async () => {
    const onAnswer = vi.fn();
    const input = {
      title: "Delivery",
      fields: [
        { name: "speed", label: "Speed", type: "choice", options: [{ id: "std", label: "Standard" }], default: "overnight" },
        { name: "day", label: "Day", type: "date", default: "2026-02-30" },
        { name: "qty", label: "Quantity", type: "number", default: "two" },
        { name: "email", label: "Email", type: "email", default: "nope" },
        { name: "gift", label: "Gift wrap", type: "boolean", default: "true" },
        { name: "note", label: "Note", type: "text", default: "Ring twice" },
      ],
    };
    const screen = await render(<Harness component={askForm} input={input} onAnswer={onAnswer} />);
    await userEvent.click(screen.container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    expect(onAnswer).toHaveBeenCalledWith("accept", { speed: null, day: null, qty: null, email: null, gift: true, note: "Ring twice" });
  });

  test("a required field whose default was dropped still asks for a value", async () => {
    const onAnswer = vi.fn();
    const input = { title: "When", fields: [{ name: "day", label: "Day", type: "date", required: true, default: "soon" }] };
    const screen = await render(<Harness component={askForm} input={input} onAnswer={onAnswer} />);
    await userEvent.click(screen.container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.container.querySelector('[data-wa-part="uiError"]')?.textContent).toBe("Fill in this field.");
  });
});

describe("announcements and focus (fixes 5, 6)", () => {
  test("ask_choice's pick-one error is an alert, and focus moves to the options it describes", async () => {
    const screen = await render(<Harness component={askChoice} input={choice} />);
    await userEvent.click(screen.container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    const error = screen.container.querySelector<HTMLElement>('[data-wa-part="uiError"]')!;
    expect(error.getAttribute("role")).toBe("alert");
    const first = screen.container.querySelector<HTMLInputElement>('input[value="std"]')!;
    expect(document.activeElement).toBe(first);
    expect(first.getAttribute("aria-describedby")).toContain(error.id);
  });

  const cases: [string, ChatComponent<any, any>, unknown, (root: HTMLElement) => Promise<void>][] = [
    ["ask_confirmation", askConfirmation, { question: "Remove it?" }, (r) => userEvent.click(r.querySelector('[data-answer="accept"]')!)],
    [
      "ask_choice",
      askChoice,
      choice,
      async (r) => {
        // the label: React Aria keeps the input itself visually hidden, out of hit testing
        await userEvent.click(r.querySelector('input[value="exp"]')!.closest("label")!);
        await userEvent.click(r.querySelector('button[type="submit"]')!);
      },
    ],
    [
      "ask_form",
      askForm,
      { title: "Name", fields: [{ name: "name", label: "Name", type: "text" }] },
      (r) => userEvent.click(r.querySelector('button[type="submit"]')!),
    ],
    [
      "show_card",
      showCard,
      { title: "Mug", actions: [{ id: "add", label: "Add" }] },
      (r) => userEvent.click(r.querySelector('[data-answer="add"]')!),
    ],
    [
      "show_list",
      showList,
      { selectable: true, items: [{ id: "a", title: "First" }] },
      (r) => userEvent.click(r.querySelector('[data-answer="a"]')!),
    ],
  ];
  for (const [name, component, input, act] of cases) {
    test(`${name}: after the answer, focus is on the answer note, not <body>`, async () => {
      const screen = await render(<Harness component={component} input={input} />);
      await act(screen.container);
      await until(() => document.activeElement === status(), 2000, `${name}'s note focused`);
      expect(status()?.textContent).not.toBe("");
    });
  }

  test("an answer never takes focus from outside the component (the composer)", async () => {
    const screen = await render(
      <>
        <textarea aria-label="composer" />
        <Harness component={askConfirmation} input={{ question: "Remove it?" }} />
      </>,
    );
    // answered by the keyboard-less path a dismissal or another control would take: focus stays where the person is
    const textarea = screen.container.querySelector("textarea")!;
    const button = screen.container.querySelector<HTMLButtonElement>('[data-answer="accept"]')!;
    button.addEventListener("click", () => textarea.focus());
    await userEvent.click(button);
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(textarea);
  });
});

describe("R-UI-11 on the primitives", () => {
  test("a single choice of four options is one tab stop: Tab enters the group once, the next Tab leaves it", async () => {
    const four = {
      question: "Which size?",
      options: ["s", "m", "l", "xl"].map((id) => ({ id, label: id.toUpperCase() })),
    };
    const screen = await render(
      <>
        <button type="button">before</button>
        <Harness component={askChoice} input={four} />
      </>,
    );
    screen.container.querySelector<HTMLButtonElement>("button")!.focus();
    await userEvent.keyboard("{Tab}");
    const radios = [...screen.container.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios).toHaveLength(4);
    expect(document.activeElement).toBe(radios[0]);
    // the arrow keys move through the options (and pick)
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(radios[1]);
    expect(radios[1]!.checked).toBe(true);
    // one more Tab leaves the group: the other three options are not stops
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(screen.container.querySelector('button[type="submit"]'));
  });

  test("a required field submitted empty is focused, marked invalid, and its error is read with it (with its hint)", async () => {
    const onAnswer = vi.fn();
    const input = {
      title: "Delivery",
      fields: [
        { name: "note", label: "Note", type: "text" },
        { name: "name", label: "Name", type: "text", required: true, hint: "As on the door." },
      ],
    };
    const screen = await render(<Harness component={askForm} input={input} onAnswer={onAnswer} />);
    await userEvent.click(screen.container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    const name = screen.container.querySelector<HTMLInputElement>('input[name="name"]')!;
    expect(onAnswer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-required")).toBe("true");
    const described = name
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["As on the door.", "Fill in this field."]);
    // its label names it
    expect(document.querySelector(`label[for="${name.id}"]`)?.textContent).toContain("Name");
    // the optional field is not marked
    expect(screen.container.querySelector('input[name="note"]')!.hasAttribute("aria-invalid")).toBe(false);
  });

  test("a required choice submitted empty focuses its button, and its error is linked to it", async () => {
    const input = {
      title: "Size",
      fields: [{ name: "size", label: "Size", type: "choice", required: true, options: [{ id: "s", label: "Small" }] }],
    };
    const screen = await render(<Harness component={askForm} input={input} />);
    await userEvent.click(screen.container.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    const trigger = screen.container.querySelector<HTMLButtonElement>('[data-slot="select-trigger"]')!;
    expect(document.activeElement).toBe(trigger);
    const error = screen.container.querySelector<HTMLElement>('[data-wa-part="uiError"]')!;
    expect(trigger.getAttribute("aria-describedby")).toContain(error.id);
  });

  test("an answered ask_confirmation keeps only its note: no disabled buttons with aria-pressed (K1)", async () => {
    const screen = await render(<Harness component={askConfirmation} input={{ question: "Remove it?" }} />);
    await userEvent.click(screen.container.querySelector('[data-answer="accept"]')!);
    await until(() => document.activeElement === status(), 2000, "the note focused");
    expect(screen.container.querySelector("button")).toBeNull();
    expect(screen.container.querySelector("[aria-pressed]")).toBeNull();
  });
});
