---
description: "Read-aloud with a hosted voice: one sentence per request to your app's speech endpoint, so the provider's key stays on the server."
---

# `createCloudSpeaker`

A `Speaker` that reads the agent's replies aloud with a hosted voice (OpenAI, ElevenLabs, Deepgram, Mistral, Google),
through your app's own speech endpoint, [`createSpeechHandler`](../chat/create-speech-handler.md). It posts one
sentence at a time and requests the next while the first plays, so audio starts after the first sentence. The
provider's key never reaches the browser. Under a [`<WebAgentsProvider>`](../react/web-agents-provider.md) whose
agent server enables speech (`voice: { speech: true }`), the chat creates one itself and posts to `{endpoint}/speech`;
create it yourself to set its options, and pass it to [`<AgentChat speaker>`](../chat/agent-chat.md).

## Import

```ts
import { createCloudSpeaker, decodeWav } from "@webmcp-agents/voice";
import type { AudioDecoder, CloudSpeakerOptions } from "@webmcp-agents/voice";
```

## Example

```tsx
// POSTs to the provider's {endpoint}/speech (/api/agents/speech)
const speaker = createCloudSpeaker();
<AgentChat agent={shopper} speaker={speaker} />;
```

A voice that speaks only English and Spanish, behind a session header:

```ts
const speaker = createCloudSpeaker({
  languages: ["en", "es"],
  headers: () => ({ "x-session": getSessionToken() }),
});
```

## Options

`createCloudSpeaker(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `endpoint` | `string` | the provider's `{endpoint}/speech`, else `"/api/speech"` | Deprecated: set the provider's `endpoint` once, and every engine derives its URL from it ([Migration](../../more/migration.mdx#engine-endpoint)). The URL of an older speech handler of your own; still works and warns once in development. |
| `languages` | `VoiceLanguages` | `"any"` | The languages the endpoint's voice speaks (primary subtags). Outside the list the speaker is `unavailable` (`speech_language`) rather than read with the wrong voice. |
| `headers` | `HeadersInit \| () => HeadersInit \| Promise<HeadersInit>` | none | Headers for every request; a function is called per request. |
| `fetch` | `typeof fetch` | the global `fetch` | The fetch to use. |
| `decode` | `AudioDecoder` | WAV read directly, other formats by the browser | Turns the endpoint's audio into samples: `(bytes, mediaType) => Promise<{ samples, sampleRate }>`. |
| `lookahead` | `number` | `1` | Sentences requested ahead of the one playing. The next request goes out when a sentence has nearly played, never all at once: a 20-sentence reply the person stops after the first costs two requests. |
| `maxChars` | `number` | `300` | The longest text in one request; a longer sentence is cut at a clause break. The endpoint's own limit is 1,000. |
| `id` | `string` | `"cloud-speaker"` | The id the chat knows it by. |
| `label` | `string` | the chat's words for a hosted voice | Shown when the chat names it. |

## Returns

A [`Speaker`](../chat/voice-types.md):

| Member | Behaviour |
|---|---|
| `status()` | `ready`; `unavailable` with `code: "voice_not_configured"` once the endpoint's GET answers `enabled: false` or a request is refused for it; `unavailable` with `code: "speech_language"` for a language outside `languages`. |
| `speak({ text, language, signal })` | `POST { text, language }` per sentence; the audio decoded and yielded in order. Aborting the signal aborts the request in flight and sends no more. |
| `createPlayback()` | The gapless playback queue ([`createPlayback`](./create-playback.md)). |

Errors thrown by `speak` carry a catalog `code`: `speech_too_long` (the endpoint's 413), `voice_not_configured`,
`network`, `speech_failed` (no audio, or audio that would not decode), or the endpoint's own code (`rate_limited`
from a guard, `provider_auth`…).

## Notes

- Only the reply's words are sent: the chat never passes tool cards, reasoning, quotes or error details, and
  Markdown markers are dropped before a sentence leaves the page.
- `decodeWav(bytes)` reads a PCM or float WAV body without an audio context; anything else (MP3, Opus) is decoded by
  an `OfflineAudioContext`, which needs no gesture.

## See also

- [`createSpeechHandler`](../chat/create-speech-handler.md): the endpoint
- [`createWebMCPAgentServer`](../chat/create-web-mcp-agent-server.md) (`voice.speech`): the agent server that serves it
- [`createLocalSpeaker`](./create-local-speaker.md): an on-device voice
- [Read aloud](../../more/read-aloud.mdx)
