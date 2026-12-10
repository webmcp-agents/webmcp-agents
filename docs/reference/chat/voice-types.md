---
description: "The contracts between the chat and a voice engine: Transcriber, Speaker and VoiceEngine, and what a voice session is given."
---

# Voice types

The contracts between the chat and anything that listens or speaks. A `Transcriber` turns speech into text
(dictation), a `Speaker` turns text into speech (read-aloud), and a `VoiceEngine` runs a spoken conversation (voice
mode). [`@webmcp-agents/voice`](../voice/README.md) implements them; read this page to write your own. They share an
adapter's status and model list, so the chat's download card and model picker serve speech unchanged.

## Import

```ts
import type { Speaker, Transcriber, VoiceEngine, VoiceResource } from "@webmcp-agents/chat";
import type { MicrophoneCapture, MicrophoneRequest, TranscriberListenInput, TranscriptChunk } from "@webmcp-agents/chat";
import type { SpeakerSpeakInput, SpeechChunk, SpeechPlayback, VoiceError, VoiceLanguages } from "@webmcp-agents/chat";
import type { VoiceContext, VoiceReply, VoiceReplyEnd, VoiceToolCall, VoiceToolEvent } from "@webmcp-agents/chat";
import type { VoiceEnd, VoiceEndReason, VoiceSession, VoiceSessionSnapshot, VoiceState } from "@webmcp-agents/chat";
import type { VoiceTranscript } from "@webmcp-agents/chat";
```

## Example

A transcriber for your own endpoint: the voice package captures and cuts phrases, you send each one.

```ts
const transcriber: Transcriber = {
  id: "my-transcriber",
  languages: ["en"],
  openMicrophone: (request) => openMicrophone(request), // from @webmcp-agents/voice
  async *listen({ audio, language, signal }) {
    const detector = createVoiceDetector({ model: createEnergyVad() });
    for await (const event of detectPhrases(audio, detector, signal))
      if (event.type === "speech-end") yield { text: await send(event.audio, language), final: true };
  },
};
```

## Options

One table per type. You implement `Transcriber`, `Speaker` or `VoiceEngine`; the chat hands you the rest.

### `VoiceResource`

What every voice piece shares with an adapter. All optional: a piece without `status` is always ready.

| Name | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | required | Stable id, for example `"local-transcriber"`. |
| `label` | `string` | the chat's words | Shown in a picker or a download card. |
| `status` | `() => AdapterStatus` | always ready | The adapter states: `needs-download` asks before anything is fetched, `unavailable` carries a `reason` and a `code`. The same object until something changes. |
| `subscribe` | `(listener) => () => void` | not set | Called after every change `status()` or `models()` would report. |
| `prepare` | `(signal?) => Promise<void>` | not set | The download the person agreed to; aborting it returns the status to what it was. |
| `models`, `selectModel` | `() => ModelChoice[]`, `(id) => Promise<void>` | not set | The models to pick from, and the switch. |
| `setLanguage` | `(language: string) => void` | not set | The chat's language, set before it reads `status()` and `models()`, since both can depend on it. |

`VoiceLanguages` is a list of BCP 47 primary subtags (`["en", "ar"]`) or `"any"`. `VoiceError` is an `Error` with an
optional `code` from the chat's error codes, which picks the text the person reads.

### `Transcriber`

