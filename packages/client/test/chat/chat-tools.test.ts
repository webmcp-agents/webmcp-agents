/**
 * Tools the chat answers itself (design D3, D12): the registry, how its tools are offered beside the page's, and a
 * call answered from outside through `runAgent` and the cloud adapter, whose result reaches the next request.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createServerAdapter } from "../../src/chat/adapter/server";
import { CANCELLED } from "@webmcp-agents/core/internal";
import { type ChatTool, createChatToolRegistry, offeredTools, resolveChatTool, waitForAnswer } from "../../src/chat/session/chat-tools";
import { runAgent } from "../../src/chat/session/run-agent";
import type { AgentMessage, ToolDescriptor, ToolOutput } from "@webmcp-agents/core/internal";

const schema = { type: "object", properties: {} };
const pageTool = (name: string): ToolDescriptor => ({ name, description: `Page ${name}`, inputSchema: schema });
const asking = (name = "ask_choice", extra: Partial<ChatTool> = {}): ChatTool => ({
  name,
  description: "Ask the person to pick one option.",
  inputSchema: schema,
  call: (_call, ctx) => ctx.waitForAnswer(),
  ...extra,
});
const accept: ToolOutput = { content: [{ type: "text", text: "Express" }], structuredContent: { outcome: "accept", value: "express" } };
const say = (t: string): AgentMessage[] => [{ id: "u1", role: "user", parts: [{ type: "text", text: t }] }];

/** A UI message stream response of these chunks. */
const sse = (...chunks: object[]): Response =>
  new Response(`${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createChatToolRegistry", () => {
  it("refuses a taken name, an invalid name and a server tool's name", () => {
    const registry = createChatToolRegistry();
    registry.register(asking());
    expect(() => registry.register(asking())).toThrow(/already registered/);
    expect(() => registry.register(asking("bad name"))).toThrow(/not a valid tool name/);
    expect(() => registry.register(asking("load_skill"))).toThrow(/server answers itself/);
  });

  it("answers a waiting call once, from outside; an unknown or answered id is false", async () => {
    const registry = createChatToolRegistry();
    const waiting = waitForAnswer(registry, "c1", new AbortController().signal);
    expect(registry.waiting()).toEqual(["c1"]);
    expect(registry.answer("c1", accept)).toBe(true);
    expect(registry.answer("c1", accept)).toBe(false);
    expect(registry.answer("c9", accept)).toBe(false);
    expect(await waiting).toBe(accept);
    expect(registry.waiting()).toEqual([]);
  });

  it("cancel resolves waiting calls with their own cancelled output; an abort does the same", async () => {
    const registry = createChatToolRegistry();
    const cancelOutcome: ToolOutput = { content: [{ type: "text", text: "Dismissed." }], structuredContent: { outcome: "cancel" } };
    const a = waitForAnswer(registry, "a", new AbortController().signal, { cancelled: cancelOutcome });
    const b = waitForAnswer(registry, "b", new AbortController().signal);
    expect(registry.cancel()).toEqual(["a", "b"]);
    expect(await a).toBe(cancelOutcome);
    expect(await b).toEqual({ content: [{ type: "text", text: CANCELLED }], isError: true });

    const stop = new AbortController();
    const c = waitForAnswer(registry, "c", stop.signal);
    stop.abort();
    expect(await c).toMatchObject({ isError: true });
    expect(registry.waiting()).toEqual([]);
  });

  it("tells subscribers when calls start and stop waiting", async () => {
    const registry = createChatToolRegistry();
    const seen: string[][] = [];
    const off = registry.subscribe(() => seen.push([...registry.waiting()]));
    const waiting = waitForAnswer(registry, "c1", new AbortController().signal);
    registry.answer("c1", accept);
    await waiting;
    off();
    expect(seen).toEqual([["c1"], []]);
  });
});

describe("offered and resolved beside the page's tools", () => {
  it("appends chat tools after the page's, drops server names, and lets a page tool shadow a non-reserved one", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const registry = createChatToolRegistry();
    registry.register(asking("ask_choice"));
    registry.register(asking("show_table"));
    registry.register(asking("voice_mode", { reserved: true }));
    const page = [pageTool("get_cart"), pageTool("show_table"), pageTool("voice_mode"), pageTool("load_skill")];

    expect(offeredTools(page, registry).map((t) => t.name)).toEqual(["get_cart", "show_table", "ask_choice", "voice_mode"]);
    // the page's show_table is the one offered and called; the reserved voice_mode is always the chat's
    expect(offeredTools(page, registry).find((t) => t.name === "show_table")?.description).toBe("Page show_table");
    expect(resolveChatTool("show_table", page, registry)).toBeUndefined();
    expect(resolveChatTool("voice_mode", page, registry)?.reserved).toBe(true);
    expect(resolveChatTool("ask_choice", page, registry)?.name).toBe("ask_choice");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"show_table"'));
  });
});

describe("runAgent with chat tools", () => {
  it("a chat-answered call waits awaiting-answer, resolves from outside, and its result reaches the next request", async () => {
    const registry = createChatToolRegistry();
    registry.register(asking());
    // whatever shows the call (a component) answers it once it waits
    registry.subscribe(() => {
      for (const id of registry.waiting()) queueMicrotask(() => registry.answer(id, accept));
    });
    const bodies: { messages: AgentMessage[]; tools: ToolDescriptor[] }[] = [];
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? sse({ type: "tool-input-available", toolCallId: "c1", toolName: "ask_choice", input: { options: ["standard", "express"] } })
        : sse({ type: "text-delta", id: "t", delta: "Express it is." });
    });
    const phases: unknown[] = [];

    const result = await runAgent({
      adapter: createServerAdapter({ fetch: fetch as typeof globalThis.fetch }),
      messages: say("Ship my order"),
      signal: new AbortController().signal,
      listTools: async () => [pageTool("get_cart")],
      chatTools: registry,
      onToolPhase: (p) => phases.push(p),
    });

    expect(result.reason).toBe("stop");
    expect(phases).toEqual([{ id: "c1", name: "ask_choice", state: "awaiting-answer" }]);
    expect(bodies[0]!.tools.map((t) => t.name)).toEqual(["get_cart", "ask_choice"]);
    const answered = bodies[1]!.messages.flatMap((m) => m.parts).find((p) => p.type === "tool");
    expect(answered).toMatchObject({ id: "c1", state: "done", output: accept });
    expect(result.steps).toEqual([expect.objectContaining({ tool: "ask_choice", state: "done", output: accept })]);
    expect(result.text).toBe("Express it is.");
  });

  it("Stop answers a waiting call with its cancelled output and ends the run", async () => {
    const registry = createChatToolRegistry();
    registry.register(asking());
    const stop = new AbortController();
    registry.subscribe(() => {
      if (registry.waiting().length) queueMicrotask(() => stop.abort());
    });
    const fetch = vi.fn(async () => sse({ type: "tool-input-available", toolCallId: "c1", toolName: "ask_choice", input: {} }));
    const result = await runAgent({
      adapter: createServerAdapter({ fetch: fetch as typeof globalThis.fetch }),
      messages: say("Ship my order"),
      signal: stop.signal,
      listTools: async () => [],
      chatTools: registry,
    });
    expect(result.reason).toBe("aborted");
    expect(registry.waiting()).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("a chat tool that throws answers Error [failed], and a server tool name never runs as a page tool", async () => {
    const registry = createChatToolRegistry();
    registry.register(
      asking("ask_choice", {
        call: async () => {
          throw new Error("bad input");
        },
      }),
    );
    const bodies: { messages: AgentMessage[] }[] = [];
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? sse(
            { type: "tool-input-available", toolCallId: "c1", toolName: "ask_choice", input: {} },
            { type: "tool-input-available", toolCallId: "c2", toolName: "load_skill", input: { name: "x" } },
          )
        : sse({ type: "text-delta", id: "t", delta: "Sorry." });
    });
    await runAgent({
      adapter: createServerAdapter({ fetch: fetch as typeof globalThis.fetch }),
      messages: say("Ship my order"),
      signal: new AbortController().signal,
      listTools: async () => [pageTool("load_skill")],
      chatTools: registry,
    });
    const calls = bodies[1]!.messages.flatMap((m) => m.parts).filter((p) => p.type === "tool");
    expect(calls).toEqual([
      expect.objectContaining({
        id: "c1",
        state: "error",
        output: expect.objectContaining({ content: [{ type: "text", text: "Error [failed]: bad input" }] }),
      }),
      expect.objectContaining({
        id: "c2",
        state: "error",
        output: expect.objectContaining({ content: [expect.objectContaining({ text: expect.stringContaining("Error [unavailable]") })] }),
      }),
    ]);
  });
});
