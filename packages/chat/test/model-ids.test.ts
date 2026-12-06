import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { WebAgentConfig } from "../src/agent";
import type { KnownModelId, ModelId } from "../src/model-ids";
import type { ChatHandlerOptions } from "../src/server/handler";
import type { modelAvailability, parseModelId, resolveModel } from "../src/server/models";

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
    expectTypeOf<Exclude<WebAgentConfig["model"], undefined>>().toEqualTypeOf<ModelId>();
    // the AI SDK's LanguageModel is itself a string union (the gateway's ids): ours are offered alongside
    expectTypeOf<KnownModelId>().toExtend<Extract<ChatHandlerOptions["model"], string>>();
    expectTypeOf<"groq/llama-3.3-70b-versatile">().toExtend<ChatHandlerOptions["model"]>();
    expectTypeOf<Parameters<typeof resolveModel>[0]>().toEqualTypeOf<ModelId>();
    expectTypeOf<Parameters<typeof modelAvailability>[0]>().toEqualTypeOf<ModelId>();
    expectTypeOf<Parameters<typeof parseModelId>[0]>().toEqualTypeOf<ModelId>();
  });
});

// The build is not a test dependency: these run where `dist` exists (after `pnpm build`), and are skipped otherwise.
const dist = join(import.meta.dirname, "../dist");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

describe.skipIf(!existsSync(dist))("the build", () => {
  it("has no .d.ts that imports a provider package (they are optional peers)", () => {
    for (const file of files(dist).filter((f) => f.endsWith(".d.ts"))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/["'](@ai-sdk\/(?!provider)[^"']+|@openrouter\/[^"']+)["']/);
    }
  });

  it("keeps provider code out of the client and /agent entries", () => {
    for (const entry of ["index.js", "agent.js"]) {
      expect(readFileSync(join(dist, entry), "utf8"), entry).not.toMatch(/@ai-sdk|@openrouter|api\.node\.humain\.com|api\.groq\.com/);
    }
  });
});
