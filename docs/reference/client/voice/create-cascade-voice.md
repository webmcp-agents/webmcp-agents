---
description: "Voice mode from a transcriber, the chat's own agent and a speaker: the person's phrase becomes their message, the reply is spoken sentence by sentence as it streams, and talking over it stops it at once."
---

# `createCascadeVoice`

A `VoiceEngine` for [`<AgentChat voice>`](../chat/agent-chat.md) built from three pieces: a `Transcriber` hears the
person, the chat's own adapter answers (its agent, tools, skills, sub-agents and confirm gate, exactly as for a typed
message), and a `Speaker` reads the reply aloud while it still streams. Both sides' words are the chat's messages.

## Import

```ts
import { createCascadeVoice } from "@webmcp-agents/client/voice";
import type { CascadeVoice, CascadeVoiceOptions } from "@webmcp-agents/client/voice";
```

## Example

<include meta='title="chat.tsx"'>/_examples/shared/reference/client/voice/create-cascade-voice.tsx</include>

## Options

`createCascadeVoice(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `transcriber` | `Transcriber` | required | Hears the person: a finished phrase is their message. Any transcriber works. |
| `speaker` | `Speaker` | required | Speaks the reply, one sentence at a time as it streams. |
| `vad` | `Model \| (() => Model \| Promise<Model>)`, `Model` being `VoiceDetectorOptions["model"]` | a loudness detector | Scores the microphone's frames for barge-in: `{ frameSize, score(frame), reset(), dispose?() }`, as the [voice detector's](./voice-detector.md) `model`. The default downloads nothing; a model of your own (Silero, say) suits noisy rooms. A function is called once per session. |
| `bargeIn` | `boolean` | `true` | Whether speech heard while the agent speaks stops it. Off, nothing heard while it speaks is sent. |
| `bargeInMs` | `number` | `250` | How long the person must speak over the agent before it stops. A partial transcript stops it at once; a final phrase heard while it speaks counts only after this much speech, and never when it is the agent's own words coming back. |
| `idleMs` | `number` | `60000` | Nobody speaking and nothing running for this long ends the session (`idle`). |
| `maxDurationMs` | `number` | `600000` | The longest session; it ends (`max-duration`) after the reply under way. |
| `id` | `string` | `"cascade"` | The engine's id. |
| `label` | `string` | the chat's words | Shown when the chat names the engine. |

## Returns

A `CascadeVoice`: a `VoiceEngine` with `transcriber`, `speaker`, `models()` and `downloads()`.

- `status()` combines both pieces: `unavailable` or `error` if either is, `needs-download` with the bytes of both,
  `downloading` with their mean progress, then `loading`, then `ready`.
- `downloads()` lists what `prepare()` would fetch (the speech model and the voice), for the chat's one consent card. A piece whose selected model is already on the device is left out and not counted in `status()`.
- `models()` is one entry for the chat's consent flow: `cached: true` when nothing needs a real download, so voice mode loads in the press without asking.
- `prepare(signal)` prepares the transcriber, then the speaker. `setLanguage` reaches both.

Each `start(context)` returns a `VoiceSession`:

1. In the person's press: the microphone opens and the speaker's playback is created (audio needs the gesture).
2. Pieces that are loading finish loading; a piece that still needs its download ends the session (`voice_unavailable`):
   the chat offers it before starting.
3. `listening`. A final phrase is sent with `context.send` (`thinking`); its reply is split into sentences and spoken
   as they arrive (`speaking`); then `listening` again. Silence and blank phrases start nothing.

| End | When |
|---|---|
| `user` / `closed` | The chat ended it (`session.end()`). |
| `idle` | Nobody spoke and nothing ran for `idleMs`. |
| `max-duration` | `maxDurationMs` passed and the reply under way finished. |
| `error` | The microphone could not open or stopped (`microphone_blocked`, `microphone_missing`, `microphone_insecure`, `microphone_failed`), a piece was not ready (`voice_unavailable`), or speech failed (`speech_failed`, or the speaker's own code). |

Every way out stops the microphone, cuts the reply under way, stops and closes playback, and keeps the conversation.

## Notes

- Barge-in: speech over the agent (a partial transcript, or `bargeInMs` of speech from the detector) stops playback at
  once and calls the reply's `interrupt()`. Sentences not yet spoken are dropped. The run ends at its next step
  boundary: a tool already running finishes; the reply is kept, marked cut short, and the next request tells the model.
- A confirm-gated tool that parks makes the engine say once, in the chat's language, that it needs a click
  (`voice.mode.needsClick`). Nothing the transcriber hears confirms it: the words are a message like any other.
- Muted, the transcriber and the detector get silence; the session stays open.
- A transcriber that records by itself (`listensItself`, the browser's recognition) gets no frames from the capture;
  the capture still feeds the detector.

## See also

- [Voice mode](../../../more/voice-mode.mdx)
- [`createLocalTranscriber`](./create-local-transcriber.md), [`createLocalSpeaker`](./create-local-speaker.md)
- [`createVoiceDetector`](./voice-detector.md)
- [Voice types](../voice-types.md): `VoiceEngine`, `VoiceContext`, `VoiceSession`
