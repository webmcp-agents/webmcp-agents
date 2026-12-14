import type { AgentMessage } from "../../src";
import { describe, expect, test } from "vitest";
import "@webmcp-agents/core/testing/matchers";

/** The message an assertion fails with (fails the test when it passes). */
function failure(assertion: () => unknown): string {
  try {
    assertion();
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error("the assertion passed, but it should have failed");
}

const sent: AgentMessage = {
  id: "u1",
  role: "user",
  parts: [
    { type: "quote", text: "Stoneware, 350 ml.", source: { path: "/products/mug" } },
    { type: "quote", text: "Hand wash recommended.", shortened: true },
    { type: "text", text: "is this dishwasher safe?" },
  ],
};

describe("toHaveQuote (R-TEST-9)", () => {
  test("passes on a quote that contains the string, matches the RegExp or the asymmetric matcher", () => {
    expect(sent).toHaveQuote("350 ml");
    expect(sent).toHaveQuote(/hand wash/i);
    expect(sent).toHaveQuote(expect.stringMatching(/^Stoneware/));
    expect(sent).not.toHaveQuote("dishwasher safe"); // the person's own words are not a quote
  });

  test("reads a conversation's last user message", () => {
    const reply: AgentMessage = { id: "a1", role: "assistant", parts: [{ type: "text", text: "It is." }] };
    expect([sent, reply]).toHaveQuote("Stoneware");
  });

  test("the failure lists the quotes the message did carry", () => {
    const message = failure(() => expect(sent).toHaveQuote("Made in Portugal"));
    expect(message).toContain('Expected the message "u1" to carry a quote matching "Made in Portugal"');
    expect(message).toContain('1. "Stoneware, 350 ml."');
    expect(message).toContain('2. "Hand wash recommended."');
  });

  test("the failure says when there were none", () => {
    const plain: AgentMessage = { id: "u2", role: "user", parts: [{ type: "text", text: "hi" }] };
    expect(failure(() => expect(plain).toHaveQuote("x"))).toContain("(none)");
  });

  test("negated, it names the quote that matched", () => {
    expect(failure(() => expect(sent).not.toHaveQuote("350"))).toContain('"Stoneware, 350 ml."');
  });

  test("a value it cannot read is a sentence, not a crash", () => {
    expect(failure(() => expect(42).toHaveQuote("x"))).toContain("toHaveQuote takes a message");
    expect(failure(() => expect(sent).toHaveQuote(undefined))).toContain("takes the expected quote");
  });
});
