# Design

The full source of this change is `source/plan.md`, a byte-for-byte copy of the plan. The sections below are
reproduced from it without edits: the provider facts and their sources, where providers are wired today, decisions D1
to D15, every edge-case table, the test plan, the verification steps, and the open questions, risks and follow-ups.
Every code block and table is normative. Where this file, the spec, the proposal or the tasks are silent or unclear,
`source/plan.md` decides.

No call was made to either live API (HUMAIN Node or Groq) while writing the plan or this change. The items under
"To confirm with real keys before release" stay open until they are answered with real keys.

See `proposal.md` (Why) for motivation, `specs/model-providers/spec.md` for the requirements, and
`notes/discrepancies.md` for the places where the plan and the repo at v0.5.0 disagree.

D16 to D18 (after D15) were added after the manual checks with a real HUMAIN key (task group 15; evidence in
`notes/phase-15-findings.md`). They are not in `source/plan.md`, and where they disagree with it they decide; the
table "Plan statements that D16 to D18 supersede" lists each such place. Their requirements are R-MODEL-15 to
R-MODEL-17 and their tasks are group 17.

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

### D16. A model that cannot stream gets simulated streaming

Added after the manual checks (`notes/phase-15-findings.md`): the only HUMAIN model a real key listed,
`humain-m3-preview`, reports `supports_streaming: false`, and Node answers a streamed request with 400
`non_stream_required` ("Streaming is not supported"). The handler always streams, so every chat turn failed. A
non-streamed call to the same model works and returns tool calls and `reasoning_content`.

`resolveModel` (`server/models.ts`) wraps such a model with the AI SDK's simulated streaming:

```ts
import { simulateStreamingMiddleware, wrapLanguageModel } from "ai";

wrapLanguageModel({ model, middleware: simulateStreamingMiddleware() });
```

- **Known from the catalog.** When the provider's cached catalog (the one `checkModel` and `listModels` read, D15)
  has an entry for the model with `streaming: false`, the model is wrapped before it is returned. Only the cache is
  read: `resolveModel` never fetches the catalog and never waits for it.
- **Fallback, when the catalog is not known yet.** Production never awaits the check (D15), so the first request may
  come before the catalog. For a provider with a `models` function (`groq`, `humain`), the returned model carries a
  middleware whose `wrapStream` calls `doStream`; when that throws an `APICallError` with status 400 whose message or
  body matches `non_stream_required` or `Streaming is not supported` (case-insensitive), it remembers
  `<provider>:<model>` for the life of the process and serves the same step once more through `doGenerate`, simulated.
  Later requests for that model are simulated from the start. Any other error is rethrown unchanged, and the fallback
  never runs twice for one step.
- **What the person sees.** The answer's text arrives in one piece instead of word by word. Tool calls and reasoning
  still arrive as their own parts, so the cursor, the tool cards and the reasoning disclosure work as with a streaming
  model. Stop still aborts the call (`req.signal` reaches `doGenerate`).
- **The catalog check.** The D15 problem line "`<id>` does not support streaming, which the chat needs" becomes a note:
  "`<id>` does not stream; the chat simulates streaming, so its text arrives in one piece." It stays in `problems`
  (it is still a capability the catalog reports missing) and `status` stays `"ok"`.
- The other seven providers are not wrapped. `wrapLanguageModel` keeps `provider` and `modelId`, so labels, telemetry
  and `GET` are unchanged.

