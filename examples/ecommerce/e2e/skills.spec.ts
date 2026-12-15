/**
 * The store's skill (skills/returns-policy) through the real /api/agents/chat (R-SKILL-1, R-SKILL-4): the Vite dev
 * plugin serves the deployed server file (api/agents/[...path].ts) and its skills. A returns question makes the model call `load_skill`, the server answers it
 * in the same response, and the browser gets only the stub, never the skill's text. Needs a live model: skipped
 * without a provider key in examples/ecommerce/.env.local.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openApp } from "@webmcp-agents/core/testing/playwright";

const envFile = join(import.meta.dirname, "..", ".env.local");
const hasKey = existsSync(envFile) && /^[A-Z_]*_API_KEY=\S+/m.test(readFileSync(envFile, "utf8"));

/** One chunk of the AI SDK UI message stream (`data: {…}` lines). */
type Chunk = { type: string; toolCallId?: string; toolName?: string; input?: unknown; output?: unknown };

test("a returns question loads the returns-policy skill on the server, in one response", async ({ page }) => {
  test.skip(!hasKey, "Put ANTHROPIC_API_KEY (or another provider's key) in examples/ecommerce/.env.local: this test needs a live model.");
  await openApp(page, "/");
  // the page's own fetch: the manifest GET starts the session (an httpOnly cookie), the POST carries it, same origin
  const chunks = await page.evaluate(async (): Promise<Chunk[]> => {
    await fetch("/api/agents");
    const res = await fetch("/api/agents/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        agent: "shopper",
        messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "Can I return a mug I bought last week?" }] }],
        tools: [],
      }),
    });
    const text = await res.text();
    return text
      .split("\n")
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice("data: ".length)) as Chunk);
  });

  const call = chunks.find((c) => c.type === "tool-input-available" && c.toolName === "load_skill");
  expect(call, "the model loads a skill").toBeDefined();
  expect(call?.input).toEqual({ name: "returns-policy" });
  // the server answered it: the browser sees the stub, never the SKILL.md text
  const output = chunks.find((c) => c.type === "tool-output-available" && c.toolCallId === call?.toolCallId);
  expect(output?.output).toEqual({ content: [{ type: "text", text: 'Loaded the skill "returns-policy".' }] });
  expect(JSON.stringify(chunks)).not.toContain("final-sale items can't be returned");
  // and the model answered after reading it, in the same response
  expect(chunks.some((c) => c.type === "text-delta")).toBe(true);
});
