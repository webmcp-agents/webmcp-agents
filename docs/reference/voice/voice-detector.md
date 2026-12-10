---
description: "Cuts audio into phrases: a model scores each 32 ms frame, and hysteresis, a minimum silence and padding make phrases of the scores."
---

# `createVoiceDetector`

Cuts a stream of audio into phrases. A model scores each 32 ms frame for speech (Silero through transformers.js, or a
loudness fallback with no download), and the detector turns the scores into phrases: hysteresis, a minimum silence
that ends one, a minimum length below which a sound is a misfire, and padding so no word is clipped. The cloud
transcriber and the cascade send each finished phrase on; barge-in reacts to the start.

## Import

```ts
import { createEnergyVad, createVoiceDetector, detectPhrases, loadSileroVad } from "@webmcp-agents/voice";
import { SILERO_VAD_REPO, transformersSileroKit } from "@webmcp-agents/voice";
import type { VadModel, VoiceActivity, VoiceDetector, VoiceDetectorOptions } from "@webmcp-agents/voice";
import type { EnergyVadOptions, LoadSileroOptions, SileroKit } from "@webmcp-agents/voice";
import type { SileroSession, SileroTensor, TransformersForSilero } from "@webmcp-agents/voice";
```

## Example

Cut the microphone's frames into phrases with the loudness model (no download):

```ts
const detector = createVoiceDetector({ model: createEnergyVad() });
for await (const event of detectPhrases(mic.frames, detector, signal)) {
  if (event.type === "speech-end") await transcribe(event.audio); // 16 kHz mono, padded
}
```

Silero runs where transformers.js is loaded, usually a worker:
`await loadSileroVad(transformersSileroKit(await import("@huggingface/transformers")))`.

## Options

`createVoiceDetector(options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `VadModel` | required | Scores each frame: `loadSileroVad(kit)` or `createEnergyVad()`, or your own (`{ frameSize, score(frame), reset() }`). |
| `sampleRate` | `number` | `16000` | The audio's rate. |
| `threshold` | `number` | `0.5` | A frame at or above this score starts a phrase (Silero's own default). |
| `exitThreshold` | `number` | `0.35` | While in a phrase, a frame at or above this still counts as speech. |
| `minSilenceMs` | `number` | `500` | Silence that ends a phrase: a pause between sentences. |
| `minSpeechMs` | `number` | `250` | Speech shorter than this is a `misfire` (a cough, a click). |
| `padMs` | `number` | `150` | Audio kept before the start and after the end of a phrase. |
| `maxPhraseMs` | `number` | `30000` | A phrase is cut at this length (a model's window, an endpoint's limit); the next frames start a new one. |

`createEnergyVad(options?)` takes `floorDb` (default -50: scores 0 at and below), `speechDb` (default -30: scores 1 at
and above) and `frameSize` (512). `loadSileroVad(kit, options?)` takes `repo` (default `onnx-community/silero-vad`),
`signal` and `onProgress` (0–1).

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

`detectPhrases(frames, detector, signal?)` is an async generator over the same events; it flushes when the frames end
or the signal aborts.

## Notes

- The detector is pure logic: no audio API and no model loading, so it runs on the main thread or in a worker.
- The loudness model counts any loud noise as speech; prefer Silero where a model download is acceptable.
- `transformersSileroKit` loads the weights with `AutoModel` (`model_type: "custom"`, fp32) and threads Silero's
  recurrent state from frame to frame.
- A `SileroKit` of your own (another runtime, a test fake) returns a `SileroSession` from `loadModel`: one call per
  frame with `input`, `sr` and `state` tensors, answering the speech probability (`output.data[0]`) and the next state
  (`stateN`). `SileroTensor` is opaque: the VAD only hands tensors back to the model.
- `TransformersForSilero` is the part of `@huggingface/transformers` that `transformersSileroKit` takes (`AutoModel`,
  `Tensor`), typed loosely so no type of the optional peer is named.

## See also

- [`openMicrophone`](./open-microphone.md), the frames
- [Voice types](../chat/voice-types.md): `Transcriber`
