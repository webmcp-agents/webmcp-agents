import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { defineWebAgent } from "../src/agent";
import { defineSkill } from "../src/server/skills/skill";
import { webAgentsChatDev } from "../src/vite";
import { chatRequest, loadSkill, type MockModel, readChatStream, text } from "@webmcp-agents/testing/server";

// The dev plugin builds its own handler from the .env files; the test swaps in a scripted model, everything else
// (the skills, the agents, the stream) runs as `vite dev` runs it.
const scripted = vi.hoisted(() => ({
  model: undefined as MockModel | undefined,
  options: undefined as Record<string, unknown> | undefined,
}));
vi.mock("../src/server/handler", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/server/handler")>();
  const { mockModel } = await import("@webmcp-agents/testing/server");
  return {
    ...original,
    createChatHandler: (options: Parameters<typeof original.createChatHandler>[0] = {}) => {
      scripted.options = options as Record<string, unknown>;
      scripted.model = mockModel([loadSkill("returns-policy"), text("Thirty days.")]);
      return original.createChatHandler({ ...options, model: scripted.model });
    },
  };
});

const BODY = "DEV-RETURNS-BODY-c0de";
const returns = defineSkill({ name: "returns-policy", description: "Returns and refunds.", content: BODY });
const sizing = defineSkill({ name: "sizing", description: "Sizing.", content: "SIZING" });
const support = defineWebAgent({ id: "support", instructions: "Help.", skills: ["returns-policy"] });

let server: ViteDevServer;
let base: string;

beforeAll(async () => {
  server = await createServer({
    configFile: false,
    root: mkdtempSync(join(tmpdir(), "wa-chat-skills-")),
    logLevel: "silent",
    server: { port: 0, host: "127.0.0.1" },
    plugins: [webAgentsChatDev({ agents: [support], skills: [returns, sizing], session: false })],
  });
  await server.listen();
  base = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("webAgentsChatDev({ skills }) (R-SKILL-12)", () => {
  it("hands the skills to the handler, which lists and loads them as in production", async () => {
    expect(scripted.options?.skills).toEqual([returns, sizing]);
    const req = chatRequest({ messages: ["Can I return this?"], agent: "support" }, { url: `${base}/api/chat` });
    const res = await fetch(req);
    expect(res.status).toBe(200);
    const raw = await res.clone().text();
    const parts = await readChatStream(res);
    expect(parts).toContainEqual(expect.objectContaining({ type: "tool-call", name: "load_skill", input: { name: "returns-policy" } }));
    expect(parts).toContainEqual(
      expect.objectContaining({ type: "tool-result", output: { content: [{ type: "text", text: 'Loaded the skill "returns-policy".' }] } }),
    );
    expect(raw).not.toContain(BODY);
    const model = scripted.model!;
    expect(JSON.stringify(model.calls[0]!.prompt)).toContain("- returns-policy: Returns and refunds.");
    expect(JSON.stringify(model.calls[0]!.prompt)).not.toContain("- sizing: ");
    expect(JSON.stringify(model.calls[1]!.prompt)).toContain(BODY);
  });

  it("checks the agents' skill names when the dev server starts", async () => {
    const stray = defineWebAgent({ id: "stray", instructions: "x", skills: ["warranty"] });
    await expect(
      createServer({
        configFile: false,
        root: mkdtempSync(join(tmpdir(), "wa-chat-skills-")),
        logLevel: "silent",
        server: { port: 0, host: "127.0.0.1" },
        plugins: [webAgentsChatDev({ agents: [stray], skills: [returns], session: false })],
      }),
    ).rejects.toThrow(/WebAgent "stray" names the skill "warranty"/);
  });
});
