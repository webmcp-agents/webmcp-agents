---
description: "Dictation with a hosted model: one phrase per request to your app's transcription endpoint, so the first sentence is in the box before the person finishes the second, and the key stays on the server."
---

# `createCloudTranscriber`

A `Transcriber` that sends each phrase the person speaks to your app's own transcription endpoint,
[`createTranscriptionHandler`](../chat/create-transcription-handler.md), which calls the provider (ElevenLabs Scribe,
Deepgram Nova, OpenAI, Groq Whisper, Mistral Voxtral, Gemini). Phrases are cut in the page and sent as they end, so
the first sentence's text arrives while the person is still speaking the second. The provider's key never reaches the
browser, and the audio goes only to your endpoint. Under a [`<WebAgentsProvider>`](../react/web-agents-provider.md)
whose agent server enables transcription (`voice: { transcription: true }`), the chat creates one itself and posts to
`{endpoint}/transcribe`; create it yourself to set its options, and pass it to
[`<AgentChat transcriber>`](../chat/agent-chat.md).

## Import

```ts
import { createCloudTranscriber, TRANSCRIPTION_LANGUAGE_HEADER } from "@webmcp-agents/voice";
import { encodeWav, WAV_HEADER_BYTES } from "@webmcp-agents/voice";
import type { CloudTranscriberOptions } from "@webmcp-agents/voice";
```

## Example

```tsx
// POSTs to the provider's {endpoint}/transcribe (/api/agents/transcribe)
<AgentChat agent={shopper} transcriber={createCloudTranscriber()} />
```

With the Silero detector instead of the loudness one, behind a session header:

```ts
import { loadSileroVad } from "@webmcp-agents/voice";

const transcriber = createCloudTranscriber({
  vad: () => loadSileroVad(),
  headers: () => ({ "x-session": getSessionToken() }),
});
```

## Options

`createCloudTranscriber(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `endpoint` | `string` | the provider's `{endpoint}/transcribe`, else `"/api/transcribe"` | Deprecated: set the provider's `endpoint` once, and every engine derives its URL from it ([Migration](../../more/migration.mdx#engine-endpoint)). The URL of an older transcription handler of your own; still works and warns once in development. |
| `fetch` | `typeof fetch` | the global `fetch` | The fetch to use (the testing kit's `mockSpeechServer().fetch` in tests). |
| `headers` | `Record<string, string> \| () => Record<string, string>` | none | Headers for every request; a function is called per request. |
| `vad` | `VadModel \| () => VadModel \| Promise<VadModel>` | `createEnergyVad()` | What cuts phrases. The loudness detector needs no download; Silero ([`loadSileroVad`](./voice-detector.md)) is better in noise. |
| `maxPhraseMs` | `number` | `55000` | A phrase is cut at this length, under the endpoint's 60-second limit. |
| `languages` | `VoiceLanguages` | `"any"` | The languages the endpoint's model recognises. |
| `label` | `string` | `"Cloud transcription"` | Shown when the chat names it. |

## Returns

A [`Transcriber`](../chat/voice-types.md):

| Member | Behaviour |
|---|---|
| `status()` | `ready`; `unavailable` with `code: "voice_not_configured"` once the endpoint's GET answers `enabled: false` (no provider key on the server). |
| `openMicrophone()` | [`openMicrophone`](./open-microphone.md), called by the chat inside the person's press. |
| `listen({ audio, language, signal })` | One `POST` per phrase: 16 kHz 16-bit mono WAV, the dictation's language in the `x-web-agents-language` header. Text lands in order even when requests overlap. Aborting the signal sends the phrase in progress, then ends. |

The WAV is `encodeWav(samples, sampleRate)`: mono samples in -1…1 as a 16-bit PCM file behind a `WAV_HEADER_BYTES`
(44-byte) header, 32 KB per second at 16 kHz. Use it to send a phrase of your own to the same endpoint.

### Errors

A failed phrase ends the dictation with a coded error the chat words in the page's language:

| Endpoint answer | Code |
|---|---|
| 503 `voice_not_configured`, 403 | `voice_not_configured` |
| 413 `voice_too_long` / `voice_too_large` | `voice_limit` |
| 429 | `rate_limited` |
| 503 `unavailable` (a daily budget) | `daily_limit` |
| anything else | `voice_failed` |
| no answer | `network` |

## See also

- [`createTranscriptionHandler`](../chat/create-transcription-handler.md): the endpoint
- [`createWebMCPAgentServer`](../chat/create-web-mcp-agent-server.md) (`voice.transcription`): the agent server that serves it
- [`createLocalTranscriber`](./create-local-transcriber.md): on the device instead
- [Voice input](../../more/voice-input.mdx)
