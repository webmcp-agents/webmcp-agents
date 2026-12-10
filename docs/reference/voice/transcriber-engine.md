---
description: "The on-device transcriber's worker side, for apps that run createLocalTranscriber in a worker of their own."
---

# `TranscriberEngine`

The model side of [`createLocalTranscriber`](./create-local-transcriber.md), exported for apps that build the
transcriber's worker themselves (its `worker` option): the engine loads the voice detector and the model through a kit
you inject, and `createMessageHandler` routes the transcriber's messages to it, exactly as the package's own worker
does.

## Import

```ts
import { createMessageHandler, TranscriberEngine } from "@webmcp-agents/voice/local";
import { createVoxtralStream, voxtralGeometry, voxtralWindows } from "@webmcp-agents/voice/local";
import type { AsrPipeline, Dictation, DictationEvent, ModelLoadOptions, TranscriberKit } from "@webmcp-agents/voice/local";
import type { Device, FromWorker, ModelSpec, ToWorker } from "@webmcp-agents/voice/local";
import type { VoxtralClasses, VoxtralGeometry, VoxtralModelLike } from "@webmcp-agents/voice/local";
import type { VoxtralProcessorLike, VoxtralStream, VoxtralWindow } from "@webmcp-agents/voice/local";
```

## Example

```ts
// transcriber.worker.ts
import { createMessageHandler, TranscriberEngine } from "@webmcp-agents/voice/local";
import { loadKit } from "./kit"; // () => Promise<TranscriberKit>
const engine = new TranscriberEngine(loadKit);
const handle = createMessageHandler(engine, (m) => self.postMessage(m));
self.addEventListener("message", (e) => void handle(e.data));

// the page
import { createLocalTranscriber } from "@webmcp-agents/voice/local";
const worker = () =>
  new Worker(new URL("./transcriber.worker.ts", import.meta.url), { type: "module" });
const transcriber = createLocalTranscriber({ worker });
```

## Options

`new TranscriberEngine(kit)` and `createMessageHandler(engine, post)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `kit` | `() => Promise<TranscriberKit>` | required | Builds what the engine needs from transformers.js, called on `init`. Injected so the engine imports nothing and tests run it with fakes that download nothing. |
| `engine` | `TranscriberEngine` | required | The engine the handler routes to. One handler per engine; it holds the dictations in progress by id. |
| `post` | `(message: FromWorker) => void` | required | Sends a reply to the main thread (`self.postMessage` in a worker). |

A `TranscriberKit`:

| Name | Type | Default | Description |
|---|---|---|---|
| `loadAsr` | `(repo, options: ModelLoadOptions) => Promise<AsrPipeline>` | required | `pipeline("automatic-speech-recognition", repo, options)`, for Whisper and Moonshine. |
| `loadVoxtral` | `(repo, options: ModelLoadOptions) => Promise<VoxtralStream & { dispose? }>` | required | Voxtral Realtime's model and processor as one streaming runner, built with `createVoxtralStream`. |
| `loadVad` | `(options: { onProgress? }) => Promise<VadModel>` | required | The phrase detector's model: [`loadSileroVad`](./voice-detector.md) over `transformersSileroKit`. |
| `isCached` | `(model: ModelSpec, device: Device) => Promise<boolean>` | not set: not cached | Whether every file of the model and of the detector is in the browser cache. |

`ModelLoadOptions` is what every load gets: `device`, `dtype` and a `progress_callback` for transformers.js' progress
events.

## Returns

A `TranscriberEngine`:

| Name | Description |
|---|---|
| `init(spec, device, onProgress, expectedBytes?)` | Loads the detector and the model; `onProgress` gets 0–1 across the model's files, never backwards. |
| `isCached(spec, device)` | Whether the model would load from the cache without a download. Never throws. |
| `start(language, emit)` | Starts a `Dictation` (`push(samples)`, `finish()`); `emit` gets each `DictationEvent`, `partial` or `final` text. Throws before `init`. |
| `dispose()` | Frees the model (GPU memory) and the detector. |

`createMessageHandler` returns `(message: ToWorker) => Promise<void>`: pass it each message the worker receives.
`ToWorker` is `init`, `cached?`, `start`, `audio`, `finish` or `dispose`, each with an `id`; every `FromWorker` reply
(`progress`, `ready`, `cached`, `partial`, `final`, `ended`, `error`) echoes it. A `ModelSpec` (`repo`, `dtype`,
`runtime`, `takesLanguage`) comes from the main thread's model table, and `Device` is `"webgpu"` or `"wasm"`.

## Notes

- Whisper and Moonshine transcribe each phrase when the detector says it ended, cut at 30 seconds; Voxtral writes
  `partial` text while the audio arrives and one `final` for the whole dictation.
- Dictations run one at a time, and a phrase's text never overtakes the one before it.
- A failed message is answered with an `error` reply (`error`, `name`) for its id; an unknown type too.
- `createVoxtralStream(classes)` takes `VoxtralClasses` (`model`, a `VoxtralModelLike`; `processor`, a
  `VoxtralProcessorLike`; `createStreamer`, a transformers.js `TextStreamer`) and returns a `VoxtralStream`.
- `voxtralGeometry(processor)` reads the processor's window sizes as a `VoxtralGeometry`, and `voxtralWindows(audio,
  geometry)` cuts 16 kHz frames into `VoxtralWindow`s (`samples`, `first`), appending silence at the end so the last
  words come out. Both are pure.

## See also

- [`createLocalTranscriber`](./create-local-transcriber.md), whose `worker` option takes the worker
- [Voice input](../../more/voice-input.mdx)
- [`createVoiceDetector`](./voice-detector.md): `loadSileroVad`, `transformersSileroKit`
