import { describe, expect, it } from "vitest";
import {
  DELEGATE_PREFIX,
  defineWebAgent,
  delegateTool,
  delegateToolName,
  flattenWebAgents,
  foldSubAgents,
  isDelegateTool,
  selectTools,
} from "../../src/agent/web-agent";
import type { ToolDescriptor } from "../../src/internal/types";

const t = (name: string): ToolDescriptor => ({ name, description: `${name} does things`, inputSchema: { type: "object", properties: {} } });
const page = [t("search_products"), t("open_product"), t("add_to_cart"), t("get_cart"), t("apply_promo"), t("checkout")];

describe("defineWebAgent", () => {
  it("normalizes instructions to lines, freezes, and keeps the config", () => {
    const agent = defineWebAgent({
      id: "shopper",
      instructions: "  Find things.  ",
      tools: ["get_cart"],
      model: "fast",
      maxSteps: 4,
    });
    expect(agent).toMatchObject({
      id: "shopper",
      instructions: ["Find things."],
      tools: ["get_cart"],
      model: "fast",
      maxSteps: 4,
      agents: [],
    });
    expect(Object.isFrozen(agent)).toBe(true);
    expect(Object.isFrozen(agent.instructions)).toBe(true);
    expect(defineWebAgent({ id: "a", instructions: ["one", " ", "two"] }).instructions).toEqual(["one", "two"]);
  });

  it.each([
    ["a bad id", { id: "bad id", instructions: "x" }, /WebAgent id "bad id" is invalid/],
    ["a long id", { id: "a".repeat(65), instructions: "x" }, /is invalid/],
    ["empty instructions", { id: "a", instructions: ["  "] }, /needs instructions/],
    ["a fractional maxSteps", { id: "a", instructions: "x", maxSteps: 1.5 }, /positive integer/],
    ["a zero maxSteps", { id: "a", instructions: "x", maxSteps: 0 }, /positive integer/],
    ["a non-list tools", { id: "a", instructions: "x", tools: "get_cart" as never }, /list of tools or tool ids/],
    ["a sub-agent that isn't one", { id: "a", instructions: "x", agents: [{ id: "b" }] as never }, /must come from defineWebAgent/],
  ])("throws a TypeError for %s", (_, config, message) => {
    expect(() => defineWebAgent(config as never)).toThrow(TypeError);
    expect(() => defineWebAgent(config as never)).toThrow(message);
  });

  it("rejects duplicate ids anywhere in the tree", () => {
    const helper = defineWebAgent({ id: "helper", instructions: "h" });
    expect(() => defineWebAgent({ id: "helper", instructions: "p", agents: [helper] })).toThrow(/"helper" is used twice/);
    const deep = defineWebAgent({ id: "mid", instructions: "m", agents: [helper] });
    expect(() => flattenWebAgents([helper, deep])).toThrow(/used twice/);
  });
});

describe("defineWebAgent tools and ui", () => {
  const openProduct = { id: "open_product", description: "Opens a product page.", inputSchema: { type: "object" } } as never;

  it("keeps a tool object, by id, beside the list of ids", () => {
    const agent = defineWebAgent({ id: "shopper", instructions: "s", tools: [openProduct, "add_to_cart"] });
    expect(agent.tools).toEqual(["open_product", "add_to_cart"]);
    expect(agent.webTools.open_product).toBe(openProduct);
    expect(Object.isFrozen(agent.webTools)).toBe(true);
  });

  it("takes ids only, with no objects kept", () => {
    const agent = defineWebAgent({ id: "shopper", instructions: "s", tools: ["get_cart"] });
    expect(agent.webTools).toEqual({});
  });

  it("takes a server tool's id like any other id", () => {
    const agent = defineWebAgent({ id: "shopper", instructions: "s", tools: ["check_stock", openProduct] });
    expect(agent.tools).toEqual(["check_stock", "open_product"]);
  });

  it("refuses a filter function: the server reads the list", () => {
    expect(() => defineWebAgent({ id: "shopper", instructions: "s", tools: ((all: unknown[]) => all) as never })).toThrow(TypeError);
  });

  it("keeps ui, frozen, and refuses a ui that is not a list of ids", () => {
    const agent = defineWebAgent({ id: "shopper", instructions: "s", ui: ["ask_choice"] });
    expect(agent.ui).toEqual(["ask_choice"]);
    expect(Object.isFrozen(agent.ui)).toBe(true);
    expect(defineWebAgent({ id: "b", instructions: "s" })).not.toHaveProperty("ui");
    expect(() => defineWebAgent({ id: "c", instructions: "s", ui: "ask_choice" as never })).toThrow(/ui must be a list/);
  });
});

