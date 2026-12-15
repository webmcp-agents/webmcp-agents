# model-providers Specification

## Purpose

Resolves a `<provider>/<model>` id to a language model on the chat server, says which key or package is missing, sends each model the options it accepts, names it like a product, describes its failures, keeps provider keys on the server, and helps a developer find and correct a model id. After the manual checks it also serves models that cannot stream (simulated) and gives the chat a code for each model failure, so the person reads it in the page's language.

## Requirements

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

The provider's request id SHALL be logged, never shown.

#### Scenario: A request id header

- **WHEN** a failed response carries `x-request-id: req_123`
- **THEN** the server log line ends with `(request id req_123)` and the chat's message does not contain it, in development or production

#### Scenario: No header, or a hostile one

- **WHEN** the header is absent, longer than 128 characters, or holds characters outside letters, digits, `.`, `:`, `_` and `-`
- **THEN** nothing is appended

### Requirement: R-MODEL-9 Provider keys never leave the server

Provider keys SHALL never leave the server. The server SHALL call its `onSecret(value)` hook with each key value it reads, so a framework can taint it without app code that rebuilds model or key logic.

#### Scenario: A provider echoes the key

- **WHEN** a provider's error text contains the value of `HUMAIN_NODE_API_KEY`, `GROQ_API_KEY` or any other provider's key
- **THEN** the chat message, the 503 body and the server log show `[REDACTED]` in its place

#### Scenario: Vite dev

- **WHEN** `HUMAIN_NODE_API_KEY` or `GROQ_API_KEY` is in `.env.local`
- **THEN** the server file run by the Vite plugin receives it; a `VITE_HUMAIN_NODE_API_KEY` or `VITE_GROQ_API_KEY` stops `vite dev` with the existing secret-guard error

#### Scenario: The client bundle

- **WHEN** the packages are built
- **THEN** no `client` entry contains an `@ai-sdk/` import other than the realtime provider packages it loads on demand, and no provider base URL

#### Scenario: The Next.js example

- **WHEN** a server model uses `humain` or `groq` and that key is set, and the server has `onSecret: (value) => taint(…, process, value)`
- **THEN** the key's value is tainted, so passing it to a client component is a runtime error, and the example has no `env.server.ts`

### Requirement: R-MODEL-10 Existing providers behave as before

Existing providers SHALL behave as before.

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

Every public option that takes a model id SHALL be typed so editors suggest known ids: the `model` of each entry in the server's `models` SHALL complete the `KnownModelId` members for its `provider`, and accept any other string.

#### Scenario: Completion

- **WHEN** a developer types `models: { fast: { provider: "groq", model: "" } }` in `createWebMCPAgentServer` in a TypeScript-aware editor
- **THEN** the completion list holds the `KnownModelId` members for `groq`, including the four production ids

#### Scenario: An id that is not listed

- **WHEN** the string is any other value, such as a `humain` id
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

- **WHEN** the server checks `groq/llama-3.3-70b` and the list holds `llama-3.3-70b-versatile`
- **THEN** the result is unknown and the first suggestion is `groq/llama-3.3-70b-versatile`

#### Scenario: A missing vendor segment

- **WHEN** the id is `groq/gpt-oss-120b`
- **THEN** the first suggestion is `groq/openai/gpt-oss-120b`

#### Scenario: A listed id

- **WHEN** the id is in the list
- **THEN** the result is ok with no suggestions

#### Scenario: A capability mismatch on HUMAIN

- **WHEN** the listed model reports no function calling, no streaming, no Chat Completions format, or an output cap below the configured `maxOutputTokens`
- **THEN** one sentence per mismatch is reported, and the result stays ok

#### Scenario: No catalog, no key, or a failed fetch

- **WHEN** the provider has no `models` function, the key is missing, or the fetch fails or exceeds its timeout
- **THEN** the result is unverified, nothing is printed, and nothing throws

#### Scenario: Vite dev start

