---
description: "Scripted voice for tests: a transcriber, a speaker and a voice engine with no microphone, model or network, and an in-memory transcription endpoint."
---

# Voice mocks

Four stand-ins for the chat's voice contracts ([Voice types](../chat/voice-types.md)). None opens a microphone, loads a
model or makes a request, so a test drives dictation, read-aloud and a spoken conversation deterministically.

## Import

```ts
import { mockSpeaker, mockSpeechServer, mockTranscriber, mockVoice } from "@webmcp-agents/testing/chat";
import { mockSpeechModel, mockTranscriptionModel, speechRequest, transcriptionRequest, wavPhrase } from "@webmcp-agents/testing/chat";
import type { MockListen, MockPhrase, MockTranscriber, MockTranscriberOptions } from "@webmcp-agents/testing/chat";
import type { MockPlayback, MockSpeaker, MockSpeakerOptions, MockSpeech } from "@webmcp-agents/testing/chat";
import type { MockVoice, MockVoiceOptions, MockVoiceSession, VoiceScriptStep } from "@webmcp-agents/testing/chat";
import type { MockVoiceResourceControls, MockVoiceResourceOptions } from "@webmcp-agents/testing/chat";
import type { MockSpeechAnswer, MockSpeechModel, MockSpeechServer, MockSpeechServerOptions } from "@webmcp-agents/testing/chat";
import type { MockSpeechServerRequest, MockTranscript, MockTranscriptionModel } from "@webmcp-agents/testing/chat";
import type { SpeechRequestOptions, TranscriptionRequestOptions } from "@webmcp-agents/testing/chat";
```

## Example

Dictation into the chat:

```tsx
const transcriber = mockTranscriber(["add two mugs"]);
const chat = await renderChat({ props: { transcriber } });
await userEvent.click(chat.part("micButton")!);
await until(() => chat.panel.querySelector("textarea")!.value === "add two mugs");
expect(transcriber.microphoneOpens).toBe(1);
```

A hosted transcription endpoint, for `createCloudTranscriber`:

```ts
const server = mockSpeechServer({ transcripts: ["Add two mugs.", "Then check out."] });
const transcriber = createCloudTranscriber({ fetch: server.fetch });
// … dictate …
expect(server.requests.filter((r) => r.method === "POST")).toHaveLength(2);
```

## Options

### `mockTranscriber(script?, options?)`

A `Transcriber` (`MockTranscriber`) that hears the phrases of `script` (`MockPhrase[]`): a string is heard word by word (partial chunks, then the final
text), `{ partials?, final }` reports exactly those chunks. Its `openMicrophone` gives a silent capture, so pressing the
chat's microphone asks the browser for nothing.

| Option | Type | Default | Description |
|---|---|---|---|
| `languages` | `VoiceLanguages` | `"any"` | The languages it recognises. |
| `partials` | `boolean` | `true` | Report a string phrase word by word before its final text. |
| `listensItself` | `boolean` | `false` | Report the browser-recognition shape (it records by itself). |
| `error` | `VoiceError` | none | Thrown by `listen` once the script is played. |
| `endAfterScript` | `boolean` | `false` | End `listen` after the script instead of waiting for the chat to stop it. |

Its options are `MockTranscriberOptions`. It also has `say(...phrases)`, `listens` (each call a `MockListen`: its
`language`, `signal`, `frames`, `chunks`), `microphoneOpens` and `microphoneOpen`.

### `mockSpeaker(options?)`

A `Speaker` (`MockSpeaker`, options `MockSpeakerOptions`) that "speaks" silent chunks, one per sentence, into a playback that records them.

| Option | Type | Default | Description |
|---|---|---|---|
| `languages` | `VoiceLanguages` | `"any"` | The languages it speaks. |
| `sampleRate` | `number` | `24000` | The rate of its chunks. |
| `sentenceMs` | `number` | `0` | How long each sentence plays. |
| `error` | `VoiceError` | none | Thrown by `speak` before any audio. |

