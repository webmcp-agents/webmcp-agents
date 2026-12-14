/**
 * `createLocalLLM` (task 2.4, R-CMODEL-5): the on-device model a chat takes as `llm`, running with the agent's own
 * instructions; `createLocalAdapter` still works and warns once in development.
 */
import { defineWebAgent } from "@webmcp-agents/chat";
import { DEPRECATIONS_ON, resetDeprecations } from "@webmcp-agents/core/agent-server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalAdapter, createLocalLLM } from "../src/index";
import type { LocalProvider } from "../src/types";

beforeEach(() => vi.stubGlobal("window", {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
  resetDeprecations();
});

/** A provider that is ready and answers, remembering the system prompt it was given. */
function device(prompts: string[]): LocalProvider {
  return {
    id: "stub",
    label: "Stub",
    availability: async () => ({ state: "available" }),
    prepare: async () => {},
    generate: async (req) => {
      prompts.push(JSON.stringify(req));
      return { text: "On the device." };
    },
  };
}

describe("createLocalLLM", () => {
  it("answers on the device with the chat's agent's instructions", async () => {
    const prompts: string[] = [];
    const llm = createLocalLLM({ providers: [device(prompts)] });
    const agent = defineWebAgent({ id: "shopper", instructions: "Answer as the Field Store's shopper." });
    llm.status!();
    for (let i = 0; i < 20 && llm.status!().state !== "ready"; i++) await new Promise((r) => setTimeout(r, 0));
    let text = "";
    for await (const part of llm.run({
      messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "Hi" }] }],
      tools: [],
      agent,
      signal: new AbortController().signal,
      callTool: vi.fn(),
    }))
      if (part.type === "text-delta") text += part.delta;
    expect(text).toBe("On the device.");
    expect(prompts.join(" ")).toContain("Answer as the Field Store's shopper.");
  });

  it("warns nothing; createLocalAdapter still works and warns once, naming createLocalLLM", () => {
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    createLocalLLM({ providers: [device([])] });
    expect(warn).not.toHaveBeenCalled();
    const old = createLocalAdapter({ providers: [device([])] });
    createLocalAdapter({ providers: [device([])] });
    expect(typeof old.run).toBe("function");
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
      "[webmcp-agents] createLocalAdapter is deprecated: use createLocalLLM and pass it as the chat's `llm`. See /docs/more/migration#create-local-adapter",
    ]);
  });
});
