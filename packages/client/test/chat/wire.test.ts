import { convertToModelMessages } from "ai";
import { describe, expect, it, vi } from "vitest";
import { createServerAdapter } from "../../src/chat/adapter/server";
import { MAX_TOOL_TEXT, readParts, toUIMessages } from "@webmcp-agents/core/internal";
import { createChatCore } from "../../../server/src/handler";
import type { AgentMessage, AgentStreamPart } from "@webmcp-agents/core/internal";
import { mockModel } from "@webmcp-agents/server/testing";

const out = (text: string) => ({ content: [{ type: "text", text }] });

describe("toUIMessages", () => {
  const history: AgentMessage[] = [
    { id: "u1", role: "user", parts: [{ type: "text", text: "Buy a mug" }] },
    {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "reasoning", text: "", providerMetadata: { anthropic: { signature: "sig" } } },
        { type: "tool", id: "c1", name: "add_to_cart", input: { qty: 1 }, state: "done", output: out("x".repeat(MAX_TOOL_TEXT + 10)) },
        { type: "tool", id: "c2", name: "checkout", input: {}, state: "cancelled" },
        { type: "tool", id: "c3", name: "apply_promo", input: {}, state: "error", error: "Error: bad code" },
      ],
    },
  ];

  it("maps text, reasoning and every tool state", () => {
    const [, assistant] = toUIMessages(history);
    expect(assistant!.parts).toMatchObject([
      { type: "reasoning", providerMetadata: { anthropic: { signature: "sig" } } },
      { type: "dynamic-tool", toolCallId: "c1", state: "output-available" },
      { type: "dynamic-tool", toolCallId: "c2", state: "output-error", errorText: "Error [cancelled]: Cancelled by the user." },
      { type: "dynamic-tool", toolCallId: "c3", state: "output-error", errorText: "Error: bad code" },
    ]);
    const text = JSON.stringify((assistant!.parts[1] as { output: unknown }).output);
    expect(text).toContain("…(truncated)");
  });

  it("skips messages left empty (a reply stopped before it began)", () => {
    expect(toUIMessages([...history, { id: "a2", role: "assistant", parts: [] }])).toHaveLength(2);
  });

  it("round-trips through convertToModelMessages into tool calls and results", async () => {
    const model = await convertToModelMessages(toUIMessages(history));
    const roles = model.map((m) => m.role);
    expect(roles).toEqual(["user", "assistant", "tool"]);
    expect(JSON.stringify(model[1])).toContain('"toolCallId":"c1"');
    expect(JSON.stringify(model[2])).toContain('"toolCallId":"c3"');
  });
});

