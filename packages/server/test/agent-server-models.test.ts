import { afterEach, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { selectTools } from "@webmcp-agents/core/internal";
import { createWebMCPAgentServer } from "../src/agent-server";
import { createChatCore } from "../src/handler";
import { resolveServerModels } from "../src/server-models";
import { chatRequest, mockModel, readChatStream } from "../src/testing";

const URL_ = "http://localhost/api/agents/chat";
const post = (body: Record<string, unknown>) => chatRequest({ messages: ["hi"], ...body }, { url: URL_ });

afterEach(() => vi.restoreAllMocks());

describe("server models by name (R-CMODEL-1)", () => {
  it("makes the first entry the default and lists the names in order", () => {
    const server = createWebMCPAgentServer({
      models: { fast: { provider: "openai", model: "luna-5.6" }, smart: { provider: "anthropic", model: "claude-sonnet-5-5" } },
      session: false,
      env: { OPENAI_API_KEY: "sk-openai-0123456789", ANTHROPIC_API_KEY: "sk-ant-0123456789" },
    });
    expect(server.manifest.chat).toEqual({ enabled: true, models: ["fast", "smart"], default: "fast" });
  });

  it("stops the server on a provider that does not exist, with the closest one", () => {
    expect(() =>
      createWebMCPAgentServer({ models: { fast: { provider: "openaii" as "openai", model: "luna-5.6" } }, session: false, env: {} }),
    ).toThrow('Unknown provider "openaii". Did you mean "openai"?');
  });

  it("refuses a bad name, an empty list and an empty model id at start-up", () => {
    expect(() => resolveServerModels({ "bad name": { provider: "openai", model: "x" } }, {}, "anthropic/x")).toThrow(/is invalid/);
    expect(() => resolveServerModels({}, {}, "anthropic/x")).toThrow(/models is empty/);
    expect(() => resolveServerModels({ fast: { provider: "openai", model: " " } }, {}, "anthropic/x")).toThrow(/has no model id/);
  });

  it("reads a gateway model as its vendor id, and the default from WEB_AGENTS_MODEL without models", () => {
    expect(resolveServerModels({ g: { provider: "gateway", model: "zai/glm-5" } }, { AI_GATEWAY_API_KEY: "k" }, "x")[0]).toMatchObject({
      model: "zai/glm-5",
      enabled: true,
    });
    expect(resolveServerModels(undefined, { WEB_AGENTS_MODEL: "openai/gpt-5.5" }, "anthropic/claude-opus-5-5")).toEqual([
      { name: "default", model: "openai/gpt-5.5", enabled: false, message: expect.stringContaining("OPENAI_API_KEY") },
    ]);
  });

  it("keeps a model entry's own output cap, and refuses one that is not a positive integer", () => {
    const [fast] = resolveServerModels({ fast: { provider: "openai", model: "gpt-5.5", maxOutputTokens: 4096 } }, {}, "x");
    expect(fast).toMatchObject({ name: "fast", model: "openai/gpt-5.5", maxOutputTokens: 4096 });
    expect(resolveServerModels({ fast: { provider: "openai", model: "gpt-5.5" } }, {}, "x")[0]).not.toHaveProperty("maxOutputTokens");
    expect(() => resolveServerModels({ fast: { provider: "openai", model: "x", maxOutputTokens: 0 } }, {}, "x")).toThrow(
      /maxOutputTokens must be a positive integer/,
    );
  });

  it("sends the request's model cap to the model, over the handler's default", async () => {
    const model = mockModel([{ text: "ok" }]);
    const chat = createChatCore({ model, env: {} }, { maxOutputTokensOf: () => 4096 });
    await readChatStream(await chat(post({})));
    expect(model.calls[0]!.options.maxOutputTokens).toBe(4096);
  });

  it("runs the default model when the request names none, and the named one when it does", async () => {
    const fast = mockModel([{ text: "fast" }]);
    const smart = mockModel([{ text: "smart" }]);
    const server = createWebMCPAgentServer({ models: { fast, smart }, session: false, env: {} });
    await readChatStream(await server.fetch(post({})));
    await readChatStream(await server.fetch(post({ model: "smart" })));
    expect([fast.calls.length, smart.calls.length]).toEqual([1, 1]);
  });

  it("answers an unknown name with 400 model_not_allowed and the names, and calls no model (R-CMODEL-3)", async () => {
    const fast = mockModel([]);
    const server = createWebMCPAgentServer({ models: { fast, smart: mockModel([]) }, session: false, env: {} });
    const res = await server.fetch(post({ model: "smrt" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "model_not_allowed",
      message: 'This server has no model named "smrt". Its models: fast, smart.',
      allowed: ["fast", "smart"],
    });
    expect(fast.calls).toHaveLength(0);
    // a provider id is not a name either
    expect((await server.fetch(post({ model: "openai/gpt-5.5" }))).status).toBe(400);
  });

  it("runs an agent's own model when it names a server model", async () => {
    const fast = mockModel([{ text: "fast" }]);
    const smart = mockModel([{ text: "smart" }]);
    const checkout = defineWebAgent({ id: "checkout", instructions: "Pay.", model: "smart" });
    const server = createWebMCPAgentServer({ agents: [checkout], models: { fast, smart }, session: false, env: {} });
    await readChatStream(await server.fetch(post({ agent: "checkout", model: "fast" })));
    expect([fast.calls.length, smart.calls.length]).toEqual([0, 1]);
  });

  it("names a missing key once in the log, turns chat off in the manifest, and answers 503 (R-SRV-9)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const server = createWebMCPAgentServer({ models: { fast: { provider: "openai", model: "luna-5.6" } }, session: false, env: {} });
    expect(server.manifest.chat.enabled).toBe(false);
    const named = warn.mock.calls.filter(([line]) => String(line).includes("OPENAI_API_KEY"));
    expect(named).toHaveLength(1);
    const res = await server.fetch(post({}));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("chat_disabled");
    expect(JSON.stringify(server.manifest)).not.toContain("OPENAI_API_KEY");
  });
});

describe("an agent's own model (D20, R-AGENT-8) and its tools (R-AGENT-2)", () => {
  it("refuses to start when an agent names a model the server does not define, naming the agent, the name and the models", () => {
    const checkout = defineWebAgent({ id: "checkout", instructions: "Pay.", model: "smrt" });
    const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", agents: [checkout] });
    expect(() =>
      createWebMCPAgentServer({ agents: [shopper], models: { fast: mockModel([]), smart: mockModel([]) }, session: false, env: {} }),
    ).toThrow('[webmcp-agents] The agent "checkout" names the model "smrt", which this server does not define. Its models: fast, smart.');
  });

  it("starts when every agent's model is one of the server's", () => {
    const checkout = defineWebAgent({ id: "checkout", instructions: "Pay.", model: "smart" });
    expect(() =>
      createWebMCPAgentServer({ agents: [checkout], models: { fast: mockModel([]), smart: mockModel([]) }, session: false, env: {} }),
    ).not.toThrow();
  });

  it("names only the server's models: a bare claude- id is refused at start, a server name that looks like one is fine", () => {
    const bare = defineWebAgent({ id: "bare", instructions: "Shop.", model: "claude-sonnet-5-5" });
    expect(() => createWebMCPAgentServer({ agents: [bare], models: { fast: mockModel([]) }, session: false, env: {} })).toThrow(
      '[webmcp-agents] The agent "bare" names the model "claude-sonnet-5-5", which this server does not define. Its models: fast.',
    );
    const named = defineWebAgent({ id: "named", instructions: "Shop.", model: "claude-fast" });
    expect(() =>
      createWebMCPAgentServer({ agents: [named], models: { "claude-fast": mockModel([]) }, session: false, env: {} }),
    ).not.toThrow();
  });

  it("refuses a provider id as an agent's model, and a tools function, where the agent is defined", () => {
    expect(() => defineWebAgent({ id: "checkout", instructions: "Pay.", model: "openai/gpt-5.5" })).toThrow(TypeError);
    expect(() => defineWebAgent({ id: "shopper", instructions: "Shop.", tools: (() => []) as never })).toThrow(TypeError);
  });

  it("filters the page's tools by the agent's list", () => {
    const page = ["get_cart", "checkout"].map((name) => ({ name, description: name, inputSchema: { type: "object" as const } }));
    const agent = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["get_cart"] });
    expect(selectTools(agent, page).map((t) => t.name)).toEqual(["get_cart"]);
  });
});
