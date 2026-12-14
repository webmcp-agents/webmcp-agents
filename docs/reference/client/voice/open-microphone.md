---
description: "The microphone as 16 kHz mono frames, with a level meter and one stop() that always releases the device."
---

# `openMicrophone`

Opens the microphone and hands back mono frames at 16 kHz, 512 samples each (32 ms), whatever rate the device runs
at, plus the input level for a meter. Every transcriber reads the microphone through it, so the browser's recording
indicator goes off the same way everywhere: `stop()`, the signal, the track ending or a failure all release the
device.

Reference tier: a building block. `@webmcp-agents/client/voice` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { openMicrophone } from "@webmcp-agents/client/voice";
import type {
  Microphone, MicrophoneErrorCode, OpenMicrophoneOptions,
} from "@webmcp-agents/client/voice";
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

The capture asks for echo cancellation, noise suppression and automatic gain control, so the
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

It rejects with an `Error` whose `code` (a `MicrophoneErrorCode`) says what to tell the person:

| Code | When |
|---|---|
| `microphone_blocked` | The person or the browser refused permission (`NotAllowedError`, `SecurityError`). |
| `microphone_missing` | No microphone, the browser offers none (`getUserMedia` is missing), or the stream has no audio track. |
| `microphone_insecure` | The page is not a secure context: browsers offer the microphone only over https. |
| `microphone_failed` | Anything else: the device is busy, the audio graph failed. |

## Notes

- Nothing is held after a failure: tracks are stopped on every path out, including an abort while permission is
  still being asked.
- The resampler and framer run in an `AudioWorklet` loaded from a Blob URL, so no extra file is served. A page whose
  content security policy forbids `blob:` workers cannot capture.
- The defaults, 16000 Hz and 512-sample frames (the 32 ms window Silero scores), are the rate and frame every
  transcriber and the voice detector take.
- The resampler keeps its state between chunks (box-averaged down, linear up), and the level is the RMS of the latest
  frame on a -60…0 dBFS scale.
- `frames` has one reader: a `break` in its `for await` ends it.

## See also

- [`createVoiceDetector`](./voice-detector.md), to cut the frames into phrases
- [`createPlayback`](./create-playback.md), the other half of a voice session
- [Voice types](../voice-types.md): `MicrophoneCapture`, the same shape in the chat's contract