It also has `speeches` (each a `MockSpeech`: text, sentences, language, `interrupted`), `spoken` and `playbacks` (each a
`MockPlayback`: `played`, `stops`, `closed`).

### `mockVoice(script?, options?)`

A `VoiceEngine` (`MockVoice`, options `MockVoiceOptions`) that plays a script of `VoiceScriptStep`s once a session connects: `{ say }` (the person), `{ tool, input }` (a page tool
through the chat), `{ reply }` (the agent), `{ bargeIn: true }`, `{ state }`, `{ wait }`, `{ end, code? }`.

| Option | Type | Default | Description |
|---|---|---|---|
| `mode` | `"hosted" \| "cascade"` | `"hosted"` | Hosted: it writes the transcripts and calls tools itself. Cascade: every `say` goes through the chat's own run. |
| `level` | `number` | `0.5` | The input level while listening. |
| `connectMs` | `number` | `0` | How long `connecting` lasts. |

It also has `sessions` and `lastSession` (each a `MockVoiceSession`: states, tool events and results, replies, `played`).

The three share these options (`MockVoiceResourceOptions`): `id`, `label`, `status` (default `{ state: "ready" }`),
`models`, `download` (the progress steps `prepare()` reports, default `[0.5]`) and `stepMs`; and these controls
(`MockVoiceResourceControls`): `setStatus(status)`, `statuses`, `prepares`, `language` (the last `setLanguage`) and `selectedModel`.

### `mockSpeechServer(options?)`

The real [`createTranscriptionHandler`](../chat/create-transcription-handler.md) and
[`createSpeechHandler`](../chat/create-speech-handler.md) on scripted models, behind one `fetch`, for
`createCloudTranscriber` and `createCloudSpeaker`. Its options are `MockSpeechServerOptions`.

| Option | Type | Default | Description |
|---|---|---|---|
| `transcripts` | `MockTranscript[]` | `["Hello."]` | One answer per phrase (the last repeats): a string, or `{ error, requestId? }` for a provider failure. |
| `transcription` | `Record<string, unknown>` | none | Any other handler option (`maxDurationMs`, `maxBytes`, `guard`, `env`, `observability`). |
| `transcriptionPath` | `string` | `"/api/transcribe"` | The route the transcription handler answers; anything else is 404. |
| `speech` | `MockSpeechAnswer[]` | a tenth of a second of tone | One answer per sentence (the last repeats): `{ samples? }` of a quiet 24 kHz tone, or `{ error, status?, requestId? }` for a provider failure. |
| `speechOptions` | `Record<string, unknown>` | none | Any other speech handler option (`maxChars`, `guard`, `beforeProvider`, `env`, `observability`). |
| `speechPath` | `string` | `"/api/speech"` | The route the speech handler answers. |

It returns a `MockSpeechServer`: `fetch`, `requests` (each a `MockSpeechServerRequest`: method, url, headers, body size
and status; never the audio), `transcriptionModel` and `speechModel` (with their `calls`) and `hold()`, which holds the
next response on either route until `release()` (a slow provider).

Helpers for handler tests: `mockTranscriptionModel(script)` (a `MockTranscriptionModel`, the scripted AI SDK
transcription model alone, answering `MockTranscript`s and recording its `calls`), `mockSpeechModel(script)` (a
`MockSpeechModel`, the same for speech, answering 24 kHz WAV), `wavPhrase(seconds, sampleRate?)` (a PCM WAV phrase),
`transcriptionRequest(options?)` (a POST as the cloud transcriber makes it; `TranscriptionRequestOptions`: `seconds`,
`body`, `language`, `contentType`, `headers`, `url`) and `speechRequest(options?)` (a POST of one sentence as the cloud
speaker makes it; `SpeechRequestOptions`: `text`, `language`, `body`, `contentType`, `headers`, `url`).

## Notes

`mockSpeechServer` needs `@webmcp-agents/chat` and `ai`, loaded on the first request.

## See also

- [Voice input](../../more/voice-input.mdx)
- [`renderChat`](./render-chat.md)
- [`mockChatServer`](./mock-chat-server.md)
