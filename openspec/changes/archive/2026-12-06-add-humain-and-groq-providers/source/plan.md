# Plan: HUMAIN Node and Groq as model providers in @webmcp-agents/chat

Dec 6, 2026 · @Mustafa Elsayed

## Summary

Add two entries, `humain` and `groq`, to the `PROVIDERS` table of `@webmcp-agents/chat/server`. `WEB_AGENTS_MODEL=humain/<model-id>` with `HUMAIN_NODE_API_KEY` runs the chat on HUMAIN Node through the optional peer `@ai-sdk/openai-compatible`. `WEB_AGENTS_MODEL=groq/<model-id>` with `GROQ_API_KEY` runs it on Groq through the optional peer `@ai-sdk/groq`.

Nothing is breaking. The handler's request flow, the cloud adapter, the wire format and the client bundle do not change. Six small fixes ride along because these two hosts expose them: a per-provider gateway flag, a model-aware reasoning option, display names for hosted and open-weight model ids, wording for usage-cap and too-large errors, the provider's request id in the server log, and masking of the server's own provider keys.

Model ids are made predictable and self-correcting: one naming rule (the provider prefix, then the id exactly as the provider lists it), known ids suggested by the editor, a "did you mean" for a mistyped provider, and a check against the provider's own model list that prints the closest ids in the terminal and, in development, in the chat.

- Suggested OpenSpec change name: `add-humain-and-groq-providers`
- Suggested new capability: `model-providers` (no existing spec covers model resolution)
- Baseline: v0.5.0 (`d569152`)
- Release: a minor changeset on `@webmcp-agents/chat` (the fixed group bumps together)

This plan was written from the repo source, the HUMAIN Node `AGENTS.md`, Groq's public docs and the published source of both SDK packages. No call was made to either live API. The items to confirm with real keys are listed under Open questions.

## Scope

In scope:

