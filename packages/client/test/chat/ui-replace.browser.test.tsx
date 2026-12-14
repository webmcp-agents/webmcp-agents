/**
 * R-UI-13, a replaced built-in: an app's catalog entry with a built-in's id (`ask_choice`) is the component rendered
 * for that id, with the validated input (unknown keys dropped) and the function that answers the call.
 */
import { modelContext, test, until } from "@webmcp-agents/core/testing";
import { mockAdapter, text, toolCall } from "../../src/testing";
import { beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../../src/chat/styles/chat.css";
import { AgentChat } from "../../src/chat/components/AgentChat";
import { askChoice, type AskChoiceInput, type AskChoiceValue, defineChatComponent, showCard } from "../../src/chat/ui";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const component = (id: string) => host().querySelector<HTMLElement>(`[data-wa-part="uiComponent"][data-component="${id}"]`);

/** The app's own `ask_choice`: chips instead of radios, same id, same schema as the built-in. */
const myAskChoice = defineChatComponent<AskChoiceInput, AskChoiceValue>({
  id: "ask_choice",
  description: askChoice.description,
  inputSchema: askChoice.inputSchema,
  asks: true,
  render: ({ input, state, answer }) => (
    <div data-testid="app-choice" data-input={JSON.stringify(input)}>
      <p>{input.question}</p>
      {input.options.map((o) => (
        <button key={o.id} type="button" data-chip={o.id} disabled={state !== "waiting"} onClick={() => answer("accept", o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  ),
});

describe("an app's component with a built-in's id (R-UI-13)", () => {
  beforeAll(() => modelContext());

  test("is the one rendered for that id, gets the validated input, and answers the call", async () => {
    const input = {
      question: "Which shipping?",
      options: [
        { id: "standard", label: "Standard" },
        { id: "express", label: "Express" },
      ],
      extra: "dropped by validation",
    };
    const adapter = mockAdapter([toolCall("ask_choice", input, { id: "c1" }), text("Express it is.")]);
    await render(<AgentChat llm={adapter} defaultOpen storageKey={false} ui={[myAskChoice, showCard]} />);
    await userEvent.type(host().querySelector("textarea")!, "ship it{Enter}");
    await until(() => component("ask_choice")?.dataset.state === "waiting", 3000, "the question");

    const root = component("ask_choice")!;
    // the app's markup, not the built-in's radio group
    expect(root.querySelector('[data-testid="app-choice"]')).not.toBeNull();
    expect(root.querySelector('[role="radiogroup"], input[type="radio"]')).toBeNull();
    // the input as validated: the schema's keys only
    expect(JSON.parse(root.querySelector<HTMLElement>('[data-testid="app-choice"]')!.dataset.input!)).toEqual({
      question: "Which shipping?",
      options: input.options,
    });
    // the model is offered the app's component under that id, once
    expect(adapter.requests[0]!.tools.filter((t) => t.name === "ask_choice")).toHaveLength(1);

    await userEvent.click(root.querySelector('[data-chip="express"]')!);
    // the session took the answer: the call is answered and the run goes on to the model's reply
    await until(() => component("ask_choice")?.dataset.state === "answered", 3000, "answered");
    await until(() => host().textContent?.includes("Express it is.") ?? false, 3000, "the reply");
    expect(adapter).toHaveAnswered("Express it is.");
    expect(component("ask_choice")!.querySelector<HTMLButtonElement>('[data-chip="express"]')!.disabled).toBe(true);
  });
});
