---
description: "The transcription endpoint for dictation's hosted models: one phrase of WAV in, its text out, the provider's key on the server and a length limit before any provider is called."
---

# `createTranscriptionHandler`

Creates the endpoint [`createCloudTranscriber`](../voice/create-cloud-transcriber.md) posts to: one phrase the person
spoke, as WAV, in; its text out. It runs on any server that takes a Fetch `Request` (Next.js route handlers, Vite's dev
server through `webAgentsChatDev`, Vercel, Hono, Bun). The provider's key stays in the server's environment; when it is
missing, the endpoint says transcription is not set up and only the server log names the key. Behind
[`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) (`voice: { transcription: true }`) the chat's microphone
posts to it with no engine in the page: the provider's manifest turns dictation on.

## Import

```ts
import { createTranscriptionHandler, DEFAULT_TRANSCRIPTION_MODEL, readWavHeader, TRANSCRIPTION_LANGUAGE_HEADER, TRANSCRIPTION_LIMITS } from "@webmcp-agents/chat/server";
import { maskedProviderError, VOICE_CALL_TELEMETRY } from "@webmcp-agents/chat/server";
import type { TranscriptionHandlerOptions, VoiceObservability, VoicePhraseInfo, VoiceSpanInfo } from "@webmcp-agents/chat/server";
```

## Example

<include meta='title="api/transcribe.ts"'>/_examples/shared/reference/chat/create-transcription-handler.ts</include>

## Options

`createTranscriptionHandler(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `TranscriptionModelId \| TranscriptionModelInstance` | env `WEB_AGENTS_TRANSCRIPTION_MODEL` ?? `"openai/gpt-4o-mini-transcribe"` | A `"<provider>/<model>"` id, resolved with that provider's key from `env`, or a model instance from a provider package. A malformed id throws when the handler is created. |
| `maxDurationMs` | `number` | `60000` | The longest phrase. A longer one gets 413 `voice_too_long` before the provider is called. |
| `maxBytes` | `number` | `2000000` | The largest body. A larger one gets 413 `voice_too_large`, read no further. |
| `guard` | `(req) => Response \| undefined` (or a promise) | none | Runs first; return a Response to refuse (a rate limit, a session check). Cross-site browser requests are already refused. A public site needs one: every phrase is a paid call. |
| `beforeProvider` | `(req, phrase) => Response \| undefined` (or a promise) | none | Runs after every check passed, right before the provider is called; `phrase` is a `VoicePhraseInfo`, `{ model, bytes, durationMs, language }`, never the audio. Return a Response to refuse. Put a budget of paid calls here, not in `guard`: a request the handler refuses anyway never reaches it. |
| `providerOptions` | `Record<string, Record<string, unknown>>` | none | Passed to the provider, over the language hint the handler sets. |
| `env` | `Record<string, string \| undefined>` | `process.env` | Where the provider keys and `WEB_AGENTS_TRANSCRIPTION_MODEL` come from. |
| `observability` | `VoiceObservability` | none | A layer from `defineObservability()`: one span per phrase with the model, provider, audio size and duration, never the audio or its text. |
| `waitUntil` | `(promise) => void` | the host's, when it passes one | Keeps the span export alive after the response (Vercel's `waitUntil`). |
| `redact` | `RedactOptions \| Redactor` | the process's redactor (`getRedactor()`) | This handler's redaction rules for what it logs, since a provider's error can echo a key: options or a ready `Redactor` ([`createRedactor`](../core/create-redactor.md)). The audio and its text are never logged either way. |

Transcription models by provider, each with its own key: `openai/gpt-4o-mini-transcribe` (`OPENAI_API_KEY`),
`elevenlabs/scribe_v2` (`ELEVENLABS_API_KEY`), `deepgram/nova-3` (`DEEPGRAM_API_KEY`),
`groq/whisper-large-v3-turbo` (`GROQ_API_KEY`), `mistral/voxtral-mini-transcribe-latest` (`MISTRAL_API_KEY`),
`google/<model>` (`GOOGLE_GENERATIVE_AI_API_KEY`). Install the provider's `@ai-sdk/*` package beside
`@webmcp-agents/chat`; it is loaded only when its key is set.

## Returns

`(req: Request) => Promise<Response>`. Export it as the route's `GET` and `POST`.

| Request | Response |
|---|---|
| `GET` | `200 { enabled, model, provider, maxDurationMs, maxBytes }`. `enabled: false` when the key is missing; never which key (the server log names it, once). |
| `POST` an `audio/wav` phrase, language in `x-web-agents-language` | `200 { text, durationMs }`, `cache-control: no-store` |
| `OPTIONS` | `204` |
| Another method | `405 { error: "method_not_allowed" }` |
| A cross-site browser request | `403 { error: "forbidden" }` |
| The key is missing | `503 { error: "voice_not_configured" }`; the server log names the variable, once |
| Not `audio/wav` | `415 { error: "bad_request" }` |
| Over `maxBytes` / over `maxDurationMs` | `413 { error: "voice_too_large" }` / `413 { error: "voice_too_long" }`, before any provider is called |
| Not a PCM WAV | `400 { error: "bad_request" }` |
| The provider failed | `502 { error: "voice_failed" }`; the server log has the provider's message and request id |

## Notes

- One request is one phrase (the page cuts them), so text arrives while the person is still speaking.
- The language header is passed to the provider as its language hint (`language`, or ElevenLabs' `languageCode`).
- Neither the audio nor its text is ever logged or put on a span. The `transcribe` call tells the AI SDK integrations the
  app registered (`registerTelemetry`) to record no inputs or outputs (`VOICE_CALL_TELEMETRY`), and a provider error is
  masked of every provider key (`maskedProviderError(err, env)`, which keeps the error's name and response headers)
  before a span or the log sees it. A voice route of your own can pass both to its AI SDK call the same way.
- [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) serves it at `POST <base>/transcribe`, behind its session and `limits`.

## See also

- [`createCloudTranscriber`](../voice/create-cloud-transcriber.md): the page's side
- [Voice input](../../more/voice-input.mdx)
- [`createSpeechHandler`](./create-speech-handler.md): the read-aloud endpoint, same shape