- Two new `ProviderSpec` entries (`humain`, `groq`) and their optional peer packages.
- A `gateway` flag on `ProviderSpec`, replacing the hard-coded OpenRouter exception in `modelAvailability`.
- A model-aware `reasoning(level, model)` signature (the second parameter is optional, so existing specs keep working).
- `displayName` fixes for hosted ids and open-weight model names.
- `describeModelError`: usage-cap and request-too-large wording, the provider's request id in the server log, and masking of the server's own provider keys.
- Env plumbing (`turbo.json`, `.env.example` files, the Next.js example's taint), tests, docs, `CLAUDE.md`, the roadmap, a changeset.

* Model-id guidance: a `ModelId` type for editor suggestions, a provider-prefix hint, and `listModels` / `checkModel` backed by the Groq and HUMAIN model lists (D12 to D15).

Out of scope, each a possible follow-up:

| Not in this change | Why |
| --- | --- |
| Node's `/responses` and `/messages` endpoints | Chat Completions covers the chat's needs. Models that refuse it are documented as unsupported until a follow-up picks the endpoint per model. |
| Node's `/images/generations`, `/systemone`, `/embeddings`, `/rerank`, `/realtime` | The chat handler only runs a language model. |
| Gating requests on `GET /models` at runtime | `modelAvailability` is synchronous and never touches the network. Catalog lookups are a separate, cached diagnostic (D15): they explain a wrong id and never block a request or choose the endpoint. |
| A base-URL override (`HUMAIN_NODE_BASE_URL`, a Groq proxy) | Needs a wider `load` contract, URL validation and a new pass-through variable in the Vite dev plugin. Apps that need it can pass a `LanguageModel` instance to `createChatHandler({ model })` today. |
| Groq's Responses API, built-in tools (browser search, code execution), `serviceTier`, speech and transcription models | Not used by the page-tool loop. |
| A server-side model picker in the chat UI | `agent-model-selector` lists on-device models only; unchanged. |
| `HUMAIN_API_KEY` as an alias | Node's own instructions name `HUMAIN_NODE_API_KEY`. One name per provider, like every other spec. |

## Provider facts the change relies on

Both hosts speak OpenAI Chat Completions with a Bearer key, stream, and carry tool calls. They differ in how model ids look, which errors they return and how reasoning is controlled.

|  | HUMAIN Node | Groq |
| --- | --- | --- |
| Base URL | `https://api.node.humain.com/v1` | `https://api.groq.com/openai/v1` |
| Key variable | `HUMAIN_NODE_API_KEY` | `GROQ_API_KEY` |
| Auth header | `Authorization: Bearer` (also `x-api-key`) | `Authorization: Bearer` |
| Endpoint used | `POST /chat/completions` | `POST /chat/completions` |
| AI SDK package | `@ai-sdk/openai-compatible` 3.x (latest 3.0.100) | `@ai-sdk/groq` 4.x (latest 4.0.91) |
| Model catalog | Per key and per user: `GET /models` returns only what that key may use | Public list, split into production and preview models |
| Example ids | `humain-m3`, `humain-m3-preview` (from public listings, unconfirmed for any given key) | `llama-3.3-70b-versatile`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` |
| Ids contain a slash | Possible (the catalog is multi-provider) | Yes, for most newer models |
| Reasoning control | Not documented; payload fields pass through to the upstream provider | `reasoning_effort`, values differ per model; `reasoning_format` (`parsed`, `raw`, `hidden`) not accepted by GPT-OSS |
| Error envelope | `error.code` on OpenAI-compatible endpoints | `error.message` and `error.type` |
| Limit errors | 429 with `rate_limit_exceeded`, `weekly_cap_exceeded`, `quota_exceeded` or `partner_credit_limit_exceeded`; `Retry-After` when present | 429 for rate limits; 413 when the request is too large |
| Other notable errors | 400 `*_api_required`, `*_unsupported`; 404 `model_not_found` | 498 (flex tier at capacity), 422, 424 |
| Request id | `X-Request-ID`, to quote to support | Not documented on the errors page |

Per-model facts that decide whether a model can drive the chat:

- **HUMAIN Node.** Each model in `GET /models` carries a `node` object: `api_interface`, `supported_formats`, `supports_streaming`, `supports_function_calling`, `max_context_tokens`, `max_output_tokens`. The chat needs streaming and function calling, and a model reachable over Chat Completions.
- **Groq reasoning.** GPT-OSS 20B and 120B take `low`, `medium`, `high`. Qwen 3.8 27B takes `none`, `default`, `low`, `medium`, `high`. Muse Spark Open takes `low` to `xhigh` and cannot turn reasoning off. With tool use, `reasoning_format` must be `parsed` or `hidden`; `raw` returns 400.
- **Groq output caps.** `qwen/qwen3.8-27b` allows 16,384 completion tokens and `llama-3.3-70b-versatile` 32,768, both above the handler's default of 8,192.

Sources: the HUMAIN Node `AGENTS.md` supplied with the request; Groq [overview](https://console.groq.com/docs/overview), [models](https://console.groq.com/docs/models), [reasoning](https://console.groq.com/docs/reasoning) and [error codes](https://console.groq.com/docs/errors); the npm packages [`@ai-sdk/openai-compatible`](https://www.npmjs.com/package/@ai-sdk/openai-compatible) and [`@ai-sdk/groq`](https://www.npmjs.com/package/@ai-sdk/groq), read from their published source.

## Where providers are wired today (v0.5.0)

Everything provider-specific sits in `packages/chat/src/server/models.ts`; the other files only read its results.

| File | What it does today | What this change needs from it |
| --- | --- | --- |
| `packages/chat/src/server/models.ts` | `PROVIDERS` (7 specs), `parseModelId` (split at the first slash; bare id is Anthropic; unknown prefix is `gateway`), `modelAvailability` (sync, no SDK), `resolveModel` (literal `import()` per provider, factory cached per `provider:apiKey`), `providerOptionsFor` | Two specs; `gateway` flag; `reasoning(level, model)` |
| `packages/chat/src/server/handler.ts` | Reads `WEB_AGENTS_MODEL`, calls `resolveModel` and `providerOptionsFor(provider, level, id)`; `GET` reports `{ enabled, model, provider }`; a `ModelUnavailableError` becomes 503 `chat_disabled`; model errors go through `describeModelError` | A doc-comment update; pass `env` to the key masking |
| `packages/chat/src/server/model-error.ts` | Maps an `APICallError` to a sentence by status and an `OUT_OF_CREDITS` regex tested on `err.message` only | Usage-cap and 413 categories; test the response body too; request id in `log` |
| `packages/chat/src/shared.ts` | `displayName(id)`: client-safe, " via OpenRouter" for three-segment `openrouter/` ids | Host suffix for `groq` and `humain`; casing and version fixes |
| `packages/chat/src/adapter/cloud.ts` | Labels the adapter `"<displayName> (cloud)"` from the endpoint's `GET` | Nothing: it picks up `displayName` |
| `packages/chat/src/vite/index.ts` | Passes `*_API_KEY`, `AI_GATEWAY_*`, `WEB_AGENTS_*` to the dev handler; refuses `VITE_*_API_KEY` | Nothing: both new keys already match |
| `packages/chat/package.json` | Provider SDKs as optional peers and devDependencies | Two more of each |
| `biome.json` | `@ai-sdk/*` and `@openrouter/*` importable only from `src/server/**` | Nothing: both new packages match `@ai-sdk/*` |
| `turbo.json` | `globalPassThroughEnv` lists each provider key by name | Two more names |
| `examples/*/.env.example` (3 files) | Commented model and key pairs | Two more pairs each |
| `examples/nextjs/lib/env.server.ts` | Taints `ANTHROPIC_API_KEY` only | Taint the key of whichever provider `WEB_AGENTS_MODEL` names |
| `packages/vercel-api/src/index.ts` | Passes `env` through to the handler | Nothing |
| `packages/core/src/redact/redactor.ts` | `secretKey` detector matches `sk-`/`sk_`, `gh*_`, `AKIA`; `bearer` matches `Bearer <token>` | Nothing here; see decision D9 (a `gsk_` Groq key is not matched by `secretKey`) |

Two existing behaviours are relied on and must stay as they are:

- `parseModelId` splits at the **first** slash, so `groq/openai/gpt-oss-120b` is provider `groq`, model `openai/gpt-oss-120b`.
- The handler runs one model step per request and always streams, with `sendReasoning: true`.

## Design decisions

### D1. Ids are `humain/<model>` and `groq/<model>`, passed through verbatim

The prefix picks the provider; everything after the first slash goes to the provider unchanged, slashes included (`groq/openai/gpt-oss-120b` sends `openai/gpt-oss-120b`). The model part is never rewritten; only the prefix is case-insensitive (D12). Rejected: a bare `humain-*` shortcut like the bare `claude-*` one, because "a bare id is Anthropic's" is a documented rule.

### D2. One SDK package per provider, both optional peers

| Provider | Package | Peer range | Why this package |
| --- | --- | --- | --- |
| `humain` | `@ai-sdk/openai-compatible` | `>=3` | Node is a pass-through gateway with no SDK of its own. This package sends only standard Chat Completions fields. |
| `groq` | `@ai-sdk/groq` | `>=4` | The first-party provider. It knows Groq's `reasoning_format`, `x_groq` usage and error envelope. 3.x is the AI SDK v6 line. |

Rejected for HUMAIN: `@ai-sdk/openai` with a `baseURL` (defaults to the Responses API and sends OpenAI-only fields) and `@ai-sdk/anthropic` with a `baseURL` (only reaches models served over `/messages`). Rejected for Groq: the generic compatible package, which would lose reasoning parsing.

```ts
humain: {
  id: "humain",
  pkg: "@ai-sdk/openai-compatible",
  envKey: "HUMAIN_NODE_API_KEY",
  label: "HUMAIN",
  gateway: false,
  load: async (apiKey) =>
    (await import("@ai-sdk/openai-compatible")).createOpenAICompatible({
      name: "humain",
      baseURL: "https://api.node.humain.com/v1",
      apiKey,
      includeUsage: true,
    }),
  reasoning: () => undefined,
},
groq: {
  id: "groq",
  pkg: "@ai-sdk/groq",
  envKey: "GROQ_API_KEY",
  label: "Groq",
  gateway: false,
  load: async (apiKey) => (await import("@ai-sdk/groq")).createGroq({ apiKey }),
  reasoning: (level, model) => groqReasoning(level, model),
},
```

`includeUsage: true` makes the compatible package send `stream_options.include_usage`, which the handler's usage metadata depends on. Node may also inject it; the two do not conflict.

### D3. A `gateway` flag replaces the hard-coded OpenRouter exception

`ProviderSpec` gains `gateway?: boolean` (default `true`): whether a slash id with this prefix may fall back to the Vercel AI Gateway when the provider's key is missing. `openrouter`, `humain` and `groq` set `false`, because their ids belong to their own catalogs. `modelAvailability` reads the flag instead of comparing with `"openrouter"`. Behaviour for the seven existing providers is unchanged.

### D4. `reasoning(level, model?)` becomes model-aware

The handler's default level is `"low"`, so the reasoning option is sent on every request. A value a model rejects would fail every turn. `ProviderSpec.reasoning` gains an optional second parameter, the provider-side model id; `providerOptionsFor(provider, level, id)` already receives the id and passes `parseModelId(id).model` on.

| Provider and model | `off` | `low` / `medium` / `high` |
| --- | --- | --- |
| `humain`, any model | nothing sent | nothing sent |
| `groq`, exactly `openai/gpt-oss-20b` or `openai/gpt-oss-120b` | `{ reasoningEffort: "low" }` | `{ reasoningEffort: level }` |
| `groq`, id starting `qwen/` | `{ reasoningEffort: "none", reasoningFormat: "parsed" }` | `{ reasoningEffort: level, reasoningFormat: "parsed" }` |
| `groq`, any other model | nothing sent | nothing sent |

- GPT-OSS has no `none` and does not accept `reasoning_format`, so neither is sent.
- Qwen gets `parsed` so that thinking arrives as reasoning parts, never as `<think>` text in the answer, and because `raw` returns 400 once tools are present.
- Unknown and preview models get nothing: the provider's default applies and nothing can be rejected.
- HUMAIN sends nothing because Node documents no reasoning field and forwards unknown fields to the upstream provider. Reasoning text still shows when a model streams `reasoning_content` or `reasoning`; the compatible package parses both.
- An app can still set `providerOptions.humain` or `providerOptions.groq` itself in `prepareAgent`.

### D5. Display names

`displayName` in `shared.ts` stays client-safe and import-free. Three rule changes:

1. **Host suffix.** A local map `{ openrouter: "OpenRouter", groq: "Groq", humain: "HUMAIN" }`. An id whose first segment is a host gets `" via <Host>"`, unless the model's own name starts with the host's name.
2. **Version join.** A dash becomes a dot only between two adjacent dash-separated tokens that are each one or two digits (`claude-opus-5-5`). Today's regex also joins `3.3-70b` into `3.3.70B`.
3. **Casing.** `gpt` and `oss` are upper-cased; `Humain` becomes `HUMAIN`; `Minimax` becomes `MiniMax`; `Deepseek` stays `DeepSeek`.

| Id | Today | After |
| --- | --- | --- |
| `humain/humain-m3` | Humain M3 | HUMAIN M3 |
| `humain/humain-m3-research-preview` | Humain M3 Research Preview | HUMAIN M3 Research Preview |
| `humain/<vendor>/<model>` | no suffix | `<Model> via HUMAIN` |
| `groq/llama-3.3-70b-versatile` | Llama 3.3.70B Versatile | Llama 3.3 70B Versatile via Groq |
| `groq/llama-3.1-8b-instant` | Llama 3.1.8B Instant | Llama 3.1 8B Instant via Groq |
| `groq/openai/gpt-oss-120b` | GPT-Oss 120B | GPT-OSS 120B via Groq |
| `groq/qwen/qwen3.8-27b` | Qwen3.8.27b | Qwen3.8 27B via Groq |
| `groq/minimaxai/minimax-m2.7` | Minimax M2.7 | MiniMax M2.7 via Groq |
| The six ids in today's test (`anthropic/claude-opus-5-5`, `openai/gpt-5.5`, `openrouter/deepseek/deepseek-v4`, …) | unchanged | unchanged |

### D6. Error wording

`category()` in `model-error.ts` gains two sentences and tests more text:

| Condition | Sentence shown in the chat |
| --- | --- |
| The text matches `weekly_cap_exceeded`, `quota_exceeded` or `partner_credit_limit_exceeded` | "The AI provider account has reached its usage limit, so the assistant can't answer right now." |
| Status 413 | "The request is too large for the AI provider's limits. Start a new conversation or try again in a moment." |
| Everything else | as today |

- The usage-limit check runs before the generic 429 sentence, so a cap is not described as "try again in a moment".
- Matching runs on `err.message` plus `err.responseBody`. Both SDKs put only `error.message` in `err.message`; Node's `error.code` is in the body.
- `rate_limit_exceeded` keeps the existing rate-limit sentence.
- These are server-written English strings, like the existing ones; no message-catalog key is added.

### D7. The provider's request id goes in the server log only

When the failed response has an `x-request-id` (or `request-id`) header whose value matches `^[\w.:-]{1,128}$`, `describeModelError` appends `  (request id <value>) ` to `log`. It is never added to `message`. A missing or malformed header adds nothing. This applies to every provider.

### D8. Retries are the AI SDK's defaults

No custom retry or backoff is added. The AI SDK already retries retryable statuses; the handler does not set `maxRetries`.

### D9. The server's own provider keys are masked by value

The core `secretKey` detector does not match a Groq key (`gsk_…`: no word boundary before `sk_`), and HUMAIN's key format is unknown. Rather than chase formats, the handler masks exact values: every string it logs or returns from a model failure has each non-empty value of a provider's `envKey` (and the gateway keys) replaced with `[REDACTED]`, when that value is at least 8 characters long. A small `maskProviderKeys(text, env)` in `models.ts` does it; core is not touched.

### D10. A hint for bare ids that are not Claude's

When `modelAvailability` reports a bare id (no slash) that does not start with `claude` as disabled, the message ends with: "A bare id is read as an Anthropic model; write `<provider>/<model>` for another provider." The resolution rule itself does not change.

### D11. The Next.js example taints the active provider's key

`examples/nextjs/lib/env.server.ts` reads the key named by `PROVIDERS[parseModelId(model).provider]?.envKey` (falling back to `ANTHROPIC_API_KEY`) and taints that value, so a HUMAIN or Groq key gets the same fence as the Anthropic one.

### D12. One naming rule: the provider prefix, then the id exactly as the provider lists it

A developer never has to learn a second name for a model. The id is `<provider>/` followed by the string the provider's own model list shows, unchanged: Groq lists `openai/gpt-oss-120b`, so the id is `groq/openai/gpt-oss-120b`. Two normalisations make the rule forgiving:

- The prefix is case-insensitive (`Groq/…` and `HUMAIN/…` work). The model part is sent verbatim.
- Surrounding whitespace in `WEB_AGENTS_MODEL` and in any id string is trimmed before parsing.

Every hint the system prints shows the full id, ready to paste into `WEB_AGENTS_MODEL`.

### D13. Editor suggestions through a `ModelId` type

`@webmcp-agents/chat/server` and `/agent` export `type ModelId = KnownModelId | (string & {})`. `createChatHandler({ model })`, `defineWebAgent({ model })`, `resolveModel`, `modelAvailability` and `createVercelChatRoute({ model })` take it, so an editor lists the known ids as the developer types the string, and any other string still type-checks.

- `KnownModelId` is a hand-kept union in the repo: `DEFAULT_MODEL`, the ids the docs already use, and Groq's four production ids with the `groq/` prefix.
- No HUMAIN id is listed, because Node's catalog is per key. HUMAIN ids are suggested at run time (D15).
- The union is not imported from the provider packages: they are optional peers, and a type import from an uninstalled package breaks the consumer's type-check.
- A wrong or stale entry can never block anyone, because of the `(string & {})` arm.

### D14. A mistyped provider prefix is caught offline

`modelAvailability` stays synchronous and network-free, and gains a `hint` field. For a prefix that is not a known provider it looks for the nearest one:

| Typed | Hint |
| --- | --- |
| A prefix within edit distance 2 of a provider (`humian/`, `gorq/`, `opena/`) | `Unknown provider "humian". Did you mean "humain"?` |
| `grok/` | `Did you mean "groq" (Groq) or "xai" (Grok models)?` |
| A model family used as a prefix (`claude/`, `gpt/`, `gemini/`, `llama/`) | The provider that serves it (`anthropic`, `openai`, `google`, `groq`) |
| No slash, not a Claude id | The D10 hint |

When the id is disabled, the hint is part of `message` (the 503 body and the server log). When a gateway key makes an unknown prefix legal, the id stays enabled and the handler logs the hint once as a warning.

### D15. A mistyped model name is checked against the provider's own list

`ProviderSpec` gains an optional `models(apiKey, signal)` that returns the provider's catalog: each entry an id plus, where the provider reports them, `tools`, `streaming`, `chat` and `maxOutputTokens`. This change implements it for `groq` (`GET /openai/v1/models`) and `humain` (`GET /v1/models`, reading each model's `node` object). The other seven providers get one in a follow-up; without it their ids are reported as unverified and nothing is printed.

Two functions are exported from `/server`:

- `listModels(provider, env)`: the ids this key can use, each in `<provider>/<id>` form. This is how a developer discovers HUMAIN ids without curl.
- `checkModel(id, env)`: `{ status: "ok" | "unknown" | "unverified", suggestions, problems }`.

Suggestions are ranked: same id ignoring case and punctuation; the same name with the vendor segment missing (`groq/gpt-oss-120b` suggests `groq/openai/gpt-oss-120b`); a prefix of a listed id (`groq/llama-3.3-70b` suggests `groq/llama-3.3-70b-versatile`); then edit distance. At most three are shown.

Problems are capability mismatches the catalog reports. For HUMAIN: the model lacks function calling, lacks streaming, is not served over Chat Completions, or caps output below the configured `maxOutputTokens`. Each is one sentence naming the fix.

Where the developer sees it:

| Surface | When | What |
| --- | --- | --- |
| Editor | While typing a `model` string | The known ids (D13) |
| Terminal, `vite dev` | At server start, for `WEB_AGENTS_MODEL` and every agent's `model` | A warning with suggestions and problems, through Vite's logger |
| Server log, any runtime | The first time an id is used with a key | The same warning, once per id and key |
| The chat, in development only | When the provider answers 404 for the model | The model-not-offered sentence, then `Did you mean groq/llama-3.3-70b-versatile?` |
| The chat, in production | Never | The category sentence only; a per-key catalog is account information |

Rules that keep it safe and predictable:

- The check never refuses a request. An id missing from the list still goes to the provider, whose answer is the truth; the check only explains it.
- In development the first use of an id waits up to 2 seconds for the check, so the suggestion is ready if the provider answers 404. In production the check runs in the background and is never awaited.
- The catalog is cached per provider and key for 10 minutes. A failed or slow fetch yields `unverified` and prints nothing.
- The key is sent only to its own provider's models endpoint, and is masked in anything logged (D9).

## Requirements and scenarios

These are written as the ADDED requirements of a new capability, for `openspec/changes/add-humain-and-groq-providers/specs/model-providers/spec.md`. Ids follow the repo's `R-<AREA>-<n>` style.

### Requirement: R-MODEL-1 HUMAIN Node ids resolve through Node's Chat Completions endpoint

A `humain/<model>` id SHALL resolve, when `HUMAIN_NODE_API_KEY` is set, to a language model that calls `https://api.node.humain.com/v1/chat/completions` with the key as a Bearer token and `<model>` sent unchanged.

#### Scenario: A plain id

- **WHEN** `resolveModel("humain/humain-m3", { HUMAIN_NODE_API_KEY: "k" })` is called
- **THEN** it resolves to `{ provider: "humain" }` with a model whose id is `humain-m3`, built by `createOpenAICompatible` with `name: "humain"`, that base URL, `apiKey: "k"` and `includeUsage: true`

#### Scenario: An id with a slash in the model

- **WHEN** the id is `humain/vendor/model-x`
- **THEN** the provider is `humain` and the model sent is `vendor/model-x`

#### Scenario: One client per key

- **WHEN** two ids are resolved with the same key, then one with a different key
- **THEN** the package is loaded and the factory built once for the first key and once more for the second

### Requirement: R-MODEL-2 Groq ids resolve through the Groq provider

A `groq/<model>` id SHALL resolve, when `GROQ_API_KEY` is set, to a model from `@ai-sdk/groq` with `<model>` sent unchanged.

#### Scenario: A bare Groq model

- **WHEN** `resolveModel("groq/llama-3.3-70b-versatile", { GROQ_API_KEY: "k" })` is called
- **THEN** it resolves to `{ provider: "groq" }` with model id `llama-3.3-70b-versatile`, built by `createGroq({ apiKey: "k" })`

#### Scenario: A vendor-qualified Groq model

- **WHEN** the id is `groq/openai/gpt-oss-120b`
- **THEN** the provider is `groq` and the model sent is `openai/gpt-oss-120b`; the id is never treated as an OpenAI model

### Requirement: R-MODEL-3 Hosted catalogs are never rerouted to the AI Gateway

A provider spec SHALL be able to opt out of the AI Gateway fallback, and `openrouter`, `humain` and `groq` SHALL opt out.

#### Scenario: Only a gateway key is set

- **WHEN** `modelAvailability` is asked about `humain/humain-m3` or `groq/llama-3.3-70b-versatile` with only `AI_GATEWAY_API_KEY` (or `VERCEL_OIDC_TOKEN`) set
- **THEN** `enabled` is `false`, `viaGateway` is `false`, and `missingEnv` holds only that provider's key name

#### Scenario: Both keys are set

- **WHEN** the provider's key and a gateway key are both set
- **THEN** the provider's own client is used and `viaGateway` is `false`

#### Scenario: Existing providers keep the fallback

- **WHEN** `openai/gpt-5.5` is asked about with only a gateway key
- **THEN** it is enabled with `viaGateway: true`, as in v0.5.0; `openrouter/…` ids stay excluded, as in v0.5.0

### Requirement: R-MODEL-4 A missing key or package is named

The system SHALL say which variable to set or which package to install, without loading an SDK to find out about the key.

#### Scenario: Missing key

- **WHEN** `humain/humain-m3` is used with no `HUMAIN_NODE_API_KEY`, or `groq/…` with no `GROQ_API_KEY` (unset or an empty string)
- **THEN** the message is `Set HUMAIN_NODE_API_KEY on the server to use humain/humain-m3.` (or the Groq equivalent), with no mention of the gateway or of OpenRouter; the handler answers `GET` with `enabled: false` and `POST` with 503 `chat_disabled`

#### Scenario: Missing package

- **WHEN** the key is set and the package cannot be found
- **THEN** `resolveModel` rejects with `ModelUnavailableError`, code `missing_package`, message `Install @ai-sdk/openai-compatible on the server to use humain/humain-m3 (pnpm add @ai-sdk/openai-compatible).` (or `@ai-sdk/groq`), and the failed load is not cached

#### Scenario: A bare id that is not Claude's

- **WHEN** a bare id such as `humain-m3` or `llama-3.3-70b-versatile` is disabled for lack of `ANTHROPIC_API_KEY`
- **THEN** the message also says that a bare id is read as an Anthropic model and to write `<provider>/<model>`

#### Scenario: An agent's own model

- **WHEN** a `defineWebAgent` agent sets `model: "groq/…"` while the handler's default is another provider and `GROQ_API_KEY` is missing
- **THEN** `GET` still reports the default model as enabled, and a request for that agent answers 503 `chat_disabled` naming `GROQ_API_KEY`

### Requirement: R-MODEL-5 The reasoning option fits the model

The reasoning option sent for a level SHALL depend on the provider and the model, and SHALL be absent where the model's accepted values are not known.

#### Scenario: HUMAIN

- **WHEN** `providerOptionsFor("humain", level, "humain/humain-m3")` is called for any level
- **THEN** it returns `undefined`

#### Scenario: Groq GPT-OSS

- **WHEN** the id is `groq/openai/gpt-oss-120b` or `groq/openai/gpt-oss-20b`
- **THEN** `off` and `low` give `{ groq: { reasoningEffort: "low" } }`, `medium` and `high` give their own value, and no `reasoningFormat` is present

#### Scenario: Groq Qwen

- **WHEN** the id starts with `groq/qwen/`
- **THEN** `off` gives `{ groq: { reasoningEffort: "none", reasoningFormat: "parsed" } }` and the other levels give their own value with `reasoningFormat: "parsed"`

#### Scenario: Any other Groq model

- **WHEN** the id is `groq/llama-3.3-70b-versatile`, `groq/openai/gpt-oss-safeguard-20b`, or a model not in the table
- **THEN** it returns `undefined`

#### Scenario: No id is given

- **WHEN** `providerOptionsFor("groq", "low")` is called without an id
- **THEN** it returns `undefined`; for the seven existing providers the result is the same as in v0.5.0, with or without an id

#### Scenario: Reasoning text still shows

- **WHEN** a HUMAIN or Groq model streams reasoning (`reasoning_content`, `reasoning`, or Groq's parsed format)
- **THEN** the chat receives it as reasoning parts, not as answer text

### Requirement: R-MODEL-6 Model names read like product names

`displayName` SHALL name the host for hosted ids and SHALL not corrupt version numbers.

#### Scenario: The table in decision D5

- **WHEN** `displayName` is called with each id in that table
- **THEN** it returns the "After" column, and the ids in today's tests return what they return in v0.5.0

#### Scenario: The adapter label

- **WHEN** the endpoint's `GET` reports `groq/openai/gpt-oss-120b`
- **THEN** the cloud adapter's default label is `GPT-OSS 120B via Groq (cloud)`

### Requirement: R-MODEL-7 Provider failures are described accurately

A failed model call SHALL be described by what happened, for these hosts as for the others.

#### Scenario: A usage cap

- **WHEN** the provider answers 429 with `weekly_cap_exceeded`, `quota_exceeded` or `partner_credit_limit_exceeded` in the message or the body
- **THEN** the chat shows the usage-limit sentence, not the rate-limit one

#### Scenario: A rate limit

- **WHEN** the provider answers 429 with `rate_limit_exceeded`, or 429 with no recognised code
- **THEN** the chat shows the rate-limit sentence

#### Scenario: A request that is too large

- **WHEN** the provider answers 413
- **THEN** the chat shows the too-large sentence

#### Scenario: The existing categories

- **WHEN** the provider answers 401 or 403, 404, or 5xx
- **THEN** the chat shows the key-rejected, model-not-offered or provider-trouble sentence, as in v0.5.0; any other 4xx shows the generic sentence, with the provider's text appended in development only

#### Scenario: A body that is not the expected envelope

- **WHEN** the error body is not JSON or lacks `error.message`
- **THEN** the description falls back to the status category and nothing throws

### Requirement: R-MODEL-8 The provider's request id is logged, never shown

#### Scenario: A request id header

- **WHEN** a failed response carries `x-request-id: req_123`
- **THEN** the server log line ends with `(request id req_123)` and the chat's message does not contain it, in development or production

#### Scenario: No header, or a hostile one

- **WHEN** the header is absent, longer than 128 characters, or holds characters outside letters, digits, `.`, `:`, `_` and `-`
- **THEN** nothing is appended

### Requirement: R-MODEL-9 Provider keys never leave the server

#### Scenario: A provider echoes the key

- **WHEN** a provider's error text contains the value of `HUMAIN_NODE_API_KEY`, `GROQ_API_KEY` or any other provider's key
- **THEN** the chat message, the 503 body and the server log show `[REDACTED]` in its place

#### Scenario: Vite dev

- **WHEN** `HUMAIN_NODE_API_KEY` or `GROQ_API_KEY` is in `.env.local`
- **THEN** the dev handler receives it; a `VITE_HUMAIN_NODE_API_KEY` or `VITE_GROQ_API_KEY` stops `vite dev` with the existing secret-guard error

#### Scenario: The client bundle

- **WHEN** the package is built
- **THEN** `dist/index.js` contains no `@ai-sdk/` import and neither base URL

#### Scenario: The Next.js example

- **WHEN** `WEB_AGENTS_MODEL` names a `humain/` or `groq/` id and that key is set
- **THEN** the key's value is tainted, so passing it to a client component is a runtime error

### Requirement: R-MODEL-10 Existing providers behave as before

#### Scenario: The v0.5.0 suite

- **WHEN** the existing `models`, `handler`, `model-error`, `cloud-adapter` and `vite-plugin` tests run
- **THEN** they pass without changes to their expectations

#### Scenario: A custom spec

- **WHEN** code written against v0.5.0 builds a `ProviderSpec` with `reasoning(level)` and no `gateway` field
- **THEN** it type-checks and behaves as a gateway-eligible provider

### Requirement: R-MODEL-11 A model id is the provider prefix plus the provider's own id

The system SHALL accept `<provider>/<id as the provider lists it>` for every provider, with a case-insensitive prefix and surrounding whitespace ignored, and SHALL send the model part unchanged.

#### Scenario: Prefix case and whitespace

- **WHEN** `WEB_AGENTS_MODEL` is `" Groq/openai/gpt-oss-120b "`
- **THEN** the provider is `groq` and the model sent is `openai/gpt-oss-120b`

#### Scenario: The model part is never altered

- **WHEN** the model part has upper-case letters, dots or further slashes
- **THEN** it reaches the provider byte for byte

### Requirement: R-MODEL-12 Editors suggest known ids

Every public option and function that takes a model id string SHALL be typed `ModelId`, a union of known ids and any other string.

#### Scenario: Completion

- **WHEN** a developer types the `model` string in `createChatHandler`, `defineWebAgent` or `createVercelChatRoute` in a TypeScript-aware editor
- **THEN** the completion list holds the `KnownModelId` members, including the four `groq/` production ids

#### Scenario: An id that is not listed

- **WHEN** the string is any other value, such as a `humain/` id
- **THEN** it type-checks

#### Scenario: No provider package installed

- **WHEN** a consumer has neither `@ai-sdk/groq` nor `@ai-sdk/openai-compatible` installed
- **THEN** the package's types still resolve without `skipLibCheck`

### Requirement: R-MODEL-13 A mistyped provider is named with a suggestion

`modelAvailability` SHALL return a `hint` for a prefix that is not a provider but is close to one, without any network call.

#### Scenario: A typo

- **WHEN** the id is `humian/humain-m3` or `gorq/llama-3.3-70b-versatile` and no gateway key is set
- **THEN** `enabled` is `false` and `message` contains `Did you mean "humain"?` (or `"groq"`), alongside the existing text

#### Scenario: Grok and Groq

- **WHEN** the prefix is `grok`
- **THEN** the hint offers both `groq` and `xai`

#### Scenario: A model family as the prefix

- **WHEN** the prefix is `claude`, `gpt`, `gemini` or `llama`
- **THEN** the hint names the provider that serves it

#### Scenario: A gateway key is set

- **WHEN** the same ids are used with `AI_GATEWAY_API_KEY`
- **THEN** the id stays enabled through the gateway, `hint` is still returned, and the handler logs it once

#### Scenario: A genuine gateway prefix

- **WHEN** the prefix is not within edit distance 2 of a provider and is not a listed family name (for example `meta/`)
- **THEN** `hint` is empty and nothing is logged

### Requirement: R-MODEL-14 A mistyped model is checked against the provider's list

For providers with a catalog (`groq` and `humain` in this change), the system SHALL tell the developer when a model id is not in the list for their key, suggest the closest ids, and report capability mismatches, without ever refusing or delaying a production request.

#### Scenario: Listing

- **WHEN** `listModels("humain", env)` or `listModels("groq", env)` is called with the key set
- **THEN** it resolves to the ids that key can use, each prefixed with the provider

#### Scenario: A near miss

- **WHEN** `checkModel("groq/llama-3.3-70b", env)` is called and the list holds `llama-3.3-70b-versatile`
- **THEN** `status` is `"unknown"` and `suggestions[0]` is `groq/llama-3.3-70b-versatile`

#### Scenario: A missing vendor segment

- **WHEN** the id is `groq/gpt-oss-120b`
- **THEN** the first suggestion is `groq/openai/gpt-oss-120b`

#### Scenario: A listed id

- **WHEN** the id is in the list
- **THEN** `status` is `"ok"` and `suggestions` is empty

#### Scenario: A capability mismatch on HUMAIN

- **WHEN** the listed model reports no function calling, no streaming, no Chat Completions format, or an output cap below the configured `maxOutputTokens`
- **THEN** `problems` holds one sentence per mismatch, and `status` stays `"ok"`

#### Scenario: No catalog, no key, or a failed fetch

- **WHEN** the provider has no `models` function, the key is missing, or the fetch fails or exceeds its timeout
- **THEN** `status` is `"unverified"`, nothing is printed, and nothing throws

#### Scenario: Vite dev start

- **WHEN** `vite dev` starts with `webAgentsChatDev` and an id whose check is `unknown` or has problems
- **THEN** the terminal shows one warning naming the id, up to three suggestions and each problem

#### Scenario: First use on the server

- **WHEN** the handler first resolves an id with a given key
- **THEN** the check runs once; an `unknown` result or a problem is logged once; later requests with that id and key do not fetch or log again within the cache lifetime

#### Scenario: The request still goes out

- **WHEN** the check says `unknown`
- **THEN** the model call is made anyway and the provider's answer decides the outcome

#### Scenario: The suggestion in the chat, in development

- **WHEN** the provider answers 404 for the model and `NODE_ENV` is not `production`
- **THEN** the chat's error text ends with `Did you mean <first suggestion>?`

#### Scenario: Production

- **WHEN** `NODE_ENV` is `production`
- **THEN** the check is never awaited before a model call, and no suggestion or catalog entry appears in any response body or stream

## Edge cases

Each row says what happens and whether it is new behaviour, existing behaviour that must be kept, or a documented limit.

### Model ids

| Case | What happens | Kind |
| --- | --- | --- |
| `humain/` or `groq/` with nothing after the slash | `parseModelId` throws `TypeError` ("no model after the provider prefix") | Existing |
| More than one slash (`groq/openai/gpt-oss-120b`) | Split at the first slash only | Existing, relied on |
| `groq/openai/…` with `OPENAI_API_KEY` set and no `GROQ_API_KEY` | Disabled, naming `GROQ_API_KEY`; never sent to OpenAI or the gateway | New (R-MODEL-3) |
| Upper-case prefix (`HUMAIN/x`, `Groq/x`) | Accepted: the prefix is case-insensitive | New (D12) |
| Leading or trailing space in `WEB_AGENTS_MODEL` | Trimmed before parsing | New (D12) |
| Bare `humain-m3` or `llama-3.3-70b-versatile` | Read as an Anthropic id. Without an Anthropic key: disabled, with the new hint. With one: Anthropic's 404, shown as "doesn't offer the model" | New hint (D10); rule unchanged |
| An id the key may not use (Node catalogs are per user) | Node answers 404 `model_not_found`; the chat shows the model-not-offered sentence | Existing category |
| A Groq preview model withdrawn at short notice | Same 404 path | Existing category |
| An agent's `model` on a different provider than the handler's | Each id resolves with its own key; a missing one fails only that agent's requests with 503 | Existing (R-MODEL-4) |
| A `LanguageModel` instance passed to `createChatHandler` | Untouched: provider is `"custom"`, no provider options | Existing |

### Keys and environment

| Case | What happens | Kind |
| --- | --- | --- |
| Key set to an empty string | Treated as missing | Existing |
| Key with a stray newline or space | The provider answers 401; the chat shows the key-rejected sentence | Existing category |
| Revoked or inactive key (`invalid_api_key`) | Same 401 path | Existing category |
| Provider key and gateway key both set | Provider wins | Existing |
| Only `OPENROUTER_API_KEY` set with a `humain/` or `groq/` id | No OpenRouter suggestion (that hint is for bare ids only) | Existing; add a test |
| Key rotated while the server runs | Factories are cached per `provider:apiKey`, so the new key builds a new client | Existing |
| `VITE_`-prefixed copy of either key | `vite dev` refuses to start | Existing guard |
| Turbo-run tasks | The key is invisible to tasks unless listed in `globalPassThroughEnv` | New entries |
| Edge runtimes | Both packages use `fetch` only | No change needed |

### Requests and streaming

| Case | What happens | Kind |
| --- | --- | --- |
| A model without function calling (Node: `supports_function_calling: false`) | The provider rejects the tools (400) or ignores them; the chat cannot act on the page | Documented limit: pick a tool-capable model |
| A model without streaming (Node: `supports_streaming: false`) | The request fails; the handler always streams | Documented limit |
| A Node model that refuses Chat Completions (`*_api_required`) | 400; generic sentence, provider text in development | Documented limit; follow-up |
| `maxOutputTokens` (default 8192) above the model's cap | The provider may answer 400 | Documented: set `maxOutputTokens` or `WEB_AGENTS_MAX_OUTPUT_TOKENS` |
| Groq returns 400 because the model produced a malformed tool call (`tool_use_failed`) | Generic sentence; "Try again" resumes the run | Existing path; note in docs |
| Groq 413 from a per-minute token limit on a low tier (large tool list or long history) | The too-large sentence | New (D6) |
| Groq 498 (flex tier at capacity) | Only reachable if an app sets `serviceTier` in `prepareAgent`; generic sentence | Out of scope |
| Reasoning sent back in history | Both SDKs replay earlier reasoning parts in the assistant message. A model that rejects that field fails on step two | Open question, to verify live |
| Qwen on Groq with tools and no `reasoningFormat` | Groq picks a default; explicit `raw` would 400. `parsed` is always sent | New (D4) |
| Parallel tool calls | Both SDKs deliver several calls in one step; the browser runs them as today | Existing |
| Usage missing from the stream | The finish metadata omits usage; nothing fails | Existing (`pickUsage` tolerates it) |
| The person presses Stop | `req.signal` aborts the provider call | Existing |
| An error arrives mid-stream, after a 200 | The stream's `onError` describes it; not an `APICallError`, so the generic sentence | Existing |
| An app sets `providerOptions.groq` or `.humain` in `prepareAgent` | Its settings replace the handler's | Existing |

### Errors and logs

| Case | What happens | Kind |
| --- | --- | --- |
| Node 429 with `Retry-After` | The AI SDK's own retry handling applies; the final failure is described by code | Existing (D8) |
| Node 400 `invalid_body`, `missing_model`, `*_unsupported` | Generic sentence; provider text in development and in the log | Existing |
| 5xx from Node or Groq (500, 502, 503) | Provider-trouble sentence; log carries the request id | New log detail (D7) |
| An upstream provider's error passed through Node unchanged | Category by status; the body is still searched for cap codes | New (D6) |
| A request id header with newline or control characters | Dropped, so a log line cannot be forged | New (D7) |
| A provider message that echoes the key | Masked by value in chat, 503 body and log | New (D9) |
| A key shorter than 8 characters | Not masked by value (avoids blanking common substrings); such a key is not a real one | New (D9) |

### Build and tooling

| Case | What happens | Kind |
| --- | --- | --- |
| Package not installed in an app | `missing_package` 503 with the install command; never a crash at import time (literal dynamic `import()`) | Existing mechanism |
| Bundlers and Vercel's tracer | Follow the literal specifiers; keep them literal, no template strings | Existing convention |
| tsdown must not bundle the SDKs | Both are in `peerDependencies`, so they stay external | New entries |
| Knip | Both are devDependencies imported in `src/server/models.ts`; no ignore entry needed | Check in `pnpm knip` |
| Biome | `@ai-sdk/*` already restricted to `src/server/**` | No change |
| Two copies of `@ai-sdk/provider` | Latest versions of both packages pin `@ai-sdk/provider` 4.0.40; the lockfile has 4.0.36. Types are structural and `isInstance` checks use symbols, but dedupe or bump `ai` and the sibling SDKs together | Check with `pnpm why @ai-sdk/provider` |
| `minimumReleaseAge` | Both latest versions were published in the first days of December 2026; pick a version old enough for the workspace's setting | Install step |
| Registry block copies | `agent-model-selector` is untouched, so the registry identity test is unaffected | No change |
| Capture scripts | `capture/chat.capture.ts` detects any `*_API_KEY` in `.env.local`; works with either key | No change |

### Model id guidance

| Case | What happens | Kind |
| --- | --- | --- |
| Right provider, wrong model (`groq/llama-3.3-70b`) | Warning at `vite dev` start and on first server use, with up to three suggestions; the provider's 404 follows, and in development the chat shows the first suggestion | New (D15) |
| Vendor segment left out (`groq/gpt-oss-120b`) | The suggestion restores it (`groq/openai/gpt-oss-120b`) | New (D15) |
| Dash and dot confused, or wrong case, in the model part | Matched by the "ignoring case and punctuation" rank | New (D15) |
| Nothing in the list is close | The warning lists the first ten ids and the total count instead of suggestions | New (D15) |
| The id is right but the list omits it (a model the key can use but the provider does not list) | A warning is printed; the request still succeeds. The check never refuses | Accepted false positive |
| The models endpoint is down, slow or rate-limited | `unverified`; nothing printed; the chat works | New (D15) |
| The key is wrong | The models call answers 401; `unverified`; the model call then produces the key-rejected sentence | New (D15) |
| Typo in the provider (`humian/…`) with a gateway key set | The id is sent to the gateway, which answers 404; the server log already holds the "did you mean" warning | New (D14) |
| `grok/…` | The hint offers both `groq` and `xai`; nothing is guessed | New (D14) |
| A provider without a catalog function (the seven existing ones) | `unverified`; prefix hints and editor suggestions still apply | Follow-up |
| An agent's `model` | Checked like the default: at `vite dev` start for every registered agent, and on first use | New (D15) |
| A `LanguageModel` instance instead of a string | Never checked | Existing |
| Serverless cold starts | One models call per cold instance per id, in the background in production | Accepted cost |
| Many instances, same wrong id | Each logs the warning once | Accepted |
| `KnownModelId` goes stale (a Groq model retired) | The editor still suggests it; the run-time check reports it as unknown | Accepted; refresh the union when the docs' ids change |
| HUMAIN model listed without tool calling or streaming | A problem line names the missing capability and says to pick another model | New (D15) |
| HUMAIN model not served over Chat Completions | A problem line says this release reaches Node over Chat Completions only | New (D15) |
| Configured `maxOutputTokens` above the model's cap | A problem line gives both numbers and names `WEB_AGENTS_MAX_OUTPUT_TOKENS` | New (D15) |
| Catalog fields missing or shaped differently than expected | The entry is used for its id only; capability checks are skipped | New (D15) |
| Tests and CI | `checkModel` uses the global `fetch`; unit tests stub it; no test reaches a network | Test plan |

## Tasks, file by file

Ordered so that each group leaves `pnpm check` green.

### 1. Dependencies and env plumbing

- [ ] `packages/chat/package.json`: add `@ai-sdk/openai-compatible` (`>=3`) and `@ai-sdk/groq` (`>=4`) to `peerDependencies`, mark both `optional` in `peerDependenciesMeta`, add both to `devDependencies` (`^3.0.x`, `^4.0.x`)
- [ ] `pnpm install`; confirm one resolved copy of `@ai-sdk/provider` (`pnpm why @ai-sdk/provider`), bumping `ai` and the sibling SDKs together if not
- [ ] `turbo.json`: add `HUMAIN_NODE_API_KEY` and `GROQ_API_KEY` to `globalPassThroughEnv`

### 2. `packages/chat/src/server/models.ts`

- [ ] `ProviderSpec`: add `gateway?: boolean` and change `reasoning` to `(level, model?) => …`, both documented
- [ ] Add the `humain` and `groq` specs (decision D2); set `gateway: false` on `openrouter`
- [ ] Add `groqReasoning(level, model)` implementing the D4 table (exact match for the two GPT-OSS ids, prefix match for `qwen/`)
- [ ] `modelAvailability`: replace `provider !== "openrouter"` with `spec?.gateway !== false`; add the bare-id hint (D10)
- [ ] `providerOptionsFor`: pass the provider-side model to `spec.reasoning`; keep the gateway branch as is
- [ ] Add `maskProviderKeys(text, env)` (D9)
- [ ] Update the file header and the "option names checked against the installed SDKs" comment with the two packages, their versions and the date

### 3. `packages/chat/src/server/model-error.ts`

- [ ] Add the usage-limit and 413 sentences; order the checks as in D6
- [ ] Match categories against `message` plus `responseBody`
- [ ] Append the sanitised request id to `log` (D7)

### 4. `packages/chat/src/server/handler.ts`

- [ ] Apply `maskProviderKeys` to the model-error message and log, the `ModelUnavailableError` log and 503 body, and the generic catch's log
- [ ] Update the `model` option's doc comment to list `groq/…` and `humain/…`

### 5. `packages/chat/src/shared.ts`

- [ ] `displayName`: host map and suffix rule, token-based version join, casing list (D5); update the doc comment's examples

### 6. Tests (see Test plan)

- [ ] `packages/chat/test/models.test.ts`, `model-error.test.ts`, `handler.test.ts`, `cloud-adapter.test.ts`, `vite-plugin.test.ts`

### 7. Examples

- [ ] `examples/playground/.env.example`, `examples/ecommerce/.env.example`, `examples/flights/.env.example`: add a commented pair for each host, with its install command, for example `# WEB_AGENTS_MODEL=groq/openai/gpt-oss-120b   # pnpm add @ai-sdk/groq` and `# WEB_AGENTS_MODEL=humain/<id from GET /models>   # pnpm add @ai-sdk/openai-compatible`
- [ ] `examples/nextjs/lib/env.server.ts`: taint the active provider's key (D11); keep the `server-only` import
- [ ] `examples/nextjs`: mirror the env example lines if the app has an env example file

### 8. Docs

- [ ] `docs/reference/chat/resolve-model.md`: two rows in the Providers table; the `ProviderSpec` field list (`gateway`, `reasoning(level, model?)`); the gateway note ("except `openrouter/`, `groq/` and `humain/` ids"); new `displayName` examples; the checked-on line
- [ ] `docs/build/add-the-chat.mdx`: two rows in "Pick a model", plus one short paragraph per host: where the model ids come from (Node: `GET /models` for your key; Groq: the models page), and that the model must support tool calling and streaming
- [ ] `docs/reference/chat/create-chat-handler.md`: the `model` row and the optional-peers note
- [ ] `docs/reference/chat/README.md`, `packages/chat/README.md`, root `README.md`: provider lists
- [ ] `docs/more/deploy.md` and `docs/reference/vercel-api/create-vercel-chat-route.md`: key variable rows
- [ ] `apps/docs/components/landing/faq-data.ts`: the "Which models can the chat use?" answer
- [ ] A "Limits" note where the hosts are introduced: HUMAIN models that require the Responses or Messages API are not supported yet; Groq low-tier token limits can return 413 with large tool lists

### 9. Repo guidance and release

- [ ] `CLAUDE.md`: the model-id gotcha (hosted prefixes never reroute to the gateway; reasoning is model-aware) and the `packages/chat` line in Project Structure
- [ ] `.agents/plans/00-web-agents-roadmap.md`: the provider lists in the default-model row and the handler sketch
- [ ] `.changeset/<name>.md`: minor for `@webmcp-agents/chat`, naming both hosts and the ride-along fixes

### 10. OpenSpec artifacts

- [ ] `openspec/changes/add-humain-and-groq-providers/proposal.md` (Why, What Changes, from Summary and Scope)
- [ ] `design.md` (from Design decisions and Edge cases)
- [ ] `specs/model-providers/spec.md` (from Requirements and scenarios, under `## ADDED Requirements`)
- [ ] `tasks.md` (this section)

### 11. Model id guidance (D12 to D15)

- [ ] `models.ts`: lower-case the prefix and trim the id in `parseModelId`; trim `WEB_AGENTS_MODEL` where the handler and `createVercelChatRoute` read it
- [ ] New `packages/chat/src/model-ids.ts` (type-only, importable by `/agent` and `/server`): `KnownModelId` and `ModelId`; use `ModelId` in `ChatHandlerOptions.model`, `WebAgent.model`, `resolveModel`, `modelAvailability`, `parseModelId` and the Vercel route's `model`
- [ ] `models.ts`: `hint` on `ModelAvailability`; the nearest-provider lookup with the family-name table (D14); fold the hint into `message` when disabled
- [ ] `models.ts`: `ProviderSpec.models?`; the Groq and HUMAIN implementations; a per-provider-and-key cache with a 10-minute lifetime; `listModels`, `checkModel` and the suggestion ranking; export both from `server/index.ts`
- [ ] `handler.ts`: check each id once per key (awaited up to 2 seconds in development, background in production); log warnings through the masked logger; log a gateway-prefix hint once
- [ ] `model-error.ts`: accept an optional suggestion and append it to the development message for a 404
- [ ] `vite/index.ts`: at `configureServer`, check the default model and each registered agent's model, and print warnings with Vite's logger
- [ ] Docs: a "Finding a model id" part in `docs/build/add-the-chat.mdx` (the naming rule, a `listModels` snippet, what the warnings look like); `listModels`, `checkModel`, `ModelId` and `hint` in `docs/reference/chat/resolve-model.md`; a type-checked snippet under `docs/_examples/shared/reference/chat/`
- [ ] `CLAUDE.md`: the naming rule and "the catalog check explains, it never refuses"

## Test plan

All unit tests mock the SDK packages with `vi.doMock`, as `models.test.ts` does today for `@ai-sdk/openai`. No test calls a live API or needs a key.

| File | Cases to add |
| --- | --- |
| `test/models.test.ts`, `parseModelId` | `humain/humain-m3`; `groq/llama-3.3-70b-versatile`; `groq/openai/gpt-oss-120b` (provider `groq`, model `openai/gpt-oss-120b`); `humain/` and `groq/` throw |
| `test/models.test.ts`, `modelAvailability` | Enabled with each key; disabled without, with the exact message and `missingEnv` of one name; disabled with only a gateway key; disabled with only `VERCEL_OIDC_TOKEN`; provider wins when both keys are set; empty-string key is missing; no OpenRouter suggestion for slash ids; the bare-id hint for `humain-m3`, and its absence for `claude-opus-5-5`; `openai/gpt-5.5` and `openrouter/…` results unchanged |
| `test/models.test.ts`, `resolveModel` | `createOpenAICompatible` called once per key with `{ name, baseURL, apiKey, includeUsage: true }`; `createGroq` called with `{ apiKey }`; the vendor-qualified id reaches Groq intact; `missing_package` for each package, with the failed load not cached (a second call retries the import); `missing_env` for each |
| `test/models.test.ts`, `providerOptionsFor` | Every row of the D4 table, for all four levels; `groq` without an id; `humain` with any id; the existing seven providers with and without an id; the gateway branch unchanged |
| `test/models.test.ts`, `displayName` | Every row of the D5 table; the six existing expectations untouched; `claude-3-5-sonnet-20241022` joins `3-5` only |
| `test/models.test.ts`, `maskProviderKeys` | A key inside a sentence; two different keys; a key appearing twice; a short value left alone; unset variables ignored |
| `test/model-error.test.ts` | 429 with each of the three cap codes in the body only, and in the message only; 429 `rate_limit_exceeded`; bare 429; 413; a non-JSON body; request id appended to `log` and absent from `message` in dev and production; no header; an over-long header; a header with a newline; the `request-id` spelling |
| `test/handler.test.ts` | `WEB_AGENTS_MODEL=humain/…` and `groq/…` with no key: `GET` reports `enabled: false` and the right `provider`, `POST` answers 503 naming the variable; with the key and a mocked package: `GET` reports `provider: "humain"` or `"groq"`; an agent whose `model` is a `groq/` id with the key missing answers 503 while the default stays enabled; a provider error that echoes the key is masked in the stream's error text |
| `test/cloud-adapter.test.ts` | The label for a `groq/` and a `humain/` model reported by `GET` |
| `test/vite-plugin.test.ts` | `HUMAIN_NODE_API_KEY` and `GROQ_API_KEY` pass the default `envKeys`; their `VITE_` forms trip the secret guard |

Model id guidance adds these, with `fetch` stubbed:

| File | Cases to add |
| --- | --- |
| `test/models.test.ts`, `parseModelId` | Mixed-case prefixes; surrounding whitespace; the model part left byte for byte |
| `test/models.test.ts`, hints | Each row of the D14 table; a distant prefix gives no hint; the hint is in `message` when disabled and only in `hint` when a gateway key enables the id |
| `test/models.test.ts`, `listModels` and `checkModel` | Groq and HUMAIN list parsing; ids returned with the prefix; each suggestion rank, in order; at most three suggestions; the no-close-match case; each HUMAIN problem line; malformed catalog entries; 401, 500, a timeout and a thrown `fetch` all give `unverified`; one fetch for two checks within the cache lifetime; a different key fetches again; the key appears only in the `Authorization` header of the provider's own URL |
| `test/handler.test.ts` | One warning for an unknown id across several requests; no warning for a listed id; production never awaits the check (a never-resolving `fetch` does not delay the response); development 404 carries the suggestion in the stream's error text; production 404 does not |
| `test/vite-plugin.test.ts` | A warning at server start for an unknown default model and for an agent's model; silence when the check is `ok` or `unverified` |
| A type test (`expectTypeOf` or a `// @ts-expect-error` file) | `ModelId` accepts a known id and an arbitrary string; the built `.d.ts` imports no provider package |

Not covered by automated tests, by design: tool calling, streaming and reasoning against the real services. Those are the manual checks in the next section.

## Verification

### Automated

```bash
pnpm --filter @webmcp-agents/chat exec vitest run test/models.test.ts test/model-error.test.ts test/handler.test.ts
pnpm check                         # biome, konsistent, knip, typecheck, test, build, size
pnpm turbo run check-exports       # publint + are-the-types-wrong
pnpm --filter @webmcp-agents/docs test   # blume validate: doc links

# the client entry holds no provider SDK and no provider URL
pnpm --filter @webmcp-agents/chat build
! grep -qE "@ai-sdk|@openrouter|api\.node\.humain\.com|api\.groq\.com" packages/chat/dist/index.js
```

### Manual, with real keys

Keys go in `examples/ecommerce/.env.local` or the shell environment. They are never pasted into a chat, a commit or a log.

1. **Catalog.** List what each key can use, and pick a model that supports tools and streaming.

   ```bash
   curl -s https://api.node.humain.com/v1/models -H "Authorization: Bearer $HUMAIN_NODE_API_KEY" \
     | jq '.data[] | {id, node: (.node | {api_interface, supported_formats, supports_streaming, supports_function_calling, max_output_tokens})}'
   curl -s https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_API_KEY" | jq '.data[].id'
   ```
2. **Endpoint.** Set `WEB_AGENTS_MODEL` to a `humain/` id, run `pnpm dev`, and check `curl -s localhost:5174/api/chat`: `enabled: true`, `provider: "humain"`. Repeat with a `groq/` id.
3. **A tool turn.** In Field Store, ask "what is in my cart?": the `get_cart` call shows under the cursor and the answer names the item. Then a two-step turn ("add the Ocean Tee and open the cart") to exercise history with a tool result.
4. **Label.** The adapter switcher reads `<Model> via Groq (cloud)` or `HUMAIN M3 (cloud)`.
5. **Reasoning on Groq.** With `groq/openai/gpt-oss-120b` and with `groq/qwen/qwen3.8-27b`: thinking appears in the reasoning disclosure, never as `<think>` text; a second step after a tool result does not fail. With `groq/llama-3.3-70b-versatile`: no reasoning option is sent and the turn works.
6. **Reasoning on HUMAIN.** A multi-step turn with a model that emits reasoning does not fail on the second step.
7. **Missing key.** Remove the key: the widget shows "Chat isn't configured" and the server log names the variable.
8. **Bad key.** Set a wrong key: the chat shows the key-rejected sentence; the log line carries the status and, when the provider sends one, the request id; the key's value appears nowhere.
9. **Wrong model.** Set an id the key cannot use: the model-not-offered sentence.
10. **Only a gateway key.** With `AI_GATEWAY_API_KEY` set and the provider key removed, a `groq/` or `humain/` id stays disabled.
11. **Next.js example.** Repeat steps 2 and 3 on port 5176 to confirm the built `dist` path and the taint.

### Manual, model id guidance

1. In an editor, type `model: "` inside `createChatHandler({ … })`: the `groq/` ids are offered.
2. Set `WEB_AGENTS_MODEL=groq/llama-3.3-70b` and start `pnpm dev`: the terminal names `groq/llama-3.3-70b-versatile`. Send a message: the chat's error ends with the same suggestion.
3. Set `WEB_AGENTS_MODEL=humian/humain-m3`: the server log and the 503 say `Did you mean "humain"?`.
4. Run a one-off script that prints `await listModels("humain", process.env)`: the ids match the curl output from step 1 of the previous list.
5. Build an example for production and repeat step 2: the chat shows only the model-not-offered sentence; the suggestion is in the server log.

## Open questions, risks and follow-ups

### To confirm with real keys before release

| Question | Why it matters | If the answer is bad |
| --- | --- | --- |
| Which HUMAIN model ids does the key list, and do the chosen ones report `supports_function_calling` and `supports_streaming`? | The docs need a real id; the chat needs both capabilities | Document the working ids only |
| Do those models accept Chat Completions, or do some answer `*_api_required`? | Decides how urgent the per-model endpoint follow-up is | Bring the follow-up forward |
| Does a second step fail when the assistant message carries earlier reasoning? | Both SDKs replay it | Strip reasoning parts from history for that provider in `prepareAgent`, or in the spec |
| Does Groq accept `reasoningFormat: "parsed"` with `reasoningEffort: "none"` on Qwen? | D4 sends both for `off` | Drop `reasoningFormat` for `off` |
| Does Groq return `x-request-id` on errors? | Its errors page does not say | Nothing to change: the log line simply has no id |
| How does the AI SDK's retry treat a cap error with a long `Retry-After`? | Two pointless retries would delay the usage-limit message by a few seconds | Mark cap errors non-retryable in a follow-up |
| What does a HUMAIN key look like? | Only affects whether the generic `secretKey` detector would also catch it; D9 masks by value regardless | None |

### Risks

- **Catalog drift.** Groq's preview models change at short notice, and the D4 table names two exact ids and one prefix. An unlisted model degrades to "no reasoning option", never to an error.
- **Tool-call quality on open-weight models.** Malformed tool calls surface as a generic error with "Try again". The docs should recommend a model per host that handles tools well, once tested.
- **Low-tier Groq limits.** A page with many tools can exceed a per-minute token limit on the first request. The 413 sentence explains it; the tool allowlist and agent tool subsets are the remedy.
- **`displayName` is shared code.** The version-join rule changes for every provider. The test table in D5 plus the six existing expectations guard it.
- **Public type change.** `ProviderSpec` gains one optional field and one optional parameter. Both are additive.

### Follow-up changes, not part of this one

1. Pick Node's endpoint per model from a cached `GET /models` (`api_interface`), using `@ai-sdk/openai` or `@ai-sdk/anthropic` against Node's base URL for models that require the Responses or Messages API.
2. A base-URL override per provider, for proxies and private deployments.
3. A reasoning table for HUMAIN models once their accepted fields are known.
4. A server-side model list for the chat's picker, fed by the provider's catalog.
5. Extend the core `secretKey` detector to `gsk_` keys, weighed against the `/redact` entry's 2.9 KB budget.

A sixth follow-up comes from the guidance layer: catalog functions for the seven existing providers, so that `checkModel` covers every prefix, and a script that refreshes `KnownModelId` from those catalogs.