describe("readParts", () => {
  it("turns a real handler's stream into text deltas, streamed then signed reasoning, and complete tool calls", async () => {
    const model = mockModel([
      { reasoning: { text: "thinking", signature: "abc" }, text: "On it. ", calls: [{ id: "c1", name: "add_to_cart", input: { qty: 2 } }] },
    ]);
    const res = await createChatCore({ model })(
      new Request("http://x/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "two please" }] }],
          tools: [{ name: "add_to_cart", description: "Add", inputSchema: { type: "object", properties: { qty: { type: "number" } } } }],
        }),
      }),
    );
    const parts: AgentStreamPart[] = [];
    for await (const p of readParts(res.body!, "a1")) parts.push(p);
    expect(parts).toEqual([
      { type: "reasoning-start", messageId: "a1", id: "r1" },
      { type: "reasoning-delta", messageId: "a1", id: "r1", delta: "thinking" },
      { type: "reasoning", messageId: "a1", id: "r1", text: "thinking", providerMetadata: { anthropic: { signature: "abc" } } },
      { type: "text-delta", messageId: "a1", delta: "On " },
      { type: "text-delta", messageId: "a1", delta: "it. " },
      { type: "tool-call", messageId: "a1", id: "c1", name: "add_to_cart", input: { qty: 2 } },
    ]);
  });

  it("streams a thought as it comes: its start, each delta, then the whole signed thought under the same id", async () => {
    const chunks = [
      { type: "start-step" },
      { type: "reasoning-start", id: "r1" },
      { type: "reasoning-delta", id: "r1", delta: "Check " },
      { type: "reasoning-delta", id: "r1", delta: "" },
      { type: "reasoning-delta", id: "r1", delta: "the cart." },
      { type: "reasoning-end", id: "r1", providerMetadata: { anthropic: { signature: "sig" } } },
      { type: "text-delta", id: "t1", delta: "Done." },
    ];
    const sse = `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`;
    const parts: AgentStreamPart[] = [];
    for await (const p of readParts(new Response(sse).body!, "a1")) parts.push(p);
    expect(parts).toEqual([
      { type: "reasoning-start", messageId: "a1", id: "r1" },
      { type: "reasoning-delta", messageId: "a1", id: "r1", delta: "Check " },
      { type: "reasoning-delta", messageId: "a1", id: "r1", delta: "the cart." },
      { type: "reasoning", messageId: "a1", id: "r1", text: "Check the cart.", providerMetadata: { anthropic: { signature: "sig" } } },
      { type: "text-delta", messageId: "a1", delta: "Done." },
    ]);
  });

  it("an end with no start (a server that sends only the end) is a finished thought without an id", async () => {
    const sse = `data: ${JSON.stringify({ type: "reasoning-end", id: "r9" })}\n\ndata: [DONE]\n\n`;
    const parts: AgentStreamPart[] = [];
    for await (const p of readParts(new Response(sse).body!, "a1")) parts.push(p);
    expect(parts).toEqual([{ type: "reasoning", messageId: "a1", text: "", providerMetadata: undefined }]);
  });

  it("handles events split across chunks and error chunks", async () => {
    const sse = 'data: {"type":"text-delta","id":"t","delta":"Hi"}\n\ndata: {"type":"err' + 'or","errorText":"nope"}\n\ndata: [DONE]\n\n';
    const bytes = new TextEncoder().encode(sse);
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, 20));
        c.enqueue(bytes.slice(20));
        c.close();
      },
    });
    const parts: AgentStreamPart[] = [];
    for await (const p of readParts(body, "m")) parts.push(p);
    expect(parts).toEqual([
      { type: "text-delta", messageId: "m", delta: "Hi" },
      { type: "error", error: "nope" },
    ]);
  });

  describe("a model error's code (D18)", () => {
    const errorOf = async (errorText: string): Promise<AgentStreamPart | undefined> => {
      const sse = `data: ${JSON.stringify({ type: "error", errorText })}\n\ndata: [DONE]\n\n`;
      for await (const p of readParts(new Response(sse).body!, "m")) return p;
      return undefined;
    };

    it("parses the prefix into code, error and detail", async () => {
      expect(await errorOf("Error [provider_auth]: The AI provider rejected the server's API key.\n401 Invalid API Key")).toEqual({
        type: "error",
        code: "provider_auth",
        error: "The AI provider rejected the server's API key.",
        detail: "401 Invalid API Key",
      });
    });

    it("keeps every line after the first in the detail, and leaves it out when there is none", async () => {
      expect(await errorOf("Error [model_unavailable]: Not offered.\n400 Unsupported model\nDid you mean x?")).toMatchObject({
        detail: "400 Unsupported model\nDid you mean x?",
      });
      expect(await errorOf("Error [rate_limited]: Slow down.")).toEqual({ type: "error", code: "rate_limited", error: "Slow down." });
    });

    it("reads a code the catalog does not have as unknown", async () => {
      expect(await errorOf("Error [teapot]: Short and stout.")).toEqual({ type: "error", code: "unknown", error: "Short and stout." });
    });

    it("gives text without the prefix (an older server) no code", async () => {
      expect(await errorOf("The AI provider is having trouble right now.")).toEqual({
        type: "error",
        error: "The AI provider is having trouble right now.",
      });
    });
  });
});

/** A UI message stream body of these chunks. */
const stream = (...chunks: object[]): ReadableStream<Uint8Array> =>
  new Response(`${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`).body!;

const collect = async (body: ReadableStream<Uint8Array>): Promise<AgentStreamPart[]> => {
  const parts: AgentStreamPart[] = [];
  for await (const p of readParts(body, "a1")) parts.push(p);
  return parts;
};

describe("a quoted message (D1, D19)", () => {
  const quoted: AgentMessage = {
    id: "u1",
    role: "user",
    parts: [
      { type: "quote", text: "Stoneware, 350 ml.", source: { path: "/products/mug" } },
      { type: "quote", text: "Hand wash", shortened: true },
      { type: "text", text: "is this dishwasher safe?" },
    ],
  };

  it("writes each quote as a data-quote part, in order, before the text", () => {
    const [user] = toUIMessages([quoted]);
    expect(user!.parts).toEqual([
      { type: "data-quote", data: { text: "Stoneware, 350 ml.", source: { path: "/products/mug" } } },
      { type: "data-quote", data: { text: "Hand wash", shortened: true } },
      { type: "text", text: "is this dishwasher safe?" },
    ]);
    expect(toUIMessages([quoted], { forRendering: true })[0]!.parts.map((p) => p.type)).toEqual(["data-quote", "data-quote", "text"]);
  });

  it("never merges a quote into the person's text for the model", async () => {
    const [user] = await convertToModelMessages(toUIMessages([quoted]));
    expect(JSON.stringify(user)).toContain("is this dishwasher safe?");
    expect(JSON.stringify(user)).not.toContain("Stoneware");
  });
});

