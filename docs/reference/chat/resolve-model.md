---
description: "Turns one string, \"<provider>/<model>\", into an AI SDK LanguageModel for any frontier model."
---

# `resolveModel`

Turns one string, `"<provider>/<model>"`, into an AI SDK `LanguageModel` for any frontier model. Use it on the server when you build the model yourself; [`createChatHandler`](./create-chat-handler.md) uses it for its `model` option and for each agent's `model`. The provider's own AI SDK package is used when its key is set (the package is an optional peer, loaded only then); otherwise the AI Gateway built into `ai` serves any `a/b` id with `AI_GATEWAY_API_KEY`, except `openrouter/`, `groq/` and `humain/` ids. A bare `claude-…` id still means Anthropic.

## Import

```ts
import {
  checkModel, displayName, listModels, ModelUnavailableError, modelAvailability, parseModelId,
  PROVIDERS, providerOptionsFor, resolveModel,
} from "@webmcp-agents/chat/server";
// voice models: transcription, speech, realtime
import {
  parseVoiceModelId, providersFor, resolveRealtimeModel, resolveSpeechModel,
  resolveTranscriptionModel, voiceModelAvailability,
} from "@webmcp-agents/chat/server";
```

The types:

```ts
import type {
  CheckModelOptions, KnownModelId, ModelAvailability, ModelCatalogEntry, ModelCheck, ModelId,
  ParsedModelId, ProviderOptions, ProviderSpec, ReasoningLevel,
} from "@webmcp-agents/chat/server";
import type { ProviderSpeechModel, ProviderTranscriptionModel, VoiceModelKind } from "@webmcp-agents/chat/server";
import type { RealtimeModelId, SpeechModelId, TranscriptionModelId } from "@webmcp-agents/chat/server";
import type { KnownRealtimeModelId, KnownSpeechModelId, KnownTranscriptionModelId } from "@webmcp-agents/chat/server";
```

`ModelId` and `KnownModelId` are also exported from `@webmcp-agents/chat/agent`.

## Example

Check that a model can run, build it, and spell a reasoning level the provider's way.

<include meta='title="model.ts"'>/_examples/shared/reference/chat/resolve-model.ts</include>

In `.env.local` (server side only), a model and its key:

```bash .env.local
WEB_AGENTS_MODEL=openrouter/anthropic/claude-opus-5.5
OPENROUTER_API_KEY=sk-or-…
```

## Options

`resolveModel(id, env)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `id` | `ModelId` | required | The model, `"<provider>/<model>"` (for example `openai/gpt-5.5`), or a bare `claude-…` id for Anthropic. The prefix ignores case and surrounding whitespace is trimmed; the rest is sent unchanged. |
| `env` | `Record<string, string \| undefined>` | required | Where the keys are read, usually `process.env`. |

### Providers

The prefix picks the provider. The provider's key wins; its package is an optional peer you install on the server.

| Prefix | Package | Env var | Reasoning option |
|---|---|---|---|
| `anthropic/` (and bare `claude-*`) | `@ai-sdk/anthropic` | `ANTHROPIC_API_KEY` | `effort` + `fallbacks: "default"` |
| `openai/` | `@ai-sdk/openai` | `OPENAI_API_KEY` | `reasoningEffort` (`minimal` for `off`), `reasoningSummary: "auto"` |
| `google/` | `@ai-sdk/google` | `GOOGLE_GENERATIVE_AI_API_KEY` | `thinkingConfig.thinkingLevel` (`minimal` for `off`), `includeThoughts` |
| `deepseek/` | `@ai-sdk/deepseek` | `DEEPSEEK_API_KEY` | `reasoningEffort` for `low` and `high` only |
| `xai/` | `@ai-sdk/xai` | `XAI_API_KEY` | `reasoningEffort` (`none` for `off`), `reasoningSummary: "auto"` |
| `mistral/` | `@ai-sdk/mistral` | `MISTRAL_API_KEY` | `reasoningEffort` (`none` for `off`) |
| `openrouter/<vendor>/<model>` | `@openrouter/ai-sdk-provider` | `OPENROUTER_API_KEY` | `reasoning: { effort }` (none for `off`) |
| `groq/<model>` (for example `groq/openai/gpt-oss-120b`) | `@ai-sdk/groq` | `GROQ_API_KEY` | per model: `reasoningEffort` for `openai/gpt-oss-20b` and `openai/gpt-oss-120b` (`low` for `off`); `reasoningEffort` (`none` for `off`) + `reasoningFormat: "parsed"` for `qwen/…`; none for any other model |
| `humain/<model>` (for example `humain/humain-m3`) | `@ai-sdk/openai-compatible`, at `https://api.node.humain.com/v1` | `HUMAIN_NODE_API_KEY` | none (Node documents no reasoning field; a model that streams its reasoning still shows it) |
| any other `a/b` id | none: `createGateway` from `ai` | `AI_GATEWAY_API_KEY` (or `VERCEL_OIDC_TOKEN`) | the upstream provider's object, keyed by the prefix |

