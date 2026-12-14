import { defineWebTool } from "@webmcp-agents/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "../src/agent";
import { agentToolsFor, catalogIds } from "../src/server/allowlist";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import type { ToolDescriptor } from "../src/types";
import { chatRequest, mockModel, readChatStream } from "@webmcp-agents/testing/server";

const t = (name: string, description = `The page's ${name}.`): ToolDescriptor => ({
  name,
  description,
  inputSchema: { type: "object", properties: {} },
});
const openProduct = defineWebTool({
  id: "open_product",
  description: "Open one product's page (pinned on the server).",
  inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  execute: () => "ok",
});
const checkout = defineWebAgent({ id: "checkout", instructions: "Check out.", tools: ["apply_promo", "pay"] });
const shopper = defineWebAgent({
  id: "shopper",
  instructions: "Shop.",
  tools: [openProduct, "add_to_cart"],
  agents: [checkout],
});
const page = [t("open_product", "Whatever the page says."), t("add_to_cart"), t("checkout"), t("apply_promo"), t("pay")];
const URL_ = "http://localhost/api/agents/chat";

const contextOf = (agents: ReturnType<typeof defineWebAgent>[]) => {
  const map = new Map<string, ReturnType<typeof defineWebAgent>>();
  const visit = (a: ReturnType<typeof defineWebAgent>) => {
    map.set(a.id, a);
    a.agents.forEach(visit);
  };
  agents.forEach(visit);
  return { agents: map, catalog: catalogIds(map.values()) };
};

const names = (tools: readonly { name: string }[]) => tools.map((x) => x.name);

describe("agentToolsFor", () => {
  it("pins a WebTool object's description and schema, whatever the page sends", () => {
    const tools = agentToolsFor(shopper, page, contextOf([shopper]));
    expect(tools.find((x) => x.name === "open_product")).toEqual({
      name: "open_product",
      description: "Open one product's page (pinned on the server).",
      inputSchema: openProduct.jsonSchema,
    });
  });

  it("allows a tool listed by id with the page's own descriptor", () => {
    expect(agentToolsFor(shopper, page, contextOf([shopper])).find((x) => x.name === "add_to_cart")).toEqual(t("add_to_cart"));
  });

  it("leaves out a page tool the agent does not list", () => {
    expect(names(agentToolsFor(shopper, page, contextOf([shopper])))).toEqual(["open_product", "add_to_cart"]);
  });

  it("offers a page tool the agent lists only while the page offers it", () => {
    expect(names(agentToolsFor(shopper, [t("add_to_cart")], contextOf([shopper])))).toEqual(["add_to_cart"]);
  });

  it("gives a sub-agent its own list, not its parent's", () => {
    expect(names(agentToolsFor(checkout, page, contextOf([shopper])))).toEqual(["apply_promo", "pay"]);
  });

  it("with no agents registered, offers every page tool", () => {
    expect(names(agentToolsFor(undefined, page, contextOf([])))).toEqual(names(page));
  });

  it("with agents registered but none named, offers the union of their lists", () => {
    expect(names(agentToolsFor(undefined, page, contextOf([shopper])))).toEqual(["open_product", "add_to_cart", "apply_promo", "pay"]);
  });

  it("drops delegate tools from the page: the chat core rebuilds them", () => {
    expect(names(agentToolsFor(undefined, [t("delegate_to_admin"), t("x")], contextOf([])))).toEqual(["x"]);
  });

  describe("chat UI components (R-UI-8)", () => {
    const ui = [t("ask_choice"), t("show_card")];

    it("allows the chat's components for an agent that lists its tools, without listing them", () => {
      expect(names(agentToolsFor(shopper, [...page, ...ui], contextOf([shopper])))).toEqual([
        "open_product",
        "add_to_cart",
        "ask_choice",
        "show_card",
      ]);
    });

    it("narrows them by the agent's `ui`", () => {
      const narrow = defineWebAgent({ id: "narrow", instructions: "x", tools: [openProduct, "add_to_cart"], ui: ["ask_choice"] });
      expect(names(agentToolsFor(narrow, [...page, ...ui], contextOf([narrow])))).toEqual(["open_product", "add_to_cart", "ask_choice"]);
    });

    it("never offers a component the chat does not send", () => {
      const wants = defineWebAgent({ id: "wants", instructions: "x", tools: [], ui: ["show_table"] });
      expect(names(agentToolsFor(wants, ui, contextOf([wants])))).toEqual([]);
    });

    it("knows a custom component an agent's `ui` names", () => {
      const seats = defineWebAgent({ id: "seats", instructions: "x", tools: [], ui: ["show_seat_map"] });
      expect(names(agentToolsFor(seats, [t("show_seat_map"), t("other")], contextOf([seats])))).toEqual(["show_seat_map"]);
    });

    it("narrows them for an agent without a tools list too", () => {
      const open = defineWebAgent({ id: "open", instructions: "x", ui: ["show_card"] });
      expect(names(agentToolsFor(open, [t("a"), ...ui], contextOf([open])))).toEqual(["a", "show_card"]);
    });
  });
});

