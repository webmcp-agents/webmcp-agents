/**
 * The agent-ui block answers a catalog call the way `<AgentChat>`'s built-ins do (R-UI-12): an `ask_choice` with the
 * picked id (ids in the order shown for `multiple`), nothing at all while nothing is picked, and an `ask_form` with its
 * values typed by field. The block's answers are plain functions over `call.answer`, so a Node test reaches them.
 */
import type { ChatUICall } from "@webmcp-agents/client/chat";
import { askChoice, type ChatComponent, showDetails, showList } from "@webmcp-agents/client/ui";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentUI, answerChoice, answerForm } from "../default/agent-ui/agent-ui";

/** The block's markup for one call (server-rendered: ids, names and attributes, no interaction). */
// biome-ignore lint/suspicious/noExplicitAny: any component of the catalog
const markup = (component: ChatComponent<any, any>, input: unknown, id = "call 1"): string =>
  renderToStaticMarkup(
    createElement(AgentUI, {
      call: { id, name: component.id, component, input, asks: true, state: "waiting", answer: () => {} } as ChatUICall,
    }),
  );

/** A call stand-in: the input the model sent and an `answer` that records what the block answered. */
function call(input: unknown) {
  const answers: [string, unknown][] = [];
  return { input, answers, answer: (outcome: "accept" | "decline" | "cancel", value?: unknown) => void answers.push([outcome, value]) };
}

const shipping = {
  question: "Which shipping?",
  options: [
    { id: "standard", label: "Standard" },
    { id: "express", label: "Express" },
  ],
};

describe("agent-ui block", () => {
  it("answers an ask_choice with the option the person picked", () => {
    const c = call(shipping);
    expect(answerChoice(c, ["express"])).toBeUndefined();
    expect(c.answers).toEqual([["accept", "express"]]);
  });

  it("answers a multiple ask_choice with the ids in the order shown", () => {
    const c = call({ ...shipping, multiple: true });
    expect(answerChoice(c, ["express", "standard"])).toBeUndefined();
    expect(c.answers).toEqual([["accept", ["standard", "express"]]]);
  });

  it("does not answer while nothing is picked, and says why", () => {
    const c = call(shipping);
    expect(answerChoice(c, [])).toBe("ui.pickOne");
    expect(answerChoice(c, ["not-an-option"])).toBe("ui.pickOne");
    expect(c.answers).toEqual([]);
  });

  it("answers an ask_form with typed values, or names the fields to fix", () => {
    const form = {
      title: "Delivery",
      fields: [
        { name: "name", label: "Name", type: "text", required: true },
        { name: "qty", label: "Quantity", type: "number" },
        { name: "gift", label: "Gift wrap", type: "boolean" },
        { name: "email", label: "Email", type: "email", required: true },
      ],
    };
    const c = call(form);
    expect(answerForm(c, { email: "nope", qty: "two" })).toEqual({
      name: "ui.fieldRequired",
      qty: "ui.invalidNumber",
      email: "ui.invalidEmail",
    });
    expect(c.answers).toEqual([]);
    expect(answerForm(c, { name: " Ada ", qty: "2", gift: true, email: "ada@example.com" })).toBeUndefined();
    expect(c.answers).toEqual([["accept", { name: "Ada", qty: 2, gift: true, email: "ada@example.com" }]]);
  });

  it("uses a model default only when it fits the field, like the built-in (review fix 7, R-UI-10)", () => {
    const c = call({
      title: "Delivery",
      fields: [
        { name: "gift", label: "Gift wrap", type: "boolean", default: "true" },
        { name: "speed", label: "Speed", type: "choice", options: [{ id: "std", label: "Standard" }], default: "overnight" },
        { name: "day", label: "Day", type: "date", default: "2026-02-30" },
      ],
    });
    expect(answerForm(c, {})).toBeUndefined();
    expect(c.answers).toEqual([["accept", { gift: true, speed: null, day: null }]]);
  });

  it("builds option ids by position, valid and unique whatever the model's ids (review fix 7, R-UI-11)", () => {
    const html = markup(askChoice, {
      question: "Which?",
      options: [
        { id: "two words", label: "A" },
        { id: "two words", label: "B" },
      ],
    });
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[\w-]+$/);
  });

  it("names an untitled list or details group with the catalog's ui.untitled (review fix 7, R-UI-11)", () => {
    expect(markup(showList, { items: [{ id: "a", title: "First" }] })).toContain('aria-label="From the assistant"');
    expect(markup(showDetails, { items: [{ label: "Status", value: "Shipped" }] })).toContain('aria-label="From the assistant"');
  });
});