Option names were checked against the installed SDKs on 2026-11-08 (`@ai-sdk/openai` 4.0, `google` 4.0, `xai` 5.0, `deepseek` 3.0, `mistral` 4.0, `@openrouter/ai-sdk-provider` 3.1) and on 2026-12-06 (`@ai-sdk/openai-compatible` 3.0.86, `@ai-sdk/groq` 4.0.77). Everything after the prefix goes to the provider unchanged, slashes included: `groq/openai/gpt-oss-120b` sends `openai/gpt-oss-120b` to Groq.

`PROVIDERS` exports this table as `Record<string, ProviderSpec>`; adding a provider means adding a spec to it in this package:

| Field | Description |
|---|---|
| `id`, `pkg`, `envKey`, `label` | The prefix, the optional peer package, the key's env var and a readable name. |
| `load(apiKey)` | Loads the package and returns a `(modelId) => LanguageModel` factory. Absent for a provider with no chat models (`elevenlabs`, `deepgram`): its prefix is then not a chat provider, so a chat id with it still goes to the gateway. |
| `transcription(apiKey)`, `speech(apiKey)`, `realtime(apiKey)` | Optional. Load the package and return the transcription factory, the speech factory, or the realtime factory (`getToken`), for the voice resolvers below. A provider without one has no model of that kind. |
| `gateway` | Whether a slash id with this prefix may fall back to the AI Gateway when the provider's key is missing. Default `true`; `openrouter`, `groq` and `humain` set `false`, because their ids name models in their own catalogs. |
| `models(apiKey, signal)` | Optional. The provider's model list for this key, as `ModelCatalogEntry[]` (`{ id, tools?, streaming?, chat?, maxOutputTokens? }`, the provider's own ids), for `listModels` and `checkModel`. Set for `groq` and `humain`; without it a provider's ids are `unverified`. |
| `reasoning(level, model?)` | The `providerOptions` entry for a `ReasoningLevel`, or `undefined` to send nothing. `model` is the provider-side id (`openai/gpt-oss-120b` for `groq/openai/gpt-oss-120b`), `undefined` when the caller passed no id: a host that serves many model families can answer per model, and one that can't tell sends nothing, so the provider's default applies. A spec that ignores `model` is still valid. |

#### Limits

- **HUMAIN Node** is reached over Chat Completions only. A model that requires the Responses or Messages API (Node answers 400 `…_api_required`) is not supported yet, and the model must support tool calling. A model that does not stream works: `resolveModel` wraps it with the AI SDK's `simulateStreamingMiddleware()`, so its text arrives in one piece while tool calls and reasoning are still their own parts. It knows from the cached model list (`supports_streaming: false`; it never fetches the list itself), or, before the list is known, from Node's 400 `non_stream_required` to a streamed request: that step is then served once more without streaming, and the model is simulated from the start for the rest of the process. Any other error is returned as is. Groq models get the same fallback; other providers' models are returned unwrapped.
- **Groq**'s lower tiers cap tokens per minute. A page with many tools (or a long conversation) can exceed it on one request: Groq answers 413 and the chat says the request is too large. Fewer tools per agent ([`defineWebAgent`](./define-web-agent.md)'s `tools`, or the handler's `tools` allowlist) or a higher tier fixes it.

### Voice models

Speech to text, text to speech and realtime credentials resolve the same `"<provider>/<model>"` way, through the
provider's own package and key only: there is no gateway fallback for them.

