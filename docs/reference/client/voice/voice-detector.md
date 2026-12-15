---
description: "Cuts audio into phrases: a model scores each 32 ms frame, and hysteresis, a minimum silence and padding make phrases of the scores."
---

# `createVoiceDetector`

Cuts a stream of audio into phrases. A model you give it scores each 32 ms frame for speech (Silero through
transformers.js, or a loudness score with no download), and the detector turns the scores into phrases: hysteresis, a minimum silence
that ends one, a minimum length below which a sound is a misfire, and padding so no word is clipped. The server
transcriber and the cascade send each finished phrase on; barge-in reacts to the start.

Reference tier: a building block. `@webmcp-agents/client/voice` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { createVoiceDetector } from "@webmcp-agents/client/voice";
import type {
  VoiceActivity, VoiceDetector, VoiceDetectorOptions,
} from "@webmcp-agents/client/voice";
```

## Example

Cut the microphone's frames into phrases with a loudness model of your own (no download):

```ts
const model = {
  frameSize: 512,
  score: (frame: Float32Array) =>
    Math.hypot(...frame) / Math.sqrt(frame.length) > 0.03 ? 1 : 0,
  reset() {},
};
const detector = createVoiceDetector({ model });
for await (const frame of mic.frames)
  for (const event of await detector.push(frame))
    if (event.type === "speech-end") await transcribe(event.audio);
```

## Options

`createVoiceDetector(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `{ frameSize, score(frame), reset(), dispose?() }` | required | Scores each frame: `frameSize` samples per frame (512 for Silero at 16 kHz), `score` the frame's speech probability 0–1 (or a promise of it, frames in order), `reset` forgets the carried state, `dispose` releases what it holds. |
| `sampleRate` | `number` | `16000` | The audio's rate. |
| `threshold` | `number` | `0.5` | A frame at or above this score starts a phrase (Silero's own default). |
| `exitThreshold` | `number` | `0.35` | While in a phrase, a frame at or above this still counts as speech. |
| `minSilenceMs` | `number` | `500` | Silence that ends a phrase: a pause between sentences. |
| `minSpeechMs` | `number` | `250` | Speech shorter than this is a `misfire` (a cough, a click). |
| `padMs` | `number` | `150` | Audio kept before the start and after the end of a phrase. |
| `maxPhraseMs` | `number` | `30000` | A phrase is cut at this length (a model's window, an endpoint's limit); the next frames start a new one. |

## Returns

A `VoiceDetector`:

| Name | Description |
|---|---|
| `push(audio)` | Feed audio of any length; resolves to what happened in it, in order. Await each call before the next. |
| `flush()` | The stream is over: a phrase in progress ends (`reason: "flush"`, or `misfire` if too short). |
| `reset()` | Forget everything, the model's state too, and restart the clock. |
| `speaking` | Whether a phrase is in progress. |

Each `VoiceActivity` has a `time` in ms of audio since the start:

| Type | Members | When |
|---|---|---|
| `speech-start` | `time` | The first frame that scored as speech. Early, so barge-in can react at once. |
| `speech-end` | `time`, `audio`, `duration`, `reason` | A phrase is over: `"silence"`, `"max-length"` or `"flush"`. `audio` is the padded phrase, 16 kHz mono. |
| `misfire` | `time` | A sound that started like speech but was shorter than `minSpeechMs`. |

## Notes

- The detector is pure logic: no audio API and no model loading, so it runs on the main thread or in a worker.
- A loudness model counts any loud noise as speech; prefer a model such as Silero where a download is acceptable.
- The server transcriber (`createServerTranscriber`) and the cascade use a loudness model by default: a frame at or below -50 dBFS scores 0, at or
  above -30 dBFS scores 1, linear in between.
- When the frames end, call `flush()` so a phrase in progress is not lost.

## See also

- [`openMicrophone`](./open-microphone.md), the frames
- [Voice types](../voice-types.md): `Transcriber`
