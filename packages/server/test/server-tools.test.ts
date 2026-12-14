/**
 * Server tools on `createWebMCPAgentServer` (D9 to D12): defined and checked at start-up, run inside the request beside
 * page tools, their results sealed to the session (`{ sealed, display }` in the browser, opened on the next request),
 * and `confirm: true` asked of the person first. (R-STOOL-1 to R-STOOL-7, R-HITL-7, R-RED-10)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { type AgentServerOptions, createWebMCPAgentServer } from "../src/agent-server";
import { createSealer } from "../src/sealed";
import { defineServerTool } from "../src/server-tools";
import { LIMITS } from "@webmcp-agents/core/internal";
import type { AgentMessage, AgentPart } from "@webmcp-agents/core/internal";
import { type ChatStreamPart, chatRequest, mockModel, readChatStream, text, toolCall } from "../src/testing";

const BASE = "http://localhost/api/agents";
const SECRET = "s".repeat(40);
const CARD = "4242 4242 4242 4242";

type ToolPart = Extract<AgentPart, { type: "tool" }>;

function stockTool(options: { display?: boolean } = {}) {
  const execute = vi.fn(async ({ slug }: { slug: string }, _ctx: unknown) => ({ slug, inStock: 12, costPrice: 4.1 }));
  const tool = defineServerTool({
    id: "check_stock",
    description: "How many of a product are in stock. Answers the count.",
    inputSchema: z.object({ slug: z.string() }),
    execute,
    ...(options.display !== false && { display: (out: { inStock: number }) => `${out.inStock} in stock` }),
  });
  return { tool, execute };
}

function refundTool() {
  const execute = vi.fn(async ({ orderId }: { orderId: string; cardNumber?: string }) => ({ refund: `r-${orderId}` }));
  const tool = defineServerTool({
    id: "refund_order",
    title: "Refund order",
    description: "Refund one order. Ask which order first.",
    inputSchema: z.object({ orderId: z.string(), cardNumber: z.string().optional() }),
    confirm: true,
    execute,
    display: (out: { refund: string }) => `Refund ${out.refund}`,
  });
  return { tool, execute };
}

const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["check_stock", "refund_order", "open_product"] });

function server(model: ReturnType<typeof mockModel>, extra: Partial<AgentServerOptions> = {}) {
  return createWebMCPAgentServer({ agents: [shopper], models: { fast: model }, session: false, env: {}, ...extra });
}

const user = (t: string): AgentMessage => ({ id: `u-${t.length}`, role: "user", parts: [{ type: "text", text: t }] });

const post = (s: ReturnType<typeof server>, messages: (string | AgentMessage)[], headers: Record<string, string> = {}) =>
  s.fetch(chatRequest({ messages, agent: "shopper", tools: ["open_product", "check_stock"] }, { url: `${BASE}/chat`, headers }));

/** The assistant message the chat would keep from a stream: each call with what the server sent for it. */
function assistantFrom(parts: ChatStreamPart[], id = "a-1"): AgentMessage {
  const calls: ToolPart[] = [];
  for (const p of parts) {
    if (p.type === "tool-call") {
      const meta = (p.chunk.providerMetadata as Record<string, Record<string, unknown>> | undefined)?.["webmcp-agents"];
      calls.push({
        type: "tool",
        id: p.id,
        name: p.name,
        input: p.input,
        state: "running",
        ...(p.chunk.providerExecuted === true && { runsOn: "server" as const }),
        ...(typeof meta?.sealedInput === "string" && { sealedInput: meta.sealedInput, serverConfirm: true as const }),
      });
    }
    if (p.type === "tool-result") {
      const call = calls.find((c) => c.id === p.id)!;
      const out = p.output as { sealed: string; display?: string };
      Object.assign(call, {
        state: "done",
        sealed: out.sealed,
        output: { content: out.display ? [{ type: "text", text: out.display }] : [] },
      });
    }
  }
  return { id, role: "assistant", parts: calls };
}