Rejected: a non-streaming code path in the handler (two response shapes to keep in step with the AI SDK's UI stream),
and refusing the model (the key's only model would be unusable).

### D17. A 400 "Unsupported model" is the model-not-offered case

Node answers an id the key cannot use with **400** `Unsupported model: <id>`, not the 404 `model_not_found` this plan
assumed. `category()` in `model-error.ts` treats a 400 whose matched text (message plus body, D6) contains
`unsupported model` or `model_not_found` (case-insensitive) exactly like a 404: the model-not-offered sentence, and in
development the `Did you mean <id>?` suggestion (D15). Every other 400 keeps the generic sentence.

### D18. Model errors reach the widget as a code

The widget chooses what it shows by error code only (`customize/errors.ts`), but the handler's stream `onError` sent
plain text and `adapter/wire.ts` yielded the error part without a code, so every model failure read "Something went
wrong" (`unknown`). The fix follows the repo's tool-error convention, `Error [<code>]: <text>`:

- **The code.** `describeModelError` gains three additive fields, `code`, `sentence` (the category sentence) and
  `detail` (development only); `message` and `log` keep their current text. `code` is chosen with the sentence:

  | Category (D6, D17) | `code` |
  | --- | --- |
  | Usage cap, 402, out of credits | `provider_limit` (new) |
  | 401, 403 | `provider_auth` (new) |
  | 404, and D17's 400 | `model_unavailable` (new) |
  | 413 | `request_too_large` (new) |
  | 429 | `rate_limited` (existing) |
  | 5xx | `busy` (existing) |
  | Anything else, and a failure that is not an `APICallError` | `unknown` (existing) |

- **The stream text.** The handler's `onError` returns `Error [<code>]: <sentence>`. In development, and only there,
  a newline and `detail` follow: the status and the provider's text, then `Did you mean <id>?` when there is a
  suggestion. Production sends the sentence alone; the detail is in the server log only, as today. The text is still
  masked (D9). The two tool-call branches of `onError` (`NoSuchToolError`, `InvalidToolInputError`) are unchanged.
- **The wire.** `adapter/wire.ts` parses `^Error \[([a-z_]+)\]: ` from an `error` chunk: the code goes through
  `chatErrorCode` into the part's `code`, the first line is `error`, and anything after the first newline is a new
  optional `detail` on the error part, carried through the session to `AgentChatError`. Text without the prefix
  (an older server) keeps today's behaviour: no code, so `unknown`.
- **The widget.** It shows the catalog's text for the code, translated (`errors.<code>`); when the error has a
  `detail`, it shows it under that text, smaller. There is no browser-side development check: the server only sends a
  detail in development. `<AgentChat>` and the registry's `agent-chat` block both do this.
- **The catalog.** `ChatErrorCode` and `CHAT_ERROR_CODES` gain the four codes, with English (`customize/en.ts`),
  Arabic (`locales/ar.ts`) and Spanish (`locales/es.ts`) text:

  | Code | English |
  | --- | --- |
  | `provider_auth` | The AI provider rejected the server's API key, so the assistant can't answer right now. |
  | `model_unavailable` | The AI provider doesn't offer the model this site is set to use. |
  | `provider_limit` | The AI provider account has reached its usage limit, so the assistant can't answer right now. |
  | `request_too_large` | This conversation is too large for the AI provider. Start a new conversation or try again in a moment. |

- **Docs.** `docs/reference/chat/chat-error-codes.md` and `docs/more/chat-localization.mdx` list the four codes;
  `docs/reference/chat/adapter-types.md` (the error part) and `use-agent-chat.md` (`AgentChatError`) gain `detail`.
- **Compatibility.** Additive for clients: an older widget reading a newer server gets a code it may not know, which
  `chatErrorCode` maps to `unknown`. A page that passes a full custom `errors` catalog gets English for the four new
  codes until it adds them (`ChatMessagesInput` is partial). The handler's stream error text changes shape (the
  prefix); an existing test asserting the exact old text is updated, and that is the one intended exception to
  R-MODEL-10.

### Plan statements that D16 to D18 supersede

The plan's text above is kept verbatim (the coverage check compares it with `source/plan.md`). Where it now
disagrees with D16 to D18, these decide:

| Plan statement | Where | Now |
| --- | --- | --- |
| "The handler runs one model step per request and always streams" | Where providers are wired today | Still streams to the browser; a model that cannot stream is simulated (D16) |
| "The chat needs streaming and function calling" | Provider facts, HUMAIN Node | The chat needs function calling; a non-streaming model is simulated (D16) |
| "A model without streaming … The request fails; the handler always streams \| Documented limit" | Edge cases, Requests and streaming | Works, simulated; its text arrives in one piece (D16) |
| D15 problem line: the model "lacks streaming" | D15, Edge cases (Model id guidance) | A note that streaming is simulated, not a failure (D16) |
| "Node answers 404 `model_not_found`" for an id the key may not use | Edge cases, Model ids; Provider facts | Node answers 400 `Unsupported model: <id>`; same category (D17) |
| The development suggestion appears "when the provider answers 404" | D15 surfaces table | 404, or D17's 400 |
| "These are server-written English strings … no message-catalog key is added" | D6 | The sentences stay server-side (log, `error`, the stream's text); the widget shows catalog text by code (D18) |
| "the chat shows the key-rejected / model-not-offered / usage-limit / too-large / rate-limit / provider-trouble sentence" | R-MODEL-7, tasks 15.8, 15.9 | The widget shows `errors.<code>` for that category, translated (D18) |
| Task 8.2: "the model must support tool calling and streaming" | Tasks | Tool calling only; a model that does not stream works, with its text in one piece (task 17.4) |

## Requirements and scenarios

These are written as the ADDED requirements of a new capability, for `openspec/changes/add-humain-and-groq-providers/specs/model-providers/spec.md`. Ids follow the repo's `R-<AREA>-<n>` style.

The requirements and every scenario are in `specs/model-providers/spec.md`.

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
