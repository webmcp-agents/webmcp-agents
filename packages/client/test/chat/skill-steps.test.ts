/**
 * Step boundaries with skills (D23, R-SKILL-3; review defect 1): one response can hold several model steps (a skill
 * load, then a reply or a page call). Each step is its own assistant message, as a page-tool run's steps already are,
 * so on the next request the model reads the call, its result, then what it did after: never its reply before the
 * skill's text.
 */
import { describe, expect, it, vi } from "vitest";
import { createServerAdapter, createServerChatAdapter } from "../../src/chat/adapter/server";
import { createChatCore } from "../../../server/src/handler";
import { defineSkill } from "@webmcp-agents/server";
import type { AgentMessage, AgentRunRequest, AgentStreamPart, ToolDescriptor } from "@webmcp-agents/core/internal";
import { mockChatServer } from "@webmcp-agents/server/testing";
import { chatRequest, loadSkill, mockModel, readChatStream, text, toolCall } from "@webmcp-agents/server/testing";

const BODY = "RETURNS-BODY-3c9e: mugs can't be returned.";
const returns = defineSkill({ name: "returns-policy", description: "Returns and refunds.", content: BODY });
const user: AgentMessage = { id: "u1", role: "user", parts: [{ type: "text", text: "Return the mug, then add a tee" }] };
const tools: ToolDescriptor[] = [
  { name: "add_to_cart", description: "Add", inputSchema: { type: "object", properties: { qty: { type: "number" } } } },
];

async function run(adapter: ReturnType<typeof createServerAdapter>) {
  const all: AgentStreamPart[] = [];
  const callTool = vi.fn(async () => ({ content: [{ type: "text" as const, text: "Added 1 × Tee." }] }));
  const req: AgentRunRequest = { messages: [user], tools, signal: new AbortController().signal, callTool };
  for await (const p of adapter.run(req)) all.push(p);
  return { all, callTool };
}

/** The model prompt as `role: what` lines, in order (system left out). */
function turns(prompt: unknown[]): string[] {
  return (prompt as { role: string; content: unknown }[])
    .filter((m) => m.role !== "system")
    .map((m) => {
      const content = Array.isArray(m.content) ? (m.content as Record<string, unknown>[]) : [{ type: "text", text: m.content }];
      return `${m.role}: ${content
        .map((c) =>
          c.type === "text"
            ? `text ${String(c.text)}`
            : c.type === "tool-call"
              ? `call ${String(c.toolName)}`
              : c.type === "tool-result"
                ? `result ${String(c.toolName)}${JSON.stringify(c.output).includes("RETURNS-BODY-3c9e") ? " (skill text)" : ""}`
                : String(c.type),
        )
        .join(", ")}`;
    });
}

describe("one assistant message per model step", () => {
  it("the cloud adapter opens a new message at the second step of a response, and finds every call by id", async () => {
    const model = mockModel([loadSkill("returns-policy", { id: "s1" }), toolCall("add_to_cart", { qty: 1 }, { id: "c1" }), text("Done.")]);
    const handler = createChatCore({ model, skills: [returns] });
    const bodies: { messages: AgentMessage[] }[] = [];
    const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") bodies.push(JSON.parse(String(init.body)));
      return handler(new Request(new URL(String(url), "http://x"), init));
    });
    const { all, callTool } = await run(createServerAdapter({ fetch }));

    // request 1: the load and the page call, two messages; request 2: the reply, a third
    const starts = all.filter((p) => p.type === "message-start");
    expect(starts).toHaveLength(3);
    const at = (type: string, id?: string) => all.findIndex((p) => p.type === type && (!id || ("id" in p && p.id === id)));
    expect(at("tool-call", "s1")).toBeLessThan(all.indexOf(starts[1]!));
    expect(at("tool-call", "c1")).toBeGreaterThan(all.indexOf(starts[1]!));
    expect(callTool).toHaveBeenCalledTimes(1); // the skill load never reaches the page

    const second = bodies[1]!.messages;
    expect(second.map((m) => m.role)).toEqual(["user", "assistant", "assistant"]);
    expect(second[1]!.parts).toEqual([expect.objectContaining({ type: "tool", id: "s1", name: "load_skill", state: "done" })]);
    expect(second[2]!.parts).toEqual([expect.objectContaining({ type: "tool", id: "c1", name: "add_to_cart", state: "done" })]);
    expect(JSON.stringify(second)).not.toContain("RETURNS-BODY-3c9e");

    // what the model reads next: the load, the skill's text, then the page call and its result
    expect(turns(model.calls[2]!.prompt)).toEqual([
      "user: text Return the mug, then add a tee",
      "assistant: call load_skill",
      "tool: result load_skill (skill text)",
      "assistant: call add_to_cart",
      "tool: result add_to_cart",
    ]);
  });

  it("through mockChatServer: a load and the reply arrive as two messages of one response", async () => {
    const server = mockChatServer({
      steps: [loadSkill("returns-policy", { id: "s1" }), text("Mugs can't be returned.")],
      skills: [returns],
    });
    const { all } = await run(createServerChatAdapter({ server: server.client }));
    const posts = server.requests.filter((r) => r.method === "POST");
    expect(posts).toHaveLength(1); // one response: the server answered the load itself
    const messageOf = new Map<string, string>();
    let current = "";
    for (const p of all) {
      if (p.type === "message-start") current = p.messageId;
      if (p.type === "tool-call") messageOf.set(p.name, current);
      if (p.type === "text-delta") messageOf.set("text", current);
    }
    expect(messageOf.get("load_skill")).toBeTruthy();
    expect(messageOf.get("text")).toBeTruthy();
    expect(messageOf.get("text")).not.toBe(messageOf.get("load_skill"));
    expect(all.at(-1)).toEqual({ type: "finish", reason: "stop" });
  });

  it("the handler reads a load and the reply, sent as two messages, in their order", async () => {
    const model = mockModel([text("ok")]);
    const handler = createChatCore({ model, skills: [returns] });
    const history: AgentMessage[] = [
      user,
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "tool",
            id: "s1",
            name: "load_skill",
            input: { name: "returns-policy" },
            state: "done",
            output: { content: [{ type: "text", text: 'Loaded the skill "returns-policy".' }] },
          },
        ],
      },
      { id: "a2", role: "assistant", parts: [{ type: "text", text: "Mugs can't be returned." }] },
      { id: "u2", role: "user", parts: [{ type: "text", text: "And a tee?" }] },
    ];
    await readChatStream(await handler(chatRequest({ messages: history })));
    expect(turns(model.calls[0]!.prompt)).toEqual([
      "user: text Return the mug, then add a tee",
      "assistant: call load_skill",
      "tool: result load_skill (skill text)",
      "assistant: text Mugs can't be returned.",
      "user: text And a tee?",
    ]);
  });
});
