/**
 * Type tests for the server's `models` (R-MODEL-12, R-CMODEL-1, D19): checked by the package's `tsc` (the file is in
 * `test/`), never run (`*.test-d.ts` is not a Vitest test file). A failing expectation is a type error.
 */
import { expectTypeOf } from "vitest";
import type { KnownModelFor, ServerModelSpec } from "../../src/model-ids";
import { createWebMCPAgentServer } from "../../src/server/agent-server";

// ---------- a model's id completes the known ids of its own provider ----------
expectTypeOf<KnownModelFor<"groq">>().toEqualTypeOf<"openai/gpt-oss-120b" | "openai/gpt-oss-20b" | "qwen/qwen3.8-27b">();
expectTypeOf<KnownModelFor<"anthropic">>().toEqualTypeOf<"claude-opus-5-5" | "claude-sonnet-5-5" | "claude-opus-5.5">();
expectTypeOf<KnownModelFor<"humain">>().toBeNever();
expectTypeOf<Extract<ServerModelSpec, { provider: "groq" }>["model"]>().toExtend<string>();
expectTypeOf<"openai/gpt-oss-120b">().toExtend<Extract<ServerModelSpec, { provider: "groq" }>["model"]>();

// ---------- any other id type-checks (a HUMAIN id is per key) ----------
const server = createWebMCPAgentServer({
  models: {
    fast: { provider: "groq", model: "openai/gpt-oss-120b" },
    smart: { provider: "anthropic", model: "claude-sonnet-5-5" },
    own: { provider: "humain", model: "allam-7b-instruct-preview" },
  },
  env: {},
  session: false,
});

// ---------- the server carries its model names for the page's type-only import (D19) ----------
expectTypeOf<keyof (typeof server)["~models"]>().toEqualTypeOf<"fast" | "smart" | "own">();

// ---------- a provider that does not exist is a type error ----------
createWebMCPAgentServer({
  // @ts-expect-error "openaii" is not a provider
  models: { fast: { provider: "openaii", model: "luna-5.6" } },
});

// ---------- a model with no id is a type error ----------
createWebMCPAgentServer({
  // @ts-expect-error `model` is required
  models: { fast: { provider: "openai" } },
});