- **WHEN** `vite dev` starts with the `webMCPAgents` plugin and a server model whose check is unknown or has problems
- **THEN** the terminal shows one warning naming the model, up to three suggestions and each problem

#### Scenario: First use on the server

- **WHEN** the server first resolves an id with a given key
- **THEN** the check runs once; an unknown result or a problem is logged once; later requests with that id and key do not fetch or log again within the cache lifetime

#### Scenario: The request still goes out

- **WHEN** the check says unknown
- **THEN** the model call is made anyway and the provider's answer decides the outcome

#### Scenario: The suggestion in the chat, in development

- **WHEN** the provider answers 404 for the model and `NODE_ENV` is not `production`
- **THEN** the chat's error text ends with `Did you mean <first suggestion>?`

#### Scenario: Production

- **WHEN** `NODE_ENV` is `production`
- **THEN** the check is never awaited before a model call, and no suggestion or catalog entry appears in any response body or stream

### Requirement: R-MODEL-15 A model that cannot stream still answers

A model whose provider cannot stream it SHALL be served through the AI SDK's simulated streaming, so the chat works with it; the chat's stream to the browser SHALL keep its shape (decision D16).

#### Scenario: The catalog says the model does not stream

- **WHEN** the provider's cached catalog lists the model with `streaming: false` and `resolveModel` is called for it
- **THEN** the model returned is wrapped with `simulateStreamingMiddleware()`, keeps its `provider` and `modelId`, and `resolveModel` makes no catalog request of its own

#### Scenario: The catalog is not known yet

- **WHEN** a `humain/` or `groq/` model's `doStream` fails with 400 and `non_stream_required` or `Streaming is not supported` in its message or body
- **THEN** the same step is served once more through `doGenerate`, simulated, and its text, tool calls and reasoning reach the stream as parts; later requests for that provider and model are simulated from the start

#### Scenario: Any other failure

- **WHEN** `doStream` fails with any other error, or the simulated retry fails
- **THEN** that error is described as before (R-MODEL-7) and no further retry is made

#### Scenario: Streaming models are untouched

- **WHEN** the model streams, or its provider has no `models` function (the seven existing providers)
- **THEN** nothing about the call changes

#### Scenario: The catalog check

- **WHEN** `checkModel` reads a HUMAIN entry with `supports_streaming: false`
- **THEN** `problems` holds the note that streaming is simulated and the text arrives in one piece, not a sentence saying the model cannot be used, and `status` stays `"ok"`

### Requirement: R-MODEL-16 A 400 for an unknown model is the model-not-offered case

A 400 whose text matches `unsupported model` or `model_not_found` (case-insensitive) SHALL be described like a 404 (decision D17).

#### Scenario: Node's answer for a model the key cannot use

- **WHEN** the provider answers 400 with `Unsupported model: humain-m3`
- **THEN** the description is the model-not-offered category, with code `model_unavailable`

#### Scenario: The suggestion, in development

- **WHEN** that 400 arrives, `NODE_ENV` is not `production`, and the catalog check has a suggestion
- **THEN** the chat's error text ends with `Did you mean <first suggestion>?`

#### Scenario: Other 400s

- **WHEN** the provider answers 400 with any other text
- **THEN** the generic category and code `unknown` apply, as before

### Requirement: R-MODEL-17 The chat shows each model failure in the page's language

A failed model call SHALL reach the browser with an error code, and the widget SHALL show the message catalog's text for that code (decision D18).

#### Scenario: The code in the stream

- **WHEN** a model call fails in the handler
- **THEN** the stream's error text is `Error [<code>]: <sentence>`, where the code is `provider_auth` for 401 or 403, `model_unavailable` for 404 or R-MODEL-16's 400, `provider_limit` for a usage cap, 402 or an empty account, `request_too_large` for 413, `rate_limited` for 429, `busy` for 5xx, and `unknown` otherwise

#### Scenario: The wire reads the code

- **WHEN** the cloud adapter reads an `error` chunk whose text starts with `Error [<code>]: `
- **THEN** the error part has that code (through `chatErrorCode`), `error` holds the first line, and `detail` holds anything after the first newline; text without the prefix gives a part with no code, as before

