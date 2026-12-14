---
description: "The speech endpoint for read-aloud's hosted voice: one sentence in, audio out, the provider's key on the server and a length limit before any provider is called."
---

# `createSpeechHandler`

Creates the endpoint [`createCloudSpeaker`](../voice/create-cloud-speaker.md) posts to: a sentence of the agent's
reply in, the provider's audio out. It runs on any server that takes a Fetch `Request` (Next.js route handlers, Vite's
dev server through `webAgentsChatDev`, Vercel, Hono, Bun). The provider's key stays in the server's environment; when
it is missing, the endpoint says read-aloud is not set up and only the server log names the key. Behind
[`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) (`voice: { speech: true }`) the chat's speaker buttons
post to it with no engine in the page: the provider's manifest turns read-aloud on.

## Import

```ts
import { createSpeechHandler, DEFAULT_SPEECH_MODEL, SPEECH_MAX_CHARS } from "@webmcp-agents/chat/server";
import type { SpeechHandlerOptions, SpeechRequestContext } from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="api/speech.ts"'>/_examples/shared/reference/chat/create-speech-handler.ts</include>

## Options

`createSpeechHandler(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `SpeechModelId \| SpeechModelInstance` | env `WEB_AGENTS_SPEECH_MODEL` ?? `"openai/gpt-4o-mini-tts"` | A `"<provider>/<model>"` id, resolved with that provider's key from `env`, or a model instance from a provider package. An id with an unknown provider, or one without speech models, throws when the handler is created. |
| `voice` | `string` | the provider's | The provider's voice: `"alloy"`, an ElevenLabs voice id… |
| `instructions` | `string` | none | How to speak, where the model takes it (OpenAI's `gpt-4o-mini-tts`). |
| `speed` | `number` | the provider's | Speaking rate, where the provider has one. |
| `outputFormat` | `string` | the provider's, usually MP3 | The audio format to ask for (`"wav"`, `"mp3"`…; names vary by provider). WAV needs no decoding in the page. |
| `maxChars` | `number` | `1000` (`SPEECH_MAX_CHARS`) | The most characters (code points) one request may carry. A longer text gets 413 before the provider is called. |
| `guard` | `(req) => Response \| undefined` (or a promise) | none | Runs first; return a Response to refuse (a rate limit, a bot check). Cross-site browser requests are already refused. |
| `beforeProvider` | `(req, context: SpeechRequestContext) => Response \| undefined` (or a promise) | none | Runs after every check, right before the provider: count a budget here, so a request refused anyway (not set up, malformed, too long) never spends it. `context` is `{ characters, language?, model }`, never the text. |
| `observability` | `VoiceObservability` | none | An observability layer (`defineObservability()` from `@webmcp-agents/telemetry/server`): one `speech <model>` span per sentence with the model, provider and character count, never the text or the audio. |
| `waitUntil` | `(promise) => void` | the host's, if it passes one | Keeps the span's flush alive after the response (Vercel's `waitUntil`). |
| `env` | `Record<string, string \| undefined>` | `process.env` | Where the provider keys and `WEB_AGENTS_SPEECH_MODEL` come from. |
| `redact` | `RedactOptions \| Redactor` | the process's redactor | Rules for what the handler logs (a provider's error can echo a key). The text and the audio are never logged. |

Speech models by provider, each with its own key: `openai/gpt-4o-mini-tts` (`OPENAI_API_KEY`),
`elevenlabs/eleven_flash_v2_5` (`ELEVENLABS_API_KEY`), `deepgram/aura-2` (`DEEPGRAM_API_KEY`),
`mistral/voxtral-mini-tts-latest` (`MISTRAL_API_KEY`), `google/<model>` (`GOOGLE_GENERATIVE_AI_API_KEY`). Install the
provider's `@ai-sdk/*` package beside `@webmcp-agents/chat`; it is loaded only when its key is set.

## Returns

`(req: Request) => Promise<Response>`. Export it as the route's `GET` and `POST`.

| Request | Response |
|---|---|
| `GET` | `200 { enabled, model, provider, maxChars }`. `enabled: false` when the key is missing; never which key (the server log names it, once). |
| `POST { text, language? }` | `200` with the audio: `content-type` the provider's (`audio/mpeg`, `audio/wav`), `cache-control: no-store`, `x-speech-model`. |
| `OPTIONS` | `204` |
| Another method | `405 { error: "method_not_allowed" }` |
| A cross-site browser request | `403 { error: "forbidden" }` |
| The key is missing | `503 { error: "voice_not_configured" }`; the server log names the variable, once |
| Not JSON | `415 { error: "bad_request" }` |
| A body over 16 KB, or `text` longer than `maxChars` | `413 { error: "speech_too_long", message }`, before any provider is called |
| Bad JSON, empty `text`, `language` not a BCP 47 tag | `400 { error: "bad_request", message }` |
| The provider failed | `{ error, message }` with the catalog code: `rate_limited` / `provider_limit` (429), `request_too_large` (413), `busy` (503), `provider_auth`, `model_unavailable`, `unknown` (502) |

## Notes

- One request is one sentence (the speaker splits the reply), so audio starts after the first sentence.
- A provider failure is logged with its status, the provider's message and its request id; never the text or audio.
  Provider keys in the message are masked before the log and the span see it.
- The call to the provider records no content on any AI SDK telemetry integration the app registered
  (`VOICE_CALL_TELEMETRY`), so the spoken text never lands on the app's own spans either.
- `language` is passed to the provider as its primary subtag (`"es-MX"` → `"es"`) where the provider takes one.

## See also

- [`createCloudSpeaker`](../voice/create-cloud-speaker.md): the page's side
- [Read aloud](../../more/read-aloud.mdx)
- [`createChatHandler`](./create-chat-handler.md): the chat endpoint, same guards