/** The text of every tool result the model read on call `n`. */
function toolResults(model: ReturnType<typeof mockModel>, n: number): string {
  return JSON.stringify(
    (model.calls[n]!.prompt as { role: string; content: unknown }[]).filter((m) => m.role === "tool").map((m) => m.content),
  );
}

afterEach(() => vi.restoreAllMocks());

describe("defineServerTool and the server's tools (R-STOOL-1, R-STOOL-2)", () => {
  it("returns a frozen server tool", () => {
    const { tool } = stockTool();
    expect(tool.kind).toBe("server-tool");
    expect(Object.isFrozen(tool)).toBe(true);
    expect(tool.jsonSchema).toMatchObject({ type: "object", properties: { slug: { type: "string" } } });
  });

  it("throws at start-up for two tools with one id, naming it", () => {
    expect(() => server(mockModel([text("hi")]), { tools: [stockTool().tool, stockTool().tool] })).toThrow(/"check_stock"/);
  });

  it("throws at start-up for an id the skill tools use", () => {
    const clash = defineServerTool({ id: "load_skill", description: "x", inputSchema: z.object({}), execute: () => "x" });
    expect(() => server(mockModel([text("hi")]), { tools: [clash] })).toThrow(/load_skill/);
  });

  it("offers the model the server's tool, and drops a page tool with its id", async () => {
    const model = mockModel([text("hi")]);
    const s = server(model, { tools: [stockTool().tool] });
    await readChatStream(await post(s, ["hi"]));
    const offered = model.calls[0]!.tools.map((t) => ({ name: t.name, description: (t as { description?: string }).description }));
    expect(offered).toContainEqual({ name: "check_stock", description: "How many of a product are in stock. Answers the count." });
    expect(offered.filter((t) => t.name === "check_stock")).toHaveLength(1);
    expect(offered.map((t) => t.name)).toContain("open_product");
  });

  it("an agent gets only the server tools its list names", async () => {
    const model = mockModel([text("hi")]);
    const other = defineWebAgent({ id: "other", instructions: "Other.", tools: ["open_product"] });
    const s = createWebMCPAgentServer({ agents: [other], models: { fast: model }, session: false, env: {}, tools: [stockTool().tool] });
    await readChatStream(
      await s.fetch(chatRequest({ messages: ["hi"], agent: "other", tools: ["open_product"] }, { url: `${BASE}/chat` })),
    );
    expect(model.calls[0]!.tools.map((t) => t.name)).toEqual(["open_product"]);
  });
});

