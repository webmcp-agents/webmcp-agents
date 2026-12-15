import {
  createWebMCPAgentServer,
  defineSkill,
} from "@webmcp-agents/server";
import {
  chatRequest,
  loadSkill,
  mockModel,
  readChatStream,
  text,
} from "@webmcp-agents/server/testing";
import { expect, test } from "vitest";

const returns = defineSkill({
  name: "returns-policy",
  description: "Returns and refunds.",
  content: "Items can be returned within 30 days.",
});

test("a load and the reply come back in one response", async () => {
  const model = mockModel([
    loadSkill("returns-policy"),
    text("30 days."),
  ]);
  const server = createWebMCPAgentServer({
    models: { default: model },
    skills: [returns],
    session: false,
  });

  const res = await server.fetch(
    chatRequest({ messages: ["Can I return it?"] }),
  );
  const raw = await res.clone().text();
  const parts = await readChatStream(res);

  expect(parts).toContainEqual(
    expect.objectContaining({ type: "tool-call", name: "load_skill" }),
  );
  // the model read the skill; the browser never got its text
  expect(JSON.stringify(model.calls[1]?.prompt)).toContain(
    "within 30 days",
  );
  expect(raw).not.toContain("within 30 days");
});
