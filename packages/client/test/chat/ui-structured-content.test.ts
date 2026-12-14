/**
 * A page tool's large `structuredContent` never locks the chat (review fix 1): the server refuses one over
 * `LIMITS.structuredContentBytes`, so the client drops it where the request is built, measured the same way. A
 * history stored before the cap recovers: its next request is accepted, and the text the model reads stays.
 */
import { describe, expect, it, vi } from "vitest";
import { createServerAdapter } from "../../src/chat/adapter/server";
import { fitStructuredContent, toolOutputForModel } from "@webmcp-agents/core/internal";
import { createChatCore } from "../../../server/src/handler";
import { LIMITS } from "@webmcp-agents/core/internal";
import type { AgentMessage, AgentStreamPart, ToolOutput } from "@webmcp-agents/core/internal";
import { mockModel } from "@webmcp-agents/server/testing";

/** Over the cap by a margin, measured as the server measures it. */
const big = { products: Array.from({ length: 400 }, (_, i) => ({ id: `p-${i}`, name: `Product number ${i}` })) };
const small = { outcome: "accept", value: "express" };

const withContent = (structuredContent: unknown): ToolOutput =>
  ({ content: [{ type: "text", text: "Found 400 products." }], structuredContent }) as ToolOutput;

describe("structuredContent over the server's cap", () => {
  it("is dropped, the text kept; content within the cap is kept as is", () => {
    expect(JSON.stringify(big).length).toBeGreaterThan(LIMITS.structuredContentBytes);
    const fitted = fitStructuredContent(withContent(big));
    expect("structuredContent" in fitted).toBe(false);
    expect(fitted.content).toEqual([{ type: "text", text: "Found 400 products." }]);
    expect(fitStructuredContent(withContent(small))).toEqual(withContent(small));
    expect("structuredContent" in toolOutputForModel(withContent(big))).toBe(false);
    // not a plain object: the server's record schema refuses it too
    expect("structuredContent" in fitStructuredContent(withContent([1, 2]))).toBe(false);
  });

  it("a stored history with an oversized result is accepted on the next send", async () => {
    const history: AgentMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "Find mugs" }] },
      {
        id: "a1",
        role: "assistant",
        parts: [{ type: "tool", id: "c1", name: "search_products", input: { q: "mug" }, state: "done", output: withContent(big) }],
      },
      { id: "u2", role: "user", parts: [{ type: "text", text: "The blue one" }] },
    ];
    const handler = createChatCore({ model: mockModel([{ text: "Here it is." }]) });
    const bodies: { messages: AgentMessage[] }[] = [];
    const statuses: number[] = [];
    const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") bodies.push(JSON.parse(String(init.body)));
      const res = await handler(new Request(new URL(String(url), "http://x"), init));
      if (init?.method === "POST") statuses.push(res.status);
      return res;
    });
    const adapter = createServerAdapter({ fetch });
    const parts: AgentStreamPart[] = [];
    for await (const p of adapter.run({ messages: history, tools: [], signal: new AbortController().signal, callTool: vi.fn() }))
      parts.push(p);

    expect(statuses).toEqual([200]);
    expect(parts.find((p) => p.type === "error")).toBeUndefined();
    expect(parts.at(-1)).toEqual({ type: "finish", reason: "stop" });
    const sent = bodies[0]!.messages[1]!.parts[0] as Extract<AgentMessage["parts"][number], { type: "tool" }>;
    expect(sent.output?.content).toEqual([{ type: "text", text: "Found 400 products." }]);
    expect("structuredContent" in (sent.output as object)).toBe(false);
    // the stored history itself is not rewritten
    expect((history[1]!.parts[0] as { output: { structuredContent?: unknown } }).output.structuredContent).toBe(big);
  });
});
