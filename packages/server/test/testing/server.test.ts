import { createWebMCPAgentServer } from "../../src";
import { describe, expect, test } from "vitest";
import { mockChatServer } from "../../src/testing/mock-chat-server";
import { chatRequest, mockModel, readChatStream, text, toolCall, withSession } from "../../src/testing";

const SECRET = "kit-server-test-session-secret-0123456789";
/** The agent server on one model, sessions off unless asked. */
const serve = (model: ReturnType<typeof mockModel>, session = false) =>
  createWebMCPAgentServer({ models: { default: model }, session: session ? { secret: SECRET } : false, env: {} });

const tools = [
  {
    name: "add_to_cart",
    description: "Add a product to the cart.",
    inputSchema: { type: "object", properties: { qty: { type: "number" } } },
  },
];

describe("the endpoint, without a key", () => {
  test("answers a readable stream, and the model records the tools and prompt it was offered", async () => {
    const model = mockModel([toolCall("add_to_cart", { qty: 1 }, { id: "c1" }), text("Added.")]);
    const server = serve(model);
    const res = await server.fetch(chatRequest({ messages: ["Add a mug"], tools }));
    expect(res.status).toBe(200);
    const parts = await readChatStream(res);
    expect(parts).toContainEqual(expect.objectContaining({ type: "tool-call", id: "c1", name: "add_to_cart", input: { qty: 1 } }));
    expect(model.calls).toHaveLength(1);
    expect(model.calls[0]!.tools.map((t) => t.name)).toEqual(["add_to_cart"]);
    expect(JSON.stringify(model.calls[0]!.prompt)).toContain("Add a mug");
  });

  test("streams text word by word, or in the pieces asked for", async () => {
    const server = serve(mockModel([text("One two three.", { chunks: 2 })]));
    const parts = await readChatStream(await server.fetch(chatRequest({ messages: ["hi"] })));
    expect(parts.filter((p) => p.type === "text-delta").map((p) => (p as { delta: string }).delta)).toEqual(["One two", " three."]);
  });

  test("guards: no session is 401, another site is 403, and the model is never called", async () => {
    const model = mockModel([text("hi")]);
    const server = serve(model, true);
    expect((await server.fetch(chatRequest({ messages: ["hi"] }))).status).toBe(401);
    expect((await server.fetch(chatRequest({ messages: ["hi"] }, { origin: "https://evil.example" }))).status).toBe(403);
    expect(model.calls).toHaveLength(0);

    const send = await withSession(server.fetch);
    const parts = await readChatStream(await send(chatRequest({ messages: ["hi"] })));
    expect(parts).toContainEqual(expect.objectContaining({ type: "text-delta", delta: "hi" }));
    expect(model.calls).toHaveLength(1);
  });

  test("helpers fail with sentences", async () => {
    await expect(withSession(serve(mockModel([text("x")])).fetch)).rejects.toThrow("set no session cookie");
    await expect(readChatStream(new Response("{}", { status: 400 }))).rejects.toThrow("the handler answered 400, not a stream");
    expect(() => chatRequest({} as never)).toThrow("chatRequest() needs { messages: [...] }");
    expect(() => mockModel("hi" as never)).toThrow("mockModel() takes a list of steps");
    const never = serve(mockModel([]));
    const res = await never.fetch(chatRequest({ messages: ["hi"] }));
    expect(JSON.stringify(await readChatStream(res))).toContain("mockModel([]) was called");
  });
});

describe("mockChatServer, in memory", () => {
  const post = (body: Record<string, unknown>): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  test("its client reads the manifest first (which starts the session), then sends with the cookie; it records every request", async () => {
    const server = mockChatServer({ steps: [toolCall("add_to_cart", { qty: 1 }), text("Added.")], session: true });
    const messages = [{ id: "u1", role: "user", parts: [{ type: "text", text: "Add a mug" }] }];
    const first = await readChatStream(await server.client.fetch("chat", post({ messages, tools })));
    expect(first).toContainEqual(expect.objectContaining({ type: "tool-call", name: "add_to_cart", input: { qty: 1 } }));
    const second = await readChatStream(await server.client.fetch("chat", post({ messages, tools })));
    expect(second).toContainEqual(expect.objectContaining({ type: "text-delta" }));
    expect(server.requests.map((r) => [r.method, new URL(r.url).pathname, !!r.headers.cookie])).toEqual([
      ["GET", "/api/agents", false],
      ["POST", "/api/agents/chat", true],
      ["POST", "/api/agents/chat", true],
    ]);
    expect((server.requests[1]!.body!.tools as { name: string }[]).map((t) => t.name)).toEqual(["add_to_cart"]);
  });

  test("a queued 429 with retry-after is delivered once", async () => {
    const server = mockChatServer({ steps: [text("Hello.")] });
    server.respondOnce({ status: 429, headers: { "retry-after": "30" } });
    const messages = [{ id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] }];
    const first = await server.client.fetch("chat", post({ messages, tools: [] }));
    expect(first.status).toBe(429);
    expect(first.headers.get("retry-after")).toBe("30");
    const second = await server.client.fetch("chat", post({ messages, tools: [] }));
    expect(second.status).toBe(200);
  });
});
