---
description: "Dictation with a hosted model: one phrase per request to your app's transcription endpoint, so the first sentence is in the box before the person finishes the second, and the key stays on the server."
---

# `createServerTranscriber`

A `Transcriber` that sends each phrase the person speaks to your app's own transcription endpoint,
served by [`createWebMCPAgentServer`](../../server/create-web-mcp-agent-server.md), which calls the provider (ElevenLabs Scribe,
Deepgram Nova, OpenAI, Groq Whisper, Mistral Voxtral, Gemini). Phrases are cut in the page and sent as they end, so
the first sentence's text arrives while the person is still speaking the second. The provider's key never reaches the
browser, and the audio goes only to your endpoint. Under a [`<WebAgentsProvider>`](../react/web-agents-provider.md)
whose agent server enables transcription (`voice: { transcription: true }`), the chat creates one itself and posts to
`{endpoint}/transcribe`; create it yourself to set its options, and pass it to
[`<AgentChat transcriber>`](../chat/agent-chat.md).

## Import

```ts
import { createServerTranscriber } from "@webmcp-agents/client/voice";
import type { ServerTranscriberOptions } from "@webmcp-agents/client/voice";
```

## Example

```tsx
// POSTs to the provider's {endpoint}/transcribe (/api/agents/transcribe)
<AgentChat agent={shopper} transcriber={createServerTranscriber()} />
```

For an endpoint that recognises only English and Spanish, behind a session header:

```ts
const transcriber = createServerTranscriber({
  languages: ["en", "es"],
  headers: () => ({ "x-session": getSessionToken() }),
});
```

## Options

`createServerTranscriber(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `fetch` | `typeof fetch` | the global `fetch` | The fetch to use (the testing kit's `mockSpeechServer().fetch` in tests). |
| `headers` | `Record<string, string> \| () => Record<string, string>` | none | Headers for every request; a function is called per request. |
| `vad` | `Model \| () => Model \| Promise<Model>`, `Model` being `VoiceDetectorOptions["model"]` | a loudness detector | What cuts phrases: `{ frameSize, score(frame), reset(), dispose?() }`, as the [voice detector's](./voice-detector.md) `model`. The loudness detector needs no download; a model of your own (Silero, say) is better in noise. |
| `maxPhraseMs` | `number` | `55000` | A phrase is cut at this length, under the endpoint's 60-second limit. |
| `languages` | `VoiceLanguages` | `"any"` | The languages the endpoint's model recognises. |
| `label` | `string` | `"Cloud transcription"` | Shown when the chat names it. |
| `timeoutMs` | `number` | `20000` | The longest one phrase's request may take. A stalled request is tried once more, then fails as `network`, so dictation never hangs on "finishing the last words". |

## Returns

A [`Transcriber`](../voice-types.md):

| Member | Behaviour |
|---|---|
| `status()` | `ready`; `unavailable` with `code: "voice_not_configured"` once the endpoint's GET answers `enabled: false` (no provider key on the server). |
| `openMicrophone()` | [`openMicrophone`](./open-microphone.md), called by the chat inside the person's press. |
| `listen({ audio, language, signal })` | One `POST` per phrase: 16 kHz 16-bit mono WAV, the dictation's language in the `x-web-agents-language` header. Text lands in order even when requests overlap. Aborting the signal sends the phrase in progress, then ends. |

The WAV is mono samples in -1…1 as a 16-bit PCM file behind a 44-byte header, 32 KB per second at 16 kHz. Send a
phrase of your own to the same endpoint in that shape.

### Errors

A network failure, a timeout or a 5xx is tried once more. A phrase that still fails ends the dictation at once
(no later phrase is posted); the phrases already sent still land, in order, before the error. The error is coded, and
the chat words it in the page's language:

| Endpoint answer | Code |
|---|---|
| 503 `voice_not_configured`, 403 | `voice_not_configured` |
| 413 `voice_too_long` / `voice_too_large` | `voice_limit` |
| 429 | `rate_limited` |
| 503 `unavailable` (a daily budget) | `daily_limit` |
| anything else | `voice_failed` |
| no answer, or none within `timeoutMs` | `network` |

## See also

- [`createWebMCPAgentServer`](../../server/create-web-mcp-agent-server.md) (`voice.transcription`): the agent server that serves the endpoint
- [`createLocalTranscriber`](./create-local-transcriber.md): on the device instead
- [Voice input](../../../more/voice-input.mdx)