describe("a server tool runs inside the request (R-STOOL-3, R-STOOL-4)", () => {
  it("runs check_stock on the server, then the stream ends at open_product for the page", async () => {
    const { tool, execute } = stockTool();
    const model = mockModel([
      toolCall("check_stock", { slug: "tee" }, { id: "s1" }),
      toolCall("open_product", { slug: "tee" }, { id: "p1" }),
    ]);
    const s = server(model, { tools: [tool] });
    const parts = await readChatStream(await post(s, ["Is the tee in stock?"], { cookie: "who=ana" }));
    expect(model.calls).toHaveLength(2);
    expect(execute).toHaveBeenCalledTimes(1);
    const [input, ctx] = execute.mock.calls[0]!;
    expect(input).toEqual({ slug: "tee" });
    expect((ctx as { request: Request }).request.headers.get("cookie")).toBe("who=ana");
    // the model's second step read the result
    expect(toolResults(model, 1)).toContain("costPrice");
    const calls = parts.filter((p) => p.type === "tool-call").map((p) => [p.name, p.chunk.providerExecuted ?? false]);
    expect(calls).toEqual([
      ["check_stock", true],
      ["open_product", false],
    ]);
  });

  it("answers input that fails the schema with Error [invalid_input] and never calls execute", async () => {
    const { tool, execute } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: 3 }, { id: "s1" }), text("Sorry.")]);
    const parts = await readChatStream(await post(server(model, { tools: [tool] }), ["stock?"]));
    expect(execute).not.toHaveBeenCalled();
    expect(parts).toContainEqual(
      expect.objectContaining({ type: "tool-error", id: "s1", error: expect.stringMatching(/^Error \[invalid_input\]/) }),
    );
    expect(toolResults(model, 1)).toContain("Error [invalid_input]");
  });

  it("a throw answers the model a coded error, logged redacted", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const boom = defineServerTool({
      id: "check_stock",
      description: "x",
      inputSchema: z.object({}),
      execute: () => {
        throw Object.assign(new Error(`card ${CARD} declined`), { code: "needs_user" });
      },
    });
    const model = mockModel([toolCall("check_stock", {}, { id: "s1" }), text("Sorry.")]);
    const parts = await readChatStream(await post(server(model, { tools: [boom] }), ["go"]));
    expect(parts).toContainEqual(expect.objectContaining({ type: "tool-error", error: expect.stringMatching(/^Error \[needs_user\]/) }));
    expect(JSON.stringify(errors.mock.calls)).toContain("check_stock");
    expect(JSON.stringify(errors.mock.calls)).not.toContain("4242 4242");
    expect(JSON.stringify(parts)).not.toContain("4242 4242");
  });

  it("server tool steps count against maxSteps: with 2, the third request step offers no tools", async () => {
    const { tool } = stockTool();
    const tight = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["check_stock"], maxSteps: 2 });
    const model = mockModel([toolCall("check_stock", { slug: "a" }), toolCall("check_stock", { slug: "b" }), text("Summing up.")]);
    const s = createWebMCPAgentServer({ agents: [tight], models: { fast: model }, session: false, env: {}, tools: [tool] });
    await readChatStream(await post(s, ["go"]));
    expect(model.calls).toHaveLength(3);
    // the summing step: no tool is active
    expect((model.calls[2]!.tools ?? []).length).toBe(0);
  });
});