describe("a call the server answered (D23)", () => {
  const call = { type: "tool-input-available", toolCallId: "c1", toolName: "load_skill", input: { name: "returns-policy" } };
  const stub = { content: [{ type: "text", text: "Loaded skill: returns-policy" }] };

  it("follows its tool-call with a tool-result, and a failure with a tool-error", async () => {
    expect(await collect(stream(call, { type: "tool-output-available", toolCallId: "c1", output: stub }))).toEqual([
      // a skill load runs on the server (D11)
      { type: "tool-call", messageId: "a1", id: "c1", name: "load_skill", input: { name: "returns-policy" }, runsOn: "server" },
      { type: "tool-result", id: "c1", output: stub },
    ]);
    expect(
      (await collect(stream(call, { type: "tool-output-error", toolCallId: "c1", errorText: "Error [unavailable]: gone" }))).at(-1),
    ).toEqual({
      type: "tool-error",
      id: "c1",
      error: "Error [unavailable]: gone",
    });
  });

  it("wraps a plain output as text, and skips preliminary outputs and calls it never handed over", async () => {
    const parts = await collect(
      stream(
        call,
        { type: "tool-output-available", toolCallId: "c1", output: "partial", preliminary: true },
        { type: "tool-output-available", toolCallId: "c1", output: "Loaded skill: returns-policy" },
        { type: "tool-input-available", toolCallId: "p1", toolName: "web_search", input: {}, providerExecuted: true },
        { type: "tool-output-available", toolCallId: "p1", output: "results", providerExecuted: true },
        { type: "tool-output-available", toolCallId: "nope", output: "stray" },
      ),
    );
    expect(parts.slice(1)).toEqual([
      { type: "tool-result", id: "c1", output: { content: [{ type: "text", text: "Loaded skill: returns-policy" }] } },
    ]);
  });

  it("is recorded as done by the cloud adapter and never handed to callTool", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          stream(
            call,
            { type: "tool-output-available", toolCallId: "c1", output: stub },
            { type: "text-delta", id: "t", delta: "Returns take 30 days." },
          ),
        ),
    );
    const callTool = vi.fn();
    const adapter = createServerAdapter({ fetch: fetch as typeof globalThis.fetch });
    const parts: AgentStreamPart[] = [];
    for await (const p of adapter.run({
      messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "how do returns work?" }] }],
      tools: [],
      signal: new AbortController().signal,
      callTool,
    })) {
      parts.push(p);
    }
    expect(callTool).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(parts).toContainEqual({ type: "tool-result", id: "c1", output: stub });
    expect(parts.at(-1)).toEqual({ type: "finish", reason: "stop" });
  });
});

describe("a call the agent server ran (D10, D11)", () => {
  const marked = { "webmcp-agents": { server: true } };

  it("reads its call as the server's and its { sealed, display } output as the display, keeping the sealed copy", async () => {
    const parts = await collect(
      stream(
        {
          type: "tool-input-available",
          toolCallId: "s1",
          toolName: "check_stock",
          input: { slug: "tee" },
          providerExecuted: true,
          providerMetadata: marked,
        },
        { type: "tool-output-available", toolCallId: "s1", output: { sealed: "v1.k.i.d", display: "12 in stock" }, providerExecuted: true },
      ),
    );
    expect(parts).toEqual([
      { type: "tool-call", messageId: "a1", id: "s1", name: "check_stock", input: { slug: "tee" }, runsOn: "server" },
      { type: "tool-result", id: "s1", output: { content: [{ type: "text", text: "12 in stock" }] }, sealed: "v1.k.i.d" },
    ]);
  });

  it("a confirm-gated call carries its sealed input; one with a refused input answers its error at once", async () => {
    const confirm = { "webmcp-agents": { server: true, confirm: true, sealedInput: "v1.a.b.c" } };
    const refused = { "webmcp-agents": { server: true, confirm: true, error: "Error [invalid_input]: bad" } };
    const parts = await collect(
      stream(
        {
          type: "tool-input-available",
          toolCallId: "r1",
          toolName: "refund_order",
          input: {},
          providerExecuted: true,
          providerMetadata: confirm,
        },
        {
          type: "tool-input-available",
          toolCallId: "r2",
          toolName: "refund_order",
          input: {},
          providerExecuted: true,
          providerMetadata: refused,
        },
      ),
    );
    expect(parts[0]).toMatchObject({ type: "tool-call", id: "r1", runsOn: "server", serverConfirm: true, sealedInput: "v1.a.b.c" });
    expect(parts.slice(1)).toEqual([
      { type: "tool-call", messageId: "a1", id: "r2", name: "refund_order", input: {}, runsOn: "server" },
      { type: "tool-error", id: "r2", error: "Error [invalid_input]: bad" },
    ]);
  });

  it("a confirmed call's result at the start of the next response is read, though this response never called it", async () => {
    const parts = await collect(
      stream({ type: "tool-output-available", toolCallId: "r1", output: { sealed: "v1.x.y.z" }, providerExecuted: true }),
    );
    expect(parts).toEqual([{ type: "tool-result", id: "r1", output: { content: [] }, sealed: "v1.x.y.z" }]);
  });
});
