/**
 * Server tools as the chat sees them (D11, D12): the cloud adapter keeps a server call's sealed result and never hands
 * it to the page, a `confirm: true` call waits for the person in the chat and its answer goes with the next request,
 * run events say where each call ran, and an on-device run skips server tools with one note.
 * (R-ORIGIN-2, R-RUN-5, R-STOOL-6, R-STOOL-7, R-HITL-7)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createServerAdapter } from "../../src/chat/adapter/server";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { createWebMCPAgentServer } from "@webmcp-agents/server";
import { defineServerTool } from "@webmcp-agents/server";
import { createChatToolRegistry } from "../../src/chat/session/chat-tools";
import { runAgent } from "../../src/chat/session/run-agent";
import { type AgentRunEvent, onAgentRun } from "../../src/chat/session/run-events";
import { answerServerCall } from "../../src/chat/session/server-confirm";
import type { AgentMessage, AgentStreamPart, ToolDescriptor } from "@webmcp-agents/core/internal";
import { mockAdapter } from "../../src/testing";
import { mockModel, text, toolCall } from "@webmcp-agents/server/testing";

const BASE = "http://localhost/api/agents";
const tools: ToolDescriptor[] = [{ name: "open_product", description: "Open a product.", inputSchema: { type: "object", properties: {} } }];
const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["check_stock", "refund_order", "open_product"] });
const user: AgentMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "Is the tee in stock? Open it." }] };

function setup(steps: Parameters<typeof mockModel>[0]) {
  const stock = vi.fn(async ({ slug }: { slug: string }) => ({ slug, inStock: 12, costPrice: 4.1 }));
  const refund = vi.fn(async ({ orderId }: { orderId: string }) => ({ refund: `r-${orderId}` }));
  const model = mockModel(steps);
  const server = createWebMCPAgentServer({
    agents: [shopper],
    models: { fast: model },
    session: false,
    env: {},
    tools: [
      defineServerTool({
        id: "check_stock",
        description: "Stock.",
        inputSchema: z.object({ slug: z.string() }),
        execute: stock,
        display: (o) => `${o.inStock} in stock`,
      }),
      defineServerTool({
        id: "refund_order",
        description: "Refund.",
        inputSchema: z.object({ orderId: z.string() }),
        confirm: true,
        execute: refund,
      }),
    ],
  });
  const bodies: { messages: AgentMessage[] }[] = [];
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") bodies.push(JSON.parse(String(init.body)));
    return server.fetch(new Request(new URL(String(url), BASE), init));
  });
  return { adapter: createServerAdapter({ api: `${BASE}/chat`, fetch }), model, stock, refund, bodies };
}

afterEach(() => vi.restoreAllMocks());

describe("the cloud adapter with server tools (D10, D11)", () => {
  it("records a server call done with its sealed result, never runs it on the page, and sends it back", async () => {
    const { adapter, bodies } = setup([
      toolCall("check_stock", { slug: "tee" }, { id: "s1" }),
      toolCall("open_product", {}, { id: "p1" }),
      text("Opened."),
    ]);
    const callTool = vi.fn(async (_call: { name: string }) => ({ content: [{ type: "text" as const, text: "Opened the tee." }] }));
    const parts: AgentStreamPart[] = [];
    for await (const p of adapter.run({ messages: [user], tools, agent: shopper, signal: new AbortController().signal, callTool }))
      parts.push(p);
    expect(callTool).toHaveBeenCalledTimes(1);
    expect(callTool.mock.calls[0]![0]).toMatchObject({ name: "open_product" });
    expect(parts.find((p) => p.type === "tool-call" && p.id === "s1")).toMatchObject({ runsOn: "server" });
    expect(parts.find((p) => p.type === "tool-call" && p.id === "p1")).not.toHaveProperty("runsOn");
    expect(parts.find((p) => p.type === "tool-result" && p.id === "s1")).toMatchObject({
      output: { content: [{ type: "text", text: "12 in stock" }] },
      sealed: expect.stringMatching(/^v1\./),
    });
    const sent = bodies[1]!.messages.flatMap((m) => m.parts).find((p) => p.type === "tool" && p.id === "s1");
    expect(sent).toMatchObject({ state: "done", runsOn: "server", sealed: expect.stringMatching(/^v1\./) });
    expect(JSON.stringify(bodies)).not.toContain("costPrice");
  });

  it("says it runs server tools; a provider's own executed tool is still not ours", () => {
    expect(createServerAdapter().serverTools).toBe(true);
  });
});

describe("run events say where each call ran (R-ORIGIN-2, R-RUN-5)", () => {
  it("check_stock server, then open_product page, in call order", async () => {
    const { adapter } = setup([
      toolCall("check_stock", { slug: "tee" }, { id: "s1" }),
      toolCall("open_product", {}, { id: "p1" }),
      text("Opened."),
    ]);
    const events: AgentRunEvent[] = [];
    const off = onAgentRun((e) => events.push(e));
    try {
      // the page tool runs through core (no page here: it answers an error, still a page call)
      const run = runAgent({
        adapter,
        agent: shopper,
        messages: [user],
        signal: new AbortController().signal,
        listTools: async () => tools,
      });
      await run;
    } finally {
      off();
    }
    const toolEvents = events.filter((e) => e.type === "tool-start" || e.type === "tool-finish");
    expect(toolEvents.map((e) => `${e.type} ${"tool" in e ? e.tool : ""} ${"runsOn" in e ? e.runsOn : ""}`)).toEqual([
      "tool-start check_stock server",
      "tool-finish check_stock server",
      "tool-start open_product page",
      "tool-finish open_product page",
    ]);
    const finish = toolEvents.find((e) => e.type === "tool-finish" && e.tool === "check_stock");
    expect(JSON.stringify(finish)).not.toContain("costPrice");
  });
});

describe("confirm: true through the chat (D12, R-STOOL-6, R-HITL-7)", () => {
  async function waitFor(check: () => boolean) {
    for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5));
    expect(check()).toBe(true);
  }

  it("parks the call awaiting-answer; the answer goes with the next request, which runs it once", async () => {
    const { adapter, refund, bodies } = setup([toolCall("refund_order", { orderId: "1042" }, { id: "r1" }), text("Refunded.")]);
    const registry = createChatToolRegistry();
    const phases: string[] = [];
    const run = runAgent({
      adapter,
      agent: shopper,
      messages: [user],
      signal: new AbortController().signal,
      listTools: async () => tools,
      chatTools: registry,
      onToolPhase: (p) => phases.push(`${p.name} ${p.state}`),
    });
    await waitFor(() => registry.waiting().includes("r1"));
    expect(phases).toEqual(["refund_order awaiting-answer"]);
    expect(refund).not.toHaveBeenCalled();
    // a click that is not the person's answers nothing
    expect(answerServerCall(registry, { id: "r1", name: "refund_order" }, true, new Event("click"))).toBe(false);
    expect(answerServerCall(registry, { id: "r1", name: "refund_order" }, true, { isTrusted: true })).toBe(false);
    expect(registry.waiting()).toContain("r1");
    registry.answer("r1", { content: [{ type: "text", text: "The user confirmed." }], structuredContent: { outcome: "accept" } });
    const result = await run;
    expect(result.reason).toBe("stop");
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund.mock.calls[0]![0]).toEqual({ orderId: "1042" });
    const part = result.messages.flatMap((m) => m.parts).find((p) => p.type === "tool" && p.id === "r1");
    expect(part).toMatchObject({ state: "done", sealed: expect.stringMatching(/^v1\./), runsOn: "server" });
    expect(bodies).toHaveLength(2);
  });

  it("without a chat to ask in, the call answers needs_user and nothing runs", async () => {
    const { adapter, refund } = setup([toolCall("refund_order", { orderId: "1042" }, { id: "r1" }), text("Please confirm in the chat.")]);
    const result = await runAgent({
      adapter,
      agent: shopper,
      messages: [user],
      signal: new AbortController().signal,
      listTools: async () => tools,
    });
    expect(refund).not.toHaveBeenCalled();
    expect(result.steps.find((s) => s.id === "r1")).toMatchObject({ state: "error", error: expect.stringMatching(/needs_user/) });
  });
});

describe("on-device runs skip server tools (R-STOOL-7)", () => {
  it("the model is not offered check_stock, and the console says so once per agent", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const local = mockAdapter([text("Hi.")]);
    const offered: string[][] = [];
    const adapter = {
      ...local,
      run: (req: Parameters<typeof local.run>[0]) => {
        offered.push(req.tools.map((t) => t.name));
        return local.run(req);
      },
    };
    const agent = defineWebAgent({ id: "local-shopper", instructions: "Shop.", tools: ["check_stock", "open_product"] });
    for (let i = 0; i < 2; i++) {
      await runAgent({ adapter, agent, messages: [user], signal: new AbortController().signal, listTools: async () => tools });
    }
    expect(offered[0]).toEqual(["open_product"]);
    const notes = info.mock.calls.filter((c) => String(c[0]).includes("local-shopper"));
    expect(notes).toHaveLength(1);
    expect(String(notes[0]![0])).toContain('"check_stock"');
    expect(String(notes[0]![0])).toMatch(/no server in the loop/);
  });
});