| Prefix | Package | Env var | Transcription | Speech | Realtime |
|---|---|---|---|---|---|
| `openai/` | `@ai-sdk/openai` | `OPENAI_API_KEY` | yes (`openai/gpt-4o-transcribe`) | yes (`openai/gpt-4o-mini-tts`) | yes (`openai/gpt-realtime`) |
| `google/` | `@ai-sdk/google` | `GOOGLE_GENERATIVE_AI_API_KEY` | yes | yes | yes |
| `xai/` | `@ai-sdk/xai` | `XAI_API_KEY` | yes | no | yes |
| `mistral/` | `@ai-sdk/mistral` | `MISTRAL_API_KEY` | yes (`mistral/voxtral-mini-transcribe-latest`) | yes | no |
| `groq/` | `@ai-sdk/groq` | `GROQ_API_KEY` | yes (`groq/whisper-large-v3-turbo`) | no | no |
| `elevenlabs/` | `@ai-sdk/elevenlabs` | `ELEVENLABS_API_KEY` | yes (`elevenlabs/scribe_v2`) | yes (`elevenlabs/eleven_flash_v2_5`) | no |
| `deepgram/` | `@ai-sdk/deepgram` | `DEEPGRAM_API_KEY` | yes (`deepgram/nova-3`) | yes (`deepgram/aura-2`) | no |

xAI's speech factory takes no model id, and Mistral's realtime sessions are created and closed by the server itself,
so neither has a loader. `elevenlabs/` and `deepgram/` are voice-only: they are not chat prefixes.

| Function | Description |
|---|---|
| `resolveTranscriptionModel(id, env)` | `{ model, provider }`: a transcription model for `transcribe({ model, audio })` from `ai`. |
| `resolveSpeechModel(id, env)` | `{ model, provider }`: a speech model for `generateSpeech({ model, text, voice })`. |
| `resolveRealtimeModel(id, env)` | `{ realtime, model, provider }`: the realtime factory with the server's key and the provider-side id. `realtime.getToken({ model, sessionConfig, expiresAfterSeconds })` mints the short-lived credential the browser connects with; the key never leaves the server. |
| `voiceModelAvailability(id, kind, env)` | `ModelAvailability`, offline, like `modelAvailability`: `message` is `Set ELEVENLABS_API_KEY on the server to use elevenlabs/scribe_v2 as a transcription model.` |
| `parseVoiceModelId(id, kind)` | `ParsedModelId`, or a `ModelUnavailableError` that says what to write instead: `unknown_provider` for a bare id or an unknown prefix (`Did you mean "elevenlabs"?`), `unsupported_kind` for a provider without that kind (`Claude (anthropic) has no transcription model. Providers with a transcription model: openai, google, xai, mistral, groq, elevenlabs, deepgram.`). |
| `providersFor(kind)` | The prefixes that offer `"transcription"`, `"speech"` or `"realtime"`, in `PROVIDERS` order. |

The three resolvers reject with `missing_env` or `missing_package` like `resolveModel`, load a package once per key,
and type their ids as `TranscriptionModelId`, `SpeechModelId` and `RealtimeModelId` (known ids offered, any string
accepted). The known ids are `KnownTranscriptionModelId`, `KnownSpeechModelId` and `KnownRealtimeModelId`, hand-kept
from each provider package's own list like `KnownModelId`; the realtime ones are OpenAI's (`openai/gpt-realtime`,
`openai/gpt-realtime-mini`).

### The other functions

