import { describe, expect, it } from "vitest";
import { createTranslator } from "../../src/chat/customize/translate";
import {
  copyableText,
  findParked,
  inputText,
  isDeclined,
  isLongResult,
  maskedSegments,
  nestedSteps,
  resultText,
  stepTitle,
  type ToolPart,
  toolLabel,
  waitsForPerson,
} from "../../src/chat/lib/tool-step";

const t = createTranslator({}, "en");
const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });
const call = (over: Partial<ToolPart> = {}): ToolPart => ({
  type: "tool",
  id: "c1",
  name: "add_to_cart",
  input: { qty: 2 },
  state: "done",
  ...over,
});
const DECLINED =
  'Error [cancelled]: "place_order" was waiting for the user\'s confirmation; the user declined. Do not call it again unless they ask.';

describe("a tool row's title (design D15, UX T6, T7)", () => {
  it("is a sentence per state, with the tool's label", () => {
    expect(stepTitle(call({ state: "running" }), t)).toBe("Running Add to cart");
    expect(stepTitle(call({ state: "done" }), t)).toBe("Ran Add to cart");
    expect(stepTitle(call({ state: "error", error: "Error [failed]: Out of stock" }), t)).toBe("Add to cart failed");
    expect(stepTitle(call({ state: "cancelled" }), t)).toBe("Add to cart was cancelled");
    expect(stepTitle(call({ state: "awaiting-answer" }), t)).toBe("Add to cart is waiting for your answer");
  });

  it("says whether a parked call can be confirmed here or only on the page", () => {
    expect(stepTitle(call({ state: "awaiting-confirmation", confirm: true }), t)).toBe("Add to cart is waiting for you to confirm");
    expect(stepTitle(call({ state: "awaiting-confirmation" }), t)).toBe("Add to cart is waiting for you on the page");
  });

  it("says the person declined, not that it was cancelled", () => {
    const declined = call({ name: "place_order", state: "cancelled", error: DECLINED });
    expect(isDeclined(declined)).toBe(true);
    expect(stepTitle(declined, t)).toBe("You declined Place order");
    expect(isDeclined(call({ state: "cancelled", error: "Error [cancelled]: The run was stopped." }))).toBe(false);
  });

  it("names a sub-agent by its agent", () => {
    const d = call({ name: "delegate_to_checkout", input: { task: "Pay" } });
    expect(stepTitle({ ...d, state: "running" }, t)).toBe("The Checkout agent is working");
    expect(stepTitle(d, t)).toBe("The Checkout agent finished");
    expect(stepTitle({ ...d, state: "error" }, t)).toBe("The Checkout agent failed");
  });

  it("names a skill load as the catalog's sentence", () => {
    expect(stepTitle(call({ name: "load_skill", input: { name: "returns" } }), t)).toBe("Read skill: returns");
  });
});

describe("what the row shows (UX finding T5: the whole result, never text written for the model)", () => {
  it("shows the arguments as indented JSON, none for `{}`, the task for a sub-agent", () => {
    expect(inputText(call())).toBe('{\n  "qty": 2\n}');
    expect(inputText(call({ input: {} }))).toBe("");
    expect(inputText(call({ name: "delegate_to_checkout", input: { task: "Pay for the cart" } }))).toBe("Pay for the cart");
    expect(inputText(call({ name: "load_skill", input: { name: "returns" } }))).toBe("");
  });

  it("shows the whole result, an error without its code, and nothing for a cancelled or declined call", () => {
    const long = "x".repeat(2000);
    expect(resultText(call({ output: text(long) }))).toBe(long);
    expect(resultText(call({ state: "error", error: "Error [failed]: Out of stock" }))).toBe("Out of stock");
    expect(resultText(call({ state: "cancelled", error: DECLINED }))).toBe("");
    expect(resultText(call({ output: text('{"ok":true}') }))).toBe('{\n  "ok": true\n}');
  });

  it("calls a result long past 600 characters or 12 lines", () => {
    expect(isLongResult("short")).toBe(false);
    expect(isLongResult("x".repeat(601))).toBe(true);
    expect(isLongResult(Array.from({ length: 13 }, () => "line").join("\n"))).toBe(true);
  });

  it("draws a masked value as dots, never the redactor's token (UX T8)", () => {
    expect(maskedSegments('{"card":"[REDACTED]"}')).toEqual([
      { text: '{"card":"', hidden: false },
      { text: "[REDACTED]", hidden: true },
      { text: '"}', hidden: false },
    ]);
    expect(copyableText("card [REDACTED]")).toBe("card ••••");
    expect(maskedSegments("")).toEqual([]);
  });
});

describe("sub-agents and the parked call", () => {
  const parked = call({ id: "p", name: "pay", state: "awaiting-confirmation", confirm: true });
  const delegate = call({
    id: "d",
    name: "delegate_to_checkout",
    state: "running",
    agent: {
      id: "checkout",
      messages: [
        { id: "u", role: "user", parts: [{ type: "text", text: "Pay" }] },
        { id: "a", role: "assistant", parts: [{ type: "text", text: "Paying now." }, parked, { type: "text", text: " " }] },
      ],
    },
  });

  it("finds a call parked inside a sub-agent's run, so the shell can announce it with its label (UX T2)", () => {
    expect(findParked([delegate])).toBe(parked);
    expect(toolLabel(findParked([delegate])!.name)).toBe("Pay");
    expect(findParked([call()])).toBeUndefined();
    expect(waitsForPerson(delegate)).toBe(true);
  });

  it("lists a sub-agent's calls and non-empty replies in order", () => {
    expect(nestedSteps(delegate.agent!.messages)).toEqual([
      { kind: "text", text: "Pay", key: "u:0" },
      { kind: "text", text: "Paying now.", key: "a:0" },
      { kind: "tool", part: parked },
    ]);
  });
});