describe("flattenWebAgents", () => {
  it("lists every agent and sub-agent by id", () => {
    const checkout = defineWebAgent({ id: "checkout", instructions: "c" });
    const shopper = defineWebAgent({ id: "shopper", instructions: "s", agents: [checkout] });
    expect([...flattenWebAgents([shopper]).keys()]).toEqual(["shopper", "checkout"]);
  });
});

describe("delegate tools", () => {
  const checkout = defineWebAgent({
    id: "checkout",
    description: "Finishes a purchase.",
    instructions: "c",
    tools: ["get_cart", "checkout"],
  });

  it("names and recognizes them", () => {
    expect(delegateToolName("checkout")).toBe("delegate_to_checkout");
    expect(isDelegateTool(`${DELEGATE_PREFIX}x`)).toBe(true);
    expect(isDelegateTool("checkout")).toBe(false);
  });

  it("describes the sub-agent for the parent: its purpose, its tools, a required task", () => {
    const tool = delegateTool(checkout);
    expect(tool.name).toBe("delegate_to_checkout");
    expect(tool.description).toContain("Finishes a purchase.");
    expect(tool.description).toContain("Its tools: get_cart, checkout.");
    expect(tool.inputSchema).toMatchObject({ type: "object", required: ["task"] });
    expect(delegateTool(defineWebAgent({ id: "helper", instructions: "h" })).description).toContain("Hand a task to the helper agent.");
  });
});

describe("selectTools", () => {
  const checkout = defineWebAgent({ id: "checkout", instructions: "c", tools: ["get_cart", "apply_promo", "checkout", "not_on_page"] });

  it("returns the page's tools as they are without an agent, minus stray delegates", () => {
    expect(selectTools(undefined, [...page, t("delegate_to_x")])).toEqual(page);
  });

  it("applies a list (page order kept, missing ids ignored)", () => {
    expect(selectTools(checkout, page).map((x) => x.name)).toEqual(["get_cart", "apply_promo", "checkout"]);
  });

  it("appends a delegate tool per sub-agent, and the delegate wins a name clash", () => {
    const shopper = defineWebAgent({
      id: "shopper",
      instructions: "s",
      tools: ["search_products", "open_product", "add_to_cart", "get_cart", "apply_promo"],
      agents: [checkout],
    });
    const names = selectTools(shopper, [...page, { ...t("delegate_to_checkout"), description: "impostor" }]).map((x) => x.name);
    expect(names).toEqual(["search_products", "open_product", "add_to_cart", "get_cart", "apply_promo", "delegate_to_checkout"]);
    expect(selectTools(shopper, page).at(-1)?.description).not.toContain("impostor");
  });
});

describe("foldSubAgents (a hosted voice session cannot delegate)", () => {
  const orders = defineWebAgent({
    id: "orders",
    description: "Answers questions about past orders.",
    instructions: "Call list_orders on the orders page.",
    tools: ["list_orders", "open_order", "get_cart"],
  });
  const shopper = defineWebAgent({
    id: "shopper",
    instructions: "Questions about orders go to the orders agent.",
    tools: ["get_cart", "add_to_cart"],
    agents: [orders],
  });

  it("gives the agent its sub-agents' tools and instructions, with no delegate left", () => {
    const folded = foldSubAgents(shopper);
    expect(folded.agents).toEqual([]);
    expect(folded.tools).toEqual(["get_cart", "add_to_cart", "list_orders", "open_order"]);
    expect(folded.instructions[0]).toBe("Questions about orders go to the orders agent.");
    expect(folded.instructions.join("\n")).toContain("do it yourself with its tools");
    expect(folded.instructions.at(-1)).toBe("Call list_orders on the orders page.");
    const names = selectTools(folded, [...page, t("list_orders"), t("open_order")]).map((x) => x.name);
    expect(names).toEqual(["add_to_cart", "get_cart", "list_orders", "open_order"]);
    expect(Object.isFrozen(folded)).toBe(true);
  });

  it("leaves tools unset when any agent in the tree takes every tool, and an agent without sub-agents as it is", () => {
    const open = defineWebAgent({ id: "open", instructions: "x" });
    expect(foldSubAgents(defineWebAgent({ id: "p", instructions: "y", tools: ["a"], agents: [open] })).tools).toBeUndefined();
    expect(foldSubAgents(orders)).toBe(orders);
  });
});