#### Scenario: A translated page

- **WHEN** the chat runs with the Arabic or Spanish catalog and the provider rejects the key
- **THEN** the widget shows that catalog's `errors.provider_auth`, not the server's English and not "Something went wrong"

#### Scenario: Detail in development only

- **WHEN** the server runs with `NODE_ENV` not `production`
- **THEN** the stream's error text has a second line with the status, the provider's text and any suggestion, and the widget shows it under the translated message; in production there is no second line and that detail is in the server log only

#### Scenario: Every catalog has the new codes

- **WHEN** `en`, `ar` and `es` are checked against `CHAT_ERROR_CODES`
- **THEN** each has text for `provider_auth`, `model_unavailable`, `provider_limit` and `request_too_large`

### Requirement: R-MODEL-18 Speech models use the same id rule as chat models

A transcription or speech model SHALL be named `<provider>/<model>`, with the model part sent to the provider unchanged, and SHALL resolve through that provider's own key. A provider that offers no model of the asked kind SHALL be refused with a message that says so.

#### Scenario: A transcription model

- **WHEN** the transcription endpoint is configured with `elevenlabs/scribe_v2` and `ELEVENLABS_API_KEY` is set
- **THEN** audio is transcribed by ElevenLabs with model `scribe_v2`

#### Scenario: A speech model

- **WHEN** the speech endpoint is configured with `openai/gpt-4o-mini-tts` and `OPENAI_API_KEY` is set
- **THEN** text is spoken by OpenAI with that model

#### Scenario: A provider without that kind of model

- **WHEN** the transcription endpoint is configured with `anthropic/claude-sonnet-5-5`
- **THEN** creating the handler throws an error saying Anthropic has no transcription model and listing the providers that do

#### Scenario: A mistyped provider

- **WHEN** the id is `elevnlabs/scribe_v2`
- **THEN** the error names the closest provider, as for chat models

### Requirement: R-MODEL-19 A missing speech key or package is named

When a speech or realtime endpoint's provider key or package is missing, the server SHALL name the variable or the package to install in its log, and the browser SHALL receive only a not-configured code.

#### Scenario: A missing key

- **WHEN** the transcription endpoint uses `deepgram/nova-3` and `DEEPGRAM_API_KEY` is not set
- **THEN** the server log names `DEEPGRAM_API_KEY`, and the response carries the not-configured code without the variable's name

#### Scenario: A missing package

- **WHEN** the key is set and the provider's package is not installed
- **THEN** the server log names the package to install

### Requirement: R-MODEL-20 A realtime session never puts a provider key in the browser

The realtime endpoint SHALL give the browser only a short-lived credential, and SHALL refuse a model whose provider cannot mint one. It SHALL report a provider whose credential cannot carry the session's instructions as not enabled, with the reason in the server log.

#### Scenario: Minting

- **WHEN** the realtime endpoint is asked for a session on `openai/gpt-realtime`
- **THEN** the response carries a credential that expires, and no response body or header holds `OPENAI_API_KEY`

#### Scenario: A provider that cannot mint

- **WHEN** the endpoint is configured with a provider that has no realtime session credential
- **THEN** creating the handler throws an error naming the providers that do

#### Scenario: A provider whose credential cannot carry the session

- **WHEN** the endpoint is configured with an `xai/` realtime model, whose client secret takes no session settings
- **THEN** the endpoint reports voice mode as not enabled, a request for a credential answers `voice_not_configured`, and the server log names the reason once

#### Scenario: Keys in error text

- **WHEN** a provider's error message echoes the server's key
- **THEN** the key is masked in the log and the response, as for chat models

### Requirement: R-MODEL-21 Chat model resolution is unchanged

Adding speech and realtime models SHALL NOT change how a chat model id resolves, which options it is sent, or what its failures say.

#### Scenario: Existing ids

- **WHEN** the v0.6.0 model tests run against this release
- **THEN** they pass unchanged
