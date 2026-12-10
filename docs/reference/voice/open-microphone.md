---
description: "The microphone as 16 kHz mono frames, with a level meter and one stop() that always releases the device."
---

# `openMicrophone`

Opens the microphone and hands back mono frames at 16 kHz, 512 samples each (32 ms), whatever rate the device runs
at, plus the input level for a meter. Every transcriber reads the microphone through it, so the browser's recording
indicator goes off the same way everywhere: `stop()`, the signal, the track ending or a failure all release the
device.

## Import

```ts
import { MicrophoneError, openMicrophone, releaseStream } from "@webmcp-agents/voice";
import type { Microphone, MicrophoneErrorCode, OpenMicrophoneOptions } from "@webmcp-agents/voice";
import { CAPTURE_CONSTRAINTS, SPEECH_FRAME_SIZE, SPEECH_SAMPLE_RATE } from "@webmcp-agents/voice";
import { createAsyncQueue, createFramer, createResampler, levelOf } from "@webmcp-agents/voice";
import type { AsyncQueue, Resampler } from "@webmcp-agents/voice";
```

## Example

Call it from the person's press: the audio context is created in that gesture, as the browser's autoplay rules ask.

```ts
const mic = await openMicrophone({ signal });
for await (const frame of mic.frames) meter.value = mic.level(); // 512 samples at 16 kHz
mic.stop();
```

## Options

`openMicrophone(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `deviceId` | `string` | the default microphone | The input to open (`MediaDeviceInfo.deviceId`). |
| `signal` | `AbortSignal` | not set | Aborting it stops the capture, like `stop()`. |
| `stream` | `MediaStream` | the microphone | Capture this stream instead of asking for the microphone (an app's own, a test's synthetic one). |
| `keepTracks` | `boolean` | `false` | With `stream`: leave its tracks running when the capture stops, because the app owns them. |
| `context` | `AudioContext` | a new one, closed on stop | The context for the capture graph. Pass the playback's to keep one context for a voice session. |
| `sampleRate` | `number` | `16000` | The output rate. |
| `frameSize` | `number` | `512` | Samples per frame. |

The capture asks for echo cancellation, noise suppression and automatic gain control (`CAPTURE_CONSTRAINTS`), so the
agent's own voice from the speakers is not heard as the person's.

## Returns

A `Promise<Microphone>`:

| Name | Description |
|---|---|
| `frames` | `AsyncIterable<Float32Array>`: mono frames in -1…1. Ends when the capture stops. One reader. |
| `sampleRate`, `stream` | The output rate, and the stream being captured. |
| `level()` | The input level now, 0–1 (-60 to 0 dBFS); 0 once stopped. |
| `stop()` | Tracks stopped, graph disconnected, context closed if the capture made it, `frames` ended. Idempotent. |
| `stopped`, `onStop(listener)` | Whether it has stopped, and a callback for when it does, for any reason. |

It rejects with a `MicrophoneError` whose `code` says what to tell the person:

| Code | When |
|---|---|
| `microphone_blocked` | The person or the browser refused permission (`NotAllowedError`, `SecurityError`). |
| `microphone_missing` | No microphone, the browser offers none (`getUserMedia` is missing), or the stream has no audio track. |
| `microphone_insecure` | The page is not a secure context: browsers offer the microphone only over https. |
| `microphone_failed` | Anything else: the device is busy, the audio graph failed. |

## Notes

- Nothing is held after a failure: tracks are stopped on every path out, including an abort while permission is
  still being asked.
- `releaseStream(stream)` stops every track of a stream, for code that opened one itself.
- The resampler and framer run in an `AudioWorklet` loaded from a Blob URL, so no extra file is served. A page whose
  content security policy forbids `blob:` workers cannot capture.
- `SPEECH_SAMPLE_RATE` (16000) and `SPEECH_FRAME_SIZE` (512, the 32 ms window Silero scores) are the defaults above;
  every transcriber and the voice detector take audio at that rate.
- The pure helpers the capture is built from, for code that brings its own audio: `createResampler(inputRate,
  outputRate)` returns a `Resampler`, a streaming mono resampler that keeps its state between chunks (box-averaged
  down, linear up); `createFramer(size)` cuts chunks of any length into frames of exactly `size` samples;
  `levelOf(samples)` is the 0–1 meter level (RMS on a -60…0 dBFS scale).
- `createAsyncQueue()` returns an `AsyncQueue`, the push-to-pull queue behind `frames`: `push`, `end`, `fail`,
  `ended`, read by one `for await`; a `break` in the reader ends it.

## See also

- [`createVoiceDetector`](./voice-detector.md), to cut the frames into phrases
- [`createPlayback`](./create-playback.md), the other half of a voice session
- [Voice types](../chat/voice-types.md): `MicrophoneCapture`, the same shape in the chat's contract
