import { describe, expect, it } from "vitest";
import {
  BRIDGE_INSTRUCTIONS,
  BRIDGE_LIMITS,
  BRIDGE_TOOLS,
  CALL_PAGE_TOOL,
  END_CALL,
  PAGE_TOOLS,
  pageTools,
  resultForModel,
  runBridgeTool,
} from "../../src/voice/bridge";
import { fakeContext } from "./voice-context";

const textOf = (output: { content: { text?: string }[] }) => output.content.map((c) => c.text).join("\n");

describe("the bridge tools (D35, R-VOICE-4)", () => {
  it("defines page_tools, call_page_tool and end_call, and an instruction line naming each", () => {
    expect(BRIDGE_TOOLS.map((t) => t.name)).toEqual([PAGE_TOOLS, CALL_PAGE_TOOL, END_CALL]);
    expect(BRIDGE_TOOLS[1]!.parameters).toMatchObject({ required: ["name"] });
    expect(BRIDGE_INSTRUCTIONS).toContain("page_tools");
    expect(BRIDGE_INSTRUCTIONS).toContain("call_page_tool");
    expect(BRIDGE_INSTRUCTIONS).toContain("end_call");
  });

  it("never reaches end_call through call_page_tool, nor lists it", async () => {
    const page = fakeContext({ tools: ["view_cart", END_CALL] });
    expect(pageTools(page.context).map((t) => t.name)).toEqual(["view_cart"]);
    const out = await runBridgeTool(page.context, { id: "c1", name: CALL_PAGE_TOOL, input: { name: END_CALL } });
    expect(textOf(out)).toMatch(/^Error \[unavailable\]/);
    expect(page.calls).toEqual([]);
  });

  it("reaches a tool registered after the session started", async () => {
    const page = fakeContext({ tools: ["view_cart"] });
    // the session started with view_cart only; then the page navigated to checkout
    page.register("place_order");

    const listed = await runBridgeTool(page.context, { id: "c1", name: PAGE_TOOLS, input: {} });
    expect((listed.structuredContent as { tools: { name: string }[] }).tools.map((t) => t.name)).toEqual(["view_cart", "place_order"]);
    expect(JSON.parse(textOf(listed))).toEqual(listed.structuredContent);

    const result = await runBridgeTool(page.context, {
      id: "c2",
      name: CALL_PAGE_TOOL,
      input: { name: "place_order", arguments: { express: true } },
    });
    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toBe('Ran place_order with {"express":true}');
    // the call reached the page through context.callTool under the provider's call id, with the real tool's name
    expect(page.ran).toEqual([{ id: "c2", name: "place_order", input: { express: true } }]);
  });

  it("answers unavailable for a tool that is gone, and the session goes on", async () => {
    const page = fakeContext({ tools: ["view_cart", "apply_promo"] });
    page.unregister("apply_promo");
    const bridged = await runBridgeTool(page.context, { id: "c1", name: CALL_PAGE_TOOL, input: { name: "apply_promo" } });
    const direct = await runBridgeTool(page.context, { id: "c2", name: "apply_promo", input: {} });
    for (const output of [bridged, direct]) {
      expect(output.isError).toBe(true);
      expect(textOf(output)).toMatch(/^Error \[unavailable\]:/);
    }
    expect(page.ran).toEqual([]);
    expect(textOf(await runBridgeTool(page.context, { id: "c3", name: "view_cart", input: {} }))).toMatch(/^Ran view_cart/);
  });

  it("applies the agent's tool selection to the direct and the bridged path alike", async () => {
    const page = fakeContext({ tools: ["view_cart", "place_order"], selection: ["view_cart"] });
    expect(pageTools(page.context).map((t) => t.name)).toEqual(["view_cart"]);
    const direct = await runBridgeTool(page.context, { id: "c1", name: "place_order", input: {} });
    const bridged = await runBridgeTool(page.context, { id: "c2", name: CALL_PAGE_TOOL, input: { name: "place_order" } });
    expect(textOf(direct)).toMatch(/^Error \[unavailable\]:/);
    expect(textOf(bridged)).toMatch(/^Error \[unavailable\]:/);
    // both paths asked context.callTool, which enforces the selection: the bridge has no way around it
    expect(page.calls.map((c) => c.name)).toEqual(["place_order", "place_order"]);
    expect(page.ran).toEqual([]);
  });

  it("keeps to the server's allowlist, showing a pinned tool with the server's descriptor", async () => {
    const page = fakeContext({ tools: ["view_cart", "place_order"] });
    const allowlist = [
      { name: "view_cart", description: "The server's words.", inputSchema: { type: "object", properties: { id: { type: "string" } } } },
    ];
    expect(pageTools(page.context, { allowlist })).toEqual([allowlist[0]]);
    const refused = await runBridgeTool(page.context, { id: "c1", name: CALL_PAGE_TOOL, input: { name: "place_order" } }, { allowlist });
    const direct = await runBridgeTool(page.context, { id: "c2", name: "place_order", input: {} }, { allowlist });
    expect(textOf(refused)).toMatch(/^Error \[unavailable\]:/);
    expect(textOf(direct)).toMatch(/^Error \[unavailable\]:/);
    // outside the allowlist nothing reaches the page at all
    expect(page.calls).toEqual([]);
  });

  it("never calls itself or a sub-agent, and asks for a name", async () => {
    const page = fakeContext({ tools: ["view_cart", "delegate_to_billing"] });
    expect(pageTools(page.context).map((t) => t.name)).toEqual(["view_cart"]);
    const self = await runBridgeTool(page.context, { name: CALL_PAGE_TOOL, input: { name: CALL_PAGE_TOOL } });
    const delegate = await runBridgeTool(page.context, { name: CALL_PAGE_TOOL, input: { name: "delegate_to_billing" } });
    const nameless = await runBridgeTool(page.context, { name: CALL_PAGE_TOOL, input: {} });
    expect(textOf(self)).toMatch(/^Error \[unavailable\]:/);
    expect(textOf(delegate)).toMatch(/^Error \[unavailable\]:/);
    expect(textOf(nameless)).toMatch(/^Error \[invalid_input\]:/);
    expect(page.calls).toEqual([]);
  });

  it("gives the model a tool result as text", () => {
    expect(resultForModel({ content: [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }] })).toBe("a\nb");
    expect(resultForModel({ content: [], structuredContent: { total: 3 } })).toBe('{"total":3}');
    expect(resultForModel({ content: [] })).toBe("Done.");
    expect(resultForModel({ content: [], isError: true })).toMatch(/^Error \[failed\]/);
  });

  it("keeps a result within the typed chat's limits: long text cut, oversized structured content dropped", () => {
    const long = resultForModel({ content: [{ type: "text", text: "x".repeat(BRIDGE_LIMITS.text + 500) }] });
    expect(long).toBe(`${"x".repeat(BRIDGE_LIMITS.text)}…(truncated)`);
    const big = { rows: "y".repeat(BRIDGE_LIMITS.structuredContentBytes) };
    expect(resultForModel({ content: [], structuredContent: big })).toBe("Done.");
    expect(resultForModel({ content: [{ type: "text", text: "3 rows." }], structuredContent: big })).toBe("3 rows.");
  });

  it("caps the tool listing as the server caps a tool list: descriptions cut, huge schemas and extra tools left out", async () => {
    const many = Array.from({ length: BRIDGE_LIMITS.tools + 5 }, (_, i) => ({
      name: `tool_${i}`,
      description: i === 0 ? "d".repeat(BRIDGE_LIMITS.description + 10) : `Tool ${i}.`,
      inputSchema: i === 1 ? { type: "object", description: "s".repeat(BRIDGE_LIMITS.schemaBytes) } : { type: "object", properties: {} },
    }));
    const listed = pageTools({ tools: many });
    expect(listed).toHaveLength(BRIDGE_LIMITS.tools);
    expect(listed[0]!.description).toHaveLength(BRIDGE_LIMITS.description);
    expect(listed.some((t) => t.name === "tool_1")).toBe(false);
    const page = fakeContext({ tools: many.map((t) => t.name) });
    const answer = await runBridgeTool(page.context, { id: "c1", name: PAGE_TOOLS, input: {} });
    const body = JSON.parse(textOf(answer)) as { tools: unknown[]; omitted?: number };
    expect(body.tools).toHaveLength(BRIDGE_LIMITS.tools);
    expect(body.omitted).toBe(5);
  });
});
