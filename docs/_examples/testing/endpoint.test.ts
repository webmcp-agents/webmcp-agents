import { defineWebAgent } from "@webmcp-agents/core/agent";
import { createWebMCPAgentServer } from "@webmcp-agents/server";
import { expect, test } from "@webmcp-agents/core/testing";
import {
  chatRequest,
  mockModel,
  readChatStream,
  toolCall,
  withSession,
} from "@webmcp-agents/server/testing";

import { addToCart } from "./app/add-to-cart";

const model = mockModel([
  toolCall("add_to_cart", { id: "mug-01", qty: 1 }),
]);
// The agent's tool list is the server's allowlist; sessions are on.
const shopper = defineWebAgent({
  id: "shopper",
  instructions: "Help the person shop.",
  tools: [addToCart],
});
const server = createWebMCPAgentServer({
  agents: [shopper],
  models: { default: model },
});
const hi = { messages: ["hi"] };

test("needs a session", async () => {
  expect((await server.fetch(chatRequest(hi))).status).toBe(401);
  expect(model.calls).toHaveLength(0);
});

test("refuses another site", async () => {
  const evil = { origin: "https://evil.example" };
  expect((await server.fetch(chatRequest(hi, evil))).status).toBe(403);
  expect(model.calls).toHaveLength(0);
});

test("drops tools off the allowlist", async () => {
  const send = await withSession(server.fetch);
  const tools = ["add_to_cart", "delete_everything"];
  const res = await send(chatRequest({ ...hi, tools }));
  const parts = await readChatStream(res);

  expect(parts).toContainEqual(
    expect.objectContaining({ type: "tool-call", name: "add_to_cart" }),
  );
  const offered = model.calls[0]?.tools.map((tool) => tool.name);
  expect(offered).toEqual(["add_to_cart"]);
});
