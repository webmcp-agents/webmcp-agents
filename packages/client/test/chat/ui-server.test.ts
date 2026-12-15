/**
 * R-UI-8 on the server: catalog tools arrive in `tools` like page tools, so the handler's allowlist filters them and
 * they count toward `LIMITS.tools`. Nothing on the server knows the catalog.
 */
import { describe, expect, it } from "vitest";
import { createChatCore } from "../../../server/src/handler";
import { LIMITS } from "@webmcp-agents/core/internal";
import { catalog } from "../../src/chat/ui";
import type { AgentMessage, ToolDescriptor } from "@webmcp-agents/core/internal";
import { mockModel, readChatStream } from "@webmcp-agents/server/testing";

const user: AgentMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "Which shipping?" }] };
const getCart: ToolDescriptor = { name: "get_cart", description: "Read the cart.", inputSchema: { type: "object", properties: {} } };
/** The descriptors the chat sends for the built-in catalog (what `offeredTools` appends). */
const catalogTools: ToolDescriptor[] = catalog.map((c) => ({
  name: c.id,
  description: c.description,
  inputSchema: c.inputSchema as Record<string, unknown>,
}));
const post = (body: unknown) =>
  new Request("http://localhost/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const offered = (model: ReturnType<typeof mockModel>): string[] =>
  ((model.doStreamCalls[0]?.tools ?? []) as { name: string }[]).map((t) => t.name).sort();

describe("the UI catalog on the server", () => {
  it("every built-in schema passes the request schema (names, descriptions, schema size)", async () => {
    const model = mockModel([{ text: "ok" }]);
    const res = await createChatCore({ model })(post({ messages: [user], tools: [getCart, ...catalogTools] }));
    expect(res.status).toBe(200);
    await readChatStream(res);
    expect(offered(model)).toEqual([getCart.name, ...catalogTools.map((t) => t.name)].sort());
  });

  it("an allowlist that omits show_table keeps it from the model (R-UI-8)", async () => {
    const model = mockModel([{ text: "ok" }]);
    const handler = createChatCore({ model, tools: ["get_cart", ...catalogTools.map((t) => t.name).filter((n) => n !== "show_table")] });
    const res = await handler(post({ messages: [user], tools: [getCart, ...catalogTools] }));
    await readChatStream(res);
    expect(offered(model)).not.toContain("show_table");
    expect(offered(model)).toContain("ask_choice");
    expect(offered(model)).toContain("get_cart");
  });

  it("catalog tools count toward LIMITS.tools", async () => {
    const page = Array.from({ length: LIMITS.tools - catalogTools.length + 1 }, (_, i) => ({ ...getCart, name: `page_tool_${i}` }));
    const res = await createChatCore({ model: mockModel([{ text: "ok" }]) })(post({ messages: [user], tools: [...page, ...catalogTools] }));
    expect(res.status).toBe(400);
  });
});