describe("the agent server's allowlist", () => {
  afterEach(() => vi.restoreAllMocks());

  const serve = (model: ReturnType<typeof mockModel>, agents?: ReturnType<typeof defineWebAgent>[]) =>
    createWebMCPAgentServer({ ...(agents && { agents }), models: { fast: model }, session: false, env: {} });

  it("offers the model the agent's tools, pinned descriptions in place", async () => {
    const model = mockModel([{ text: "hi" }]);
    await readChatStream(
      await serve(model, [shopper]).fetch(chatRequest({ messages: ["hi"], tools: page, agent: "shopper" }, { url: URL_ })),
    );
    const offered = model.calls[0]!.tools as { name: string; description?: string }[];
    expect(names(offered)).toEqual(["open_product", "add_to_cart", "delegate_to_checkout"]);
    expect(offered[0]!.description).toBe("Open one product's page (pinned on the server).");
  });

  it("runs a sub-agent's step under its own id with its own tools", async () => {
    const model = mockModel([{ text: "done" }]);
    await readChatStream(
      await serve(model, [shopper]).fetch(chatRequest({ messages: ["pay"], tools: page, agent: "checkout" }, { url: URL_ })),
    );
    expect(names(model.calls[0]!.tools as { name: string }[])).toEqual(["apply_promo", "pay"]);
    const system = JSON.stringify(model.calls[0]!.prompt);
    expect(system).toContain("Check out.");
    expect(system).not.toContain("Shop.");
  });

  it("refuses an unknown agent id with 400 before any model call", async () => {
    const model = mockModel([]);
    const res = await serve(model, [shopper]).fetch(chatRequest({ messages: ["hi"], tools: page, agent: "admin" }, { url: URL_ }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "bad_request", reason: "unknown_agent" });
    expect(model.calls).toHaveLength(0);
  });

  it("answers a call to a tool outside the agent's list with Error [unavailable]", async () => {
    const model = mockModel([{ calls: [{ name: "checkout", input: {} }] }]);
    const parts = await readChatStream(
      await serve(model, [shopper]).fetch(chatRequest({ messages: ["buy"], tools: page, agent: "shopper" }, { url: URL_ })),
    );
    const failed = parts.find((p) => p.type === "other" && p.chunk.type === "tool-input-error");
    expect(failed?.chunk.errorText).toMatch(/^Error \[unavailable\]: Tool "checkout"/);
  });

  it("with no agents, offers every page tool and says so once in development", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const model = mockModel([{ text: "hi" }]);
    const server = serve(model);
    await readChatStream(await server.fetch(chatRequest({ messages: ["hi"], tools: page }, { url: URL_ })));
    expect(names(model.calls[0]!.tools as { name: string }[])).toEqual(names(page));
    expect(
      info.mock.calls.filter(([line]) => line === "[webmcp-agents] No agents registered: the model can use every page tool."),
    ).toHaveLength(1);
  });
});