| Function | Description |
|---|---|
| `modelAvailability(id, env)` | `ModelAvailability`, synchronously, without loading an SDK or calling the network: `{ enabled, provider, missingEnv, message, viaGateway, hint }`. `message` names the env var(s) that would enable the id (`"Set OPENAI_API_KEY or AI_GATEWAY_API_KEY on the server to use openai/gpt-5.5."`). With only `OPENROUTER_API_KEY` set and a bare vendor id, it suggests the `openrouter/` form. A bare id that is not Claude's adds that a bare id is read as an Anthropic model. A `groq/` or `humain/` id names only its own key (`"Set GROQ_API_KEY on the server to use groq/openai/gpt-oss-120b."`). `hint` says what the id probably meant, or is empty: a prefix within two typos of a provider (`humian/…`: `Unknown provider "humian". Did you mean "humain"? (humain/humain-m3)`), `grok/…` (both `groq` and `xai`), a model family as the prefix (`claude/`, `gpt/`, `gemini/`, `llama/`), or a bare id that isn't Claude's. When disabled, `message` ends with it; when a gateway key enables the id anyway, `createChatHandler` logs it once. |
| `listModels(provider, env)` | The ids `env`'s key can use with `provider` (`"groq"` or `"humain"`), each in `<provider>/<id>` form, read from the provider's own list (cached for 10 minutes per key; the key goes only to that provider). Rejects with a readable error for an unknown provider, a provider without a list, a missing key, or a list that can't be read. |
| `checkModel(id, env, options?)` | `ModelCheck`: `{ status, suggestions, problems, models }`. `status` is `"ok"` (in the list), `"unknown"` (not in it: `suggestions` holds up to three listed ids, closest first) or `"unverified"` (no list to check against: another provider, no key, a failed or slow fetch). `problems` holds one sentence per capability the list says is missing (HUMAIN Node: tool calling, Chat Completions, an output cap below `options.maxOutputTokens`, each naming the fix; and streaming, which is a note, not a failure: "`<id>` does not stream; the chat simulates streaming, so its text arrives in one piece.", with `status` still `"ok"`). `options.timeoutMs` caps the fetch (default 5000). Never throws, never refuses anything. |
| `parseModelId(id)` | `ParsedModelId`: `{ provider, model, id }`, `id` trimmed with the prefix lower-cased. Splits at the **first** slash, so `openrouter/anthropic/claude-opus-5.5` is provider `openrouter`, model `anthropic/claude-opus-5.5`. A bare id is Anthropic's; an unknown prefix is provider `"gateway"`. Throws a `TypeError` when nothing follows the slash. |
| `providerOptionsFor(provider, level, id?)` | The `providerOptions` for a `ReasoningLevel` (`"off"`, `"low"`, `"medium"` or `"high"`), spelled the provider's way and keyed by its id; `undefined` when the provider has no such knob. Pass the full `id` (`"groq/openai/gpt-oss-120b"`): a host that serves many model families answers per model, so `groq` without an `id` gives `undefined` (its default applies). Through the gateway (`provider` is `"gateway"`), the upstream provider's object is keyed by the id's prefix. Throws a `TypeError` for an `id` with nothing after the slash, like `parseModelId`. |
| `displayName(id)` | A readable name: `anthropic/claude-opus-5-5` is "Claude Opus 5.5", `openai/gpt-5.5` is "GPT-5.5", `openrouter/deepseek/deepseek-v4` is "DeepSeek V4 via OpenRouter", `groq/llama-3.3-70b-versatile` is "Llama 3.3 70B Versatile via Groq", `groq/openai/gpt-oss-120b` is "GPT-OSS 120B via Groq", `humain/humain-m3` is "HUMAIN M3" (no suffix when the name already starts with the host's). Also exported from `@webmcp-agents/chat`; the cloud adapter labels itself with it. |

### Finding a model id

Ask the provider's own list for the ids your key can use, and check an id against it:

<include meta='title="list-models.ts"'>/_examples/shared/reference/chat/list-models.ts</include>

`ModelId` is `KnownModelId | (string & {})`: an editor offers the known ids (the default model, the ids these docs use,
Groq's production chat models) and any other string still type-checks. HUMAIN Node ids are per key, so none is known;
`listModels("humain", env)` lists yours.

The check explains, it never refuses: `createChatHandler` runs it the first time it uses an id with a key (waiting up to
2 s in development, in the background in production) and logs a miss or a problem once; the request goes to the
provider either way. In development, the chat's error for a model the provider doesn't offer (a 404, or HUMAIN's 400
"Unsupported model") ends its detail line with `Did you mean <first suggestion>?`.
`webAgentsChatDev` checks the default model and every agent's when `vite dev` starts.

## Returns

`resolveModel` resolves to `{ model: LanguageModel; provider: string }`. It rejects with a `ModelUnavailableError` (`code`: `"missing_env"`, `"missing_package"` or `"unknown_provider"`; the voice resolvers add `"unsupported_kind"`) when the key is missing, the package is not installed (`"Install @ai-sdk/openai on the server to use openai/gpt-5.5 …"`) or the prefix is unknown and no gateway key is set.

## Notes

- The provider's key wins. Without it, a gateway key serves any slash id, except `openrouter/`, `groq/` and `humain/` ids (each host's own catalog, `gateway: false`) and bare ids: gateway ids use dots (`anthropic/claude-opus-5.5`) and SDK ids use dashes (`claude-opus-5-5`), so an id is never rerouted between the two catalogs.
- `resolveModel` loads a provider's package with a literal `import()` once per key and caches the factory, so a bundler and Vercel's tracer follow it.
- `createChatHandler` reports the resolved `provider` in its `GET` answer, and the id as normalized (`Groq/…` → `groq/…`).

## See also

- [Add the chat](../../build/add-the-chat.mdx), where the model is chosen
- [`createChatHandler`](./create-chat-handler.md), the `model` and `reasoning` options
- [`createCloudAdapter`](./create-cloud-adapter.md), which labels itself with `displayName`
- [Deploy](../../more/deploy.md), the env vars