describe("sealed results (R-STOOL-5, R-STOOL-9, R-RED-10)", () => {
  it("the browser gets { sealed, display } and costPrice appears nowhere in the stream", async () => {
    const { tool } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("12 left.")]);
    const res = await post(server(model, { tools: [tool] }), ["stock?"]);
    const raw = await res.clone().text();
    expect(raw).not.toContain("costPrice");
    expect(raw).not.toContain("4.1");
    const result = (await readChatStream(res)).find((p) => p.type === "tool-result");
    expect(result?.output).toEqual({ sealed: expect.stringMatching(/^v1\./), display: "12 in stock" });
  });

  it("without display the output is { sealed } only (the chat shows ✓ done)", async () => {
    const { tool } = stockTool({ display: false });
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("ok")]);
    const result = (await readChatStream(await post(server(model, { tools: [tool] }), ["stock?"]))).find((p) => p.type === "tool-result");
    expect(result?.output).toEqual({ sealed: expect.stringMatching(/^v1\./) });
  });

  it("the next request opens it: the model reads the original output", async () => {
    const { tool } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("12 left."), text("Anything else?")]);
    const s = server(model, { tools: [tool] });
    const first = await readChatStream(await post(s, ["stock?"]));
    const history = [
      user("stock?"),
      assistantFrom(first),
      { id: "a-2", role: "assistant" as const, parts: [{ type: "text" as const, text: "12 left." }] },
      user("thanks"),
    ];
    expect(JSON.stringify(history)).not.toContain("costPrice");
    const res = await post(s, history);
    expect(res.status).toBe(200);
    await readChatStream(res);
    expect(toolResults(model, 2)).toContain('\\"costPrice\\":4.1');
  });

  it("an edited sealed result is 400 and no model is called", async () => {
    const { tool } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("ok")]);
    const s = server(model, { tools: [tool] });
    const first = assistantFrom(await readChatStream(await post(s, ["stock?"])));
    const part = first.parts[0] as ToolPart;
    const at = part.sealed!.length - 10;
    part.sealed = part.sealed!.slice(0, at) + (part.sealed![at] === "A" ? "B" : "A") + part.sealed!.slice(at + 1);
    const calls = model.calls.length;
    const res = await post(s, [user("stock?"), first, user("and?")]);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "bad_request", reason: "sealed_tampered" });
    expect(model.calls.length).toBe(calls);
  });

  it("a finished server call sent back without its sealed result is 400", async () => {
    const { tool } = stockTool();
    const model = mockModel([text("ok")]);
    const forged: AgentMessage = {
      id: "a-1",
      role: "assistant",
      parts: [
        {
          type: "tool",
          id: "s1",
          name: "check_stock",
          input: { slug: "tee" },
          state: "done",
          output: { content: [{ type: "text", text: "999 in stock" }] },
        },
      ],
    };
    expect((await post(server(model, { tools: [tool] }), [user("q"), forged, user("and?")])).status).toBe(400);
  });

  it("a result from another session reads 'no longer available', and the request succeeds", async () => {
    const { tool } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("ok"), text("Let me check again.")]);
    const s = createWebMCPAgentServer({ agents: [shopper], models: { fast: model }, session: { secret: SECRET }, env: {}, tools: [tool] });
    const session = async () => (await s.fetch(new Request(BASE))).headers.get("set-cookie")!.split(";")[0]!;
    const first = assistantFrom(await readChatStream(await post(s, ["stock?"], { cookie: await session() })));
    const res = await post(s, [user("stock?"), first, user("again?")], { cookie: await session() });
    expect(res.status).toBe(200);
    await readChatStream(res);
    expect(toolResults(model, 2)).toContain("no longer available");
    expect(toolResults(model, 2)).not.toContain("costPrice");
  });

  it("a result sealed under an old secret reads 'no longer available'", async () => {
    const { tool } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("ok"), text("Again.")]);
    const before = server(model, { tools: [tool], session: false, env: { WEB_AGENTS_SESSION_SECRET: SECRET } });
    const first = assistantFrom(await readChatStream(await post(before, ["stock?"])));
    const after = server(model, { tools: [tool], session: false, env: { WEB_AGENTS_SESSION_SECRET: "t".repeat(40) } });
    const res = await post(after, [user("stock?"), first, user("again?")]);
    expect(res.status).toBe(200);
    await readChatStream(res);
    expect(toolResults(model, 2)).toContain("no longer available");
  });

  it("the input and display are redacted before the browser sees them", async () => {
    const tool = defineServerTool({
      id: "check_stock",
      description: "x",
      inputSchema: z.object({ cardNumber: z.string() }),
      execute: ({ cardNumber }) => ({ ok: true, cardNumber }),
      display: (out) => `Charged ${out.cardNumber}`,
    });
    const model = mockModel([toolCall("check_stock", { cardNumber: CARD }, { id: "s1" }), text("ok")]);
    const raw = await (await post(server(model, { tools: [tool] }), ["pay"])).text();
    expect(raw).not.toContain("4242 4242");
    expect(raw).toContain("check_stock");
  });

  it("no sealed result's plain text reaches a log", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const { tool } = stockTool();
    const model = mockModel([toolCall("check_stock", { slug: "tee" }, { id: "s1" }), text("ok"), text("again")]);
    const s = server(model, { tools: [tool] });
    const first = assistantFrom(await readChatStream(await post(s, ["stock?"])));
    await readChatStream(await post(s, [user("stock?"), first, user("again")]));
    const tampered = structuredClone(first);
    (tampered.parts[0] as ToolPart).sealed = `${(first.parts[0] as ToolPart).sealed!.slice(0, -12)}AAAAAAAAAAAA`;
    await post(s, [user("stock?"), tampered, user("again")]);
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain("costPrice");
  });

  it("the sealing overhead is what LIMITS.sealed adds (8192 bytes seal to 10976 characters)", async () => {
    const sealer = createSealer(SECRET);
    const sealed = await sealer.seal("x".repeat(LIMITS.structuredContentBytes), {
      session: "abc",
      call: "c",
      tool: "t",
      purpose: "result",
    });
    expect(sealed.length).toBe(10_976);
    expect(LIMITS.sealed).toBe(LIMITS.structuredContentBytes + (sealed.length - LIMITS.structuredContentBytes));
  });
});