| Name | Type | Default | Description |
|---|---|---|---|
| `languages` | `VoiceLanguages` | required | What it recognises. |
| `listensItself` | `boolean` | `false` | It records the microphone itself (the browser's `SpeechRecognition`) and ignores `audio`. |
| `openMicrophone` | `(request?: MicrophoneRequest) => Promise<MicrophoneCapture>` | not set | Opens the microphone for `listen`, in the person's press. The voice factories set it; without it the chat offers no dictation. |
| `listen` | `(input: TranscriberListenInput) => AsyncIterable<TranscriptChunk>` | required | Text for `input.audio` (16 kHz mono frames) in `input.language` until `input.signal` aborts: per phrase, partial chunks then one `final` chunk. Never throws for the abort. |

`MicrophoneRequest` is `{ deviceId?, signal? }`; `MicrophoneCapture` is `{ frames, level(), stop() }`. A
`TranscriptChunk` is `{ text, final }`: one phrase at a time, a partial replaced by the next chunk.

### `Speaker`

| Name | Type | Default | Description |
|---|---|---|---|
| `languages` | `VoiceLanguages` | required | What it speaks. |
| `speak` | `(input: SpeakerSpeakInput) => AsyncIterable<SpeechChunk>` | required | Audio for `input.text` (a whole message, or sentences as they stream) in `input.language`, sentence by sentence, so playback starts early. Ends without throwing when `input.signal` aborts. |
| `createPlayback` | `() => SpeechPlayback` | not set | The gapless queue the chunks play in, created in the person's press. The voice factories set it; without it the chat offers no read-aloud. |

A `SpeechChunk` is `{ samples, sampleRate, text? }`; `text` is what those samples say, so an interruption knows what
was heard. `SpeechPlayback` is `{ play(chunks, signal?), stop(), playing(), subscribe(), close() }`.

### `VoiceEngine`

| Name | Type | Default | Description |
|---|---|---|---|
| `downloads` | `() => ModelChoice[]` | nothing to download | Everything `prepare()` would fetch, for the consent card. |
| `start` | `(context: VoiceContext) => VoiceSession` | required | Start a session from the person's press. Returns at once in `connecting`; a failure ends it with `reason: "error"`. |

### `VoiceContext`

What the chat gives a session.

| Name | Type | Description |
|---|---|---|
| `language` | `string` | The language to listen and speak in. |
| `agent` | `WebAgent` | The page's agent, when it set one. A hosted engine sends only its `id` to its endpoint. |
| `tools` | `readonly ToolDescriptor[]` | The tools the agent may call now, read fresh each time. |
| `onToolsChange` | `(listener) => () => void` | Called after the tools changed and settled. |
| `messages` | `readonly AgentMessage[]` | The conversation so far. |
| `callTool` | `(call: VoiceToolCall) => Promise<ToolOutput>` | Run a tool as a typed turn does: the cursor, a card, the confirm gate, redaction. A tool not in `tools` is answered `Error [unavailable]: …`. Never rejects. |
| `onToolEvent` | `(listener: (event: VoiceToolEvent) => void) => () => void` | Every call's `start`, `park` (with `prompt` and `confirmable`) and `done`. Nothing heard confirms a gated control: a park says a click is needed. |
| `send` | `(text: string) => VoiceReply` | The cascade's turn: `text` sent exactly as typing would, the reply streamed as `{ text, done, interrupt() }`. |
| `transcript` | `VoiceTranscript` | Where an engine whose model runs elsewhere writes both sides: `user(text, { final })`, `agent(delta)`, `endReply({ interrupted, error })`. |
| `translate` | `Translate` | The chat's strings, for lines an engine speaks itself. |
| `deviceId` | `string` | The microphone the person picked, when the page offers a choice. |

A `VoiceReply`'s `done` resolves to `{ reason, code?, error? }`, `reason` one of `stop`, `max-steps`, `interrupted`,
`aborted` or `error`. `interrupt()` is barge-in: the run ends at the next step boundary and the reply is kept as far
as it got.

## Returns

`start` returns a `VoiceSession`:

| Name | Description |
|---|---|
| `snapshot()` | `{ state, muted, end? }`, the same object until something changes. `state`: `connecting`, `listening`, `thinking`, `speaking` or `ended`. |
| `subscribe(listener)` | Called after every change `snapshot()` would report. |
| `level()` | The input level now, 0–1, for the meter. |
| `mute(muted?)` | Mute (the default) or unmute the microphone; the session stays open. |
| `end(reason?)` | `"user"` (the default) or `"closed"`. Releases the microphone and stops playback at once. Idempotent. |
| `ended` | Resolves once with `{ reason, code?, error? }`: `user`, `closed`, `idle`, `max-duration`, `disconnected` or `error`. Never rejects. |

## Notes

- The chat never imports `@webmcp-agents/voice` (the voice package depends on the chat), which is why the microphone
  and the playback come through `openMicrophone` and `createPlayback` on the pieces themselves.
- Whatever way a session ends, the microphone is released and the conversation stays: the person can go on typing.
- `@webmcp-agents/testing` has `mockTranscriber`, `mockSpeaker` and `mockVoice` for tests.

## See also

- [`@webmcp-agents/voice`](../voice/README.md), the implementations
- [Adapter types](./adapter-types.md): `AdapterStatus`, `ModelChoice`, `ToolOutput`
- [`resolveModel`](./resolve-model.md), voice models on the server
