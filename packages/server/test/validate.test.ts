/**
 * The request schema's new shapes (design D1, D2): quote parts on user messages, the `awaiting-answer` tool state and
 * a tool result's `structuredContent`, each capped by `LIMITS` (R-SEL-10).
 */
import { describe, expect, it } from "vitest";
import { chatRequestSchema } from "../src/validate";
import { LIMITS } from "@webmcp-agents/core/internal";

const quote = (text: string, extra: Record<string, unknown> = {}) => ({ type: "quote", text, ...extra });
const userWith = (parts: unknown[]) => ({ id: "u1", role: "user", parts });
const body = (messages: unknown[]) => ({ messages, tools: [] });
const accepts = (b: unknown) => chatRequestSchema.safeParse(b).success;

describe("chatRequestSchema: quotes", () => {
  it("accepts a user message with quotes before its text, a shortened one and a source path", () => {
    const parsed = chatRequestSchema.safeParse(
      body([
        userWith([
          quote("Dishwasher safe up to 60 °C.", { source: { path: "/products/mug" } }),
          quote("x".repeat(LIMITS.quote), { shortened: true }),
          { type: "text", text: "is this dishwasher safe?" },
        ]),
      ]),
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data?.messages[0]?.parts.map((p) => p.type)).toEqual(["quote", "quote", "text"]);
  });

  it(`accepts ${LIMITS.quotes} quotes and refuses ${LIMITS.quotes + 1}`, () => {
    const quotes = (n: number) => Array.from({ length: n }, (_, i) => quote(`passage ${i}`));
    expect(accepts(body([userWith([...quotes(LIMITS.quotes), { type: "text", text: "hi" }])]))).toBe(true);
    expect(accepts(body([userWith([...quotes(LIMITS.quotes + 1), { type: "text", text: "hi" }])]))).toBe(false);
  });

  it(`refuses a quote longer than ${LIMITS.quote} characters`, () => {
    expect(accepts(body([userWith([quote("x".repeat(LIMITS.quote + 1)), { type: "text", text: "hi" }])]))).toBe(false);
  });

  it("refuses a quote on an assistant message, and a shortened flag that is not true", () => {
    expect(accepts(body([userWith([{ type: "text", text: "hi" }]), { id: "a1", role: "assistant", parts: [quote("x")] }]))).toBe(false);
    expect(accepts(body([userWith([quote("x", { shortened: false }), { type: "text", text: "hi" }])]))).toBe(false);
  });
});

describe("chatRequestSchema: tool results", () => {
  const call = (extra: Record<string, unknown>) => ({
    id: "a1",
    role: "assistant",
    parts: [{ type: "tool", id: "c1", name: "ask_choice", input: {}, ...extra }],
  });
  const ask = userWith([{ type: "text", text: "ship it" }]);

  it("accepts the awaiting-answer state", () => {
    expect(accepts(body([ask, call({ state: "awaiting-answer" })]))).toBe(true);
  });

  it("keeps structuredContent on a result (it was stripped before)", () => {
    const output = { content: [{ type: "text", text: "express" }], structuredContent: { outcome: "accept", value: "express" } };
    const parsed = chatRequestSchema.safeParse(body([ask, call({ state: "done", output })]));
    expect(parsed.success).toBe(true);
    const part = parsed.data?.messages[1]?.parts[0];
    expect(part?.type === "tool" && part.output?.structuredContent).toEqual({ outcome: "accept", value: "express" });
  });

  it(`refuses structuredContent over ${LIMITS.structuredContentBytes} bytes`, () => {
    const output = { content: [{ type: "text", text: "big" }], structuredContent: { value: "x".repeat(LIMITS.structuredContentBytes) } };
    expect(accepts(body([ask, call({ state: "done", output })]))).toBe(false);
  });
});
