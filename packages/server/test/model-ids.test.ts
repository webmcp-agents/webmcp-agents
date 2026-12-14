import { describe, expect, expectTypeOf, it } from "vitest";
import type { WebAgentConfig } from "@webmcp-agents/core/agent";
import type { KnownModelId, ModelId } from "@webmcp-agents/core/agent";
import type { ChatHandlerOptions } from "../src/handler";
import type { parseModelId, resolveModel } from "../src/models";

describe("ModelId", () => {
  it("takes a known id and any other string, never collapsing to plain string (editors keep the suggestions)", () => {
    expectTypeOf<"groq/openai/gpt-oss-120b">().toExtend<KnownModelId>();
    expectTypeOf<"anthropic/claude-opus-5-5">().toExtend<KnownModelId>();
    expectTypeOf<KnownModelId>().toExtend<ModelId>();
    expectTypeOf<"humain/humain-m3">().not.toExtend<KnownModelId>();
    expectTypeOf<"humain/humain-m3">().toExtend<ModelId>();
    expectTypeOf<string>().toExtend<ModelId>();
    expectTypeOf<ModelId>().not.toEqualTypeOf<string>();
    const typed: ModelId = "humain/anything-at-all";
    // @ts-expect-error a model id is a string
    const wrong: ModelId = 42;
    expect([typed, wrong]).toHaveLength(2);
  });

  it("types every public option and function that takes a model id", () => {
    // an agent names a server model: a plain name, never a provider id
    expectTypeOf<Exclude<WebAgentConfig["model"], undefined>>().toEqualTypeOf<string>();
    // the AI SDK's LanguageModel is itself a string union (the gateway's ids): ours are offered alongside
    expectTypeOf<KnownModelId>().toExtend<Extract<ChatHandlerOptions["model"], string>>();
    expectTypeOf<"groq/llama-3.3-70b-versatile">().toExtend<ChatHandlerOptions["model"]>();
    expectTypeOf<Parameters<typeof resolveModel>[0]>().toEqualTypeOf<ModelId>();
    expectTypeOf<Parameters<typeof parseModelId>[0]>().toEqualTypeOf<ModelId>();
  });
});

// What the build must not contain is checked by scripts/check-build.mjs (`check-exports`, after `build`).