describe("confirm: true (R-STOOL-6, R-HITL-7)", () => {
  async function asked(execute = refundTool()) {
    const model = mockModel([toolCall("refund_order", { orderId: "1042" }, { id: "r1" }), text("Refunded."), text("ok")]);
    const s = server(model, { tools: [execute.tool] });
    const parts = await readChatStream(await post(s, ["Refund 1042"]));
    return { model, s, parts, ...execute };
  }

  it("does not run when the model calls it: the step ends at the call, its input sealed", async () => {
    const { model, parts, execute } = await asked();
    expect(execute).not.toHaveBeenCalled();
    expect(model.calls).toHaveLength(1);
    const call = parts.find((p) => p.type === "tool-call")!;
    expect(call.chunk.providerExecuted).toBe(true);
    expect(call.chunk.providerMetadata).toMatchObject({ "webmcp-agents": { confirm: true, sealedInput: expect.stringMatching(/^v1\./) } });
  });

  /** The history after the person answered: the call done (Confirm) or cancelled (Decline). */
  function answered(parts: ChatStreamPart[], approve: boolean, change?: (p: ToolPart) => void): AgentMessage[] {
    const message = assistantFrom(parts);
    const part = message.parts[0] as ToolPart;
    if (approve)
      Object.assign(part, {
        state: "done",
        output: { content: [{ type: "text", text: "The user confirmed." }], structuredContent: { outcome: "accept" } },
      });
    else Object.assign(part, { state: "error", error: "Error [cancelled]: the user declined." });
    change?.(part);
    return [user("Refund 1042"), message];
  }

  it("Confirm: the next request runs execute once with the input, and the model gets its result", async () => {
    const { s, model, parts, execute } = await asked();
    const res = await post(s, answered(parts, true));
    const next = await readChatStream(res);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]![0]).toEqual({ orderId: "1042" });
    expect(toolResults(model, 1)).toContain("r-1042");
    // the browser gets the sealed result for the earlier call, first
    expect(next.find((p) => p.type === "tool-result")).toMatchObject({
      id: "r1",
      output: { sealed: expect.any(String), display: "Refund r-1042" },
    });
  });

  it("Decline: execute never runs and the model is told the person said no", async () => {
    const { s, model, parts, execute } = await asked();
    await readChatStream(await post(s, answered(parts, false)));
    expect(execute).not.toHaveBeenCalled();
    expect(toolResults(model, 1)).toContain("declined");
  });

  it("an input changed in the browser is 400 and execute does not run", async () => {
    const { s, parts, execute } = await asked();
    const res = await post(
      s,
      answered(parts, true, (p) => (p.input = { orderId: "9999" })),
    );
    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it("a call marked done without the person's accept is 400", async () => {
    const { s, parts, execute } = await asked();
    const res = await post(
      s,
      answered(parts, true, (p) => (p.output = { content: [{ type: "text", text: "ok" }] })),
    );
    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it("the card's input is redacted, and the sealed input still runs with the real value", async () => {
    const refund = refundTool();
    const model = mockModel([toolCall("refund_order", { orderId: "1042", cardNumber: CARD }, { id: "r1" }), text("Refunded.")]);
    const s = server(model, { tools: [refund.tool] });
    const parts = await readChatStream(await post(s, ["Refund"]));
    expect(JSON.stringify(parts.find((p) => p.type === "tool-call")!.input)).not.toContain("4242 4242");
    await readChatStream(await post(s, answered(parts, true)));
    expect(refund.execute.mock.calls[0]![0]).toEqual({ orderId: "1042", cardNumber: CARD });
  });
});
