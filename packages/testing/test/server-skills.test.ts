import { createCloudAdapter } from "@webmcp-agents/chat";
import type { AgentStreamPart } from "@webmcp-agents/chat";
import { createChatHandler, defineSkill, remoteSkill } from "@webmcp-agents/chat/server";
import { describe, expect, test, vi } from "vitest";
import { mockChatServer } from "../src/chat";
import { chatRequest, loadSkill, mockModel, mockSkillOrigin, readChatStream, skillMarkdown, text } from "../src/server";

const BODY = "KIT-RETURNS-BODY-a11a: 30 days.";
const returns = defineSkill({ name: "returns-policy", description: "Returns and refunds.", content: BODY });

describe("skills, without a key (R-TEST-10)", () => {
  test("a scripted load: both steps in one response; the text reached the model, not the browser", async () => {
    const model = mockModel([loadSkill("returns-policy", { id: "load-1" }), text("You have 30 days.")]);
    const res = await createChatHandler({ model, env: {}, skills: [returns] })(chatRequest({ messages: ["Can I return this?"] }));
    const raw = await res.clone().text();
    const parts = await readChatStream(res);
    expect(parts.filter((p) => p.type !== "other").map((p) => p.type)).toEqual([
      "tool-call",
      "tool-result",
      ...Array(parts.filter((p) => p.type === "text-delta").length).fill("text-delta"),
      "finish",
    ]);
    expect(parts).toContainEqual(expect.objectContaining({ type: "tool-result", id: "load-1" }));
    expect(model.calls).toHaveLength(2);
    expect(JSON.stringify(model.calls[1]!.prompt)).toContain(BODY);
    expect(raw).not.toContain(BODY);
  });

  test("mockChatServer serves skills to the real cloud adapter: the load is done, nothing runs on the page", async () => {
    const server = mockChatServer({ steps: [loadSkill("returns-policy", { id: "load-1" }), text("You have 30 days.")], skills: [returns] });
    const callTool = vi.fn(async () => ({ content: [{ type: "text" as const, text: "never" }] }));
    const parts: AgentStreamPart[] = [];
    for await (const p of createCloudAdapter({ fetch: server.fetch }).run({
      messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "Can I return this?" }] }],
      tools: [],
      signal: new AbortController().signal,
      callTool,
    }))
      parts.push(p);
    expect(callTool).not.toHaveBeenCalled();
    expect(parts).toContainEqual(expect.objectContaining({ type: "tool-call", id: "load-1", name: "load_skill" }));
    expect(parts).toContainEqual(expect.objectContaining({ type: "tool-result", id: "load-1" }));
    expect(JSON.stringify(parts)).not.toContain(BODY);
    expect(parts.at(-1)).toEqual({ type: "finish", reason: "stop" });
    expect(server.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  test("a remote skill from a stubbed origin: the fetch count, the integrity check, the earlier copy kept", async () => {
    const md = skillMarkdown("returns-policy", "Returns.", BODY);
    const origin = mockSkillOrigin({ "/returns-policy/SKILL.md": md });
    const pending: Promise<unknown>[] = [];
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({
      model,
      env: {},
      waitUntil: (p) => pending.push(p),
      skills: [
        remoteSkill(origin.url("/returns-policy/SKILL.md"), { fetch: origin.fetch, integrity: await origin.integrity(md), revalidate: 60 }),
      ],
    });
    const ask = async () => {
      await readChatStream(await handler(chatRequest({ messages: ["hi"] })));
      return JSON.stringify(model.calls.at(-1)!.prompt);
    };
    for (let i = 0; i < 5; i++) expect(await ask()).toContain("- returns-policy: Returns.");
    expect(origin.requests).toHaveLength(1);

    // a changed file fails the pin on revalidation: the earlier copy stays
    const error = vi.spyOn(console, "warn").mockImplementation(() => {});
    origin.set("/returns-policy/SKILL.md", skillMarkdown("returns-policy", "Changed.", "CHANGED"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    await ask();
    await Promise.all(pending);
    expect(origin.requests).toHaveLength(2);
    expect(await ask()).toContain("- returns-policy: Returns.");
    expect(error.mock.calls.some(([l]) => String(l).includes("could not be revalidated") && String(l).includes("not the pinned"))).toBe(
      true,
    );
    vi.useRealTimers();
    error.mockRestore();
  });
});
