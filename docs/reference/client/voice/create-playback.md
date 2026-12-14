---
description: "A gapless playback queue that a barge-in silences at once."
---

# `createPlayback`

A playback queue on one `AudioContext`: chunks of speech are scheduled back to back, so sentences synthesised one by
one play without gaps, and `stop()` silences it at once and drops the rest, which is what a barge-in needs. Every
speaker plays through it.

Reference tier: a building block. `@webmcp-agents/client/voice` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { createPlayback } from "@webmcp-agents/client/voice";
import type { Playback, PlaybackChunk, PlaybackOptions } from "@webmcp-agents/client/voice";
```

## Example

Create it in the person's press (a read-aloud button, the voice button): the context starts in that gesture.

```ts
const playback = createPlayback(); // in the click handler
await playback.play(speaker.speak({ text, language: "en", signal }), signal);
playback.close(); // when the page is done with it
```

## Options

`createPlayback(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `context` | `AudioContext` | a new one, closed by `close()` | The context to play in. |
| `lead` | `number` | `0.02` | Seconds of lead before the first chunk of a burst, so it is scheduled ahead of the audio clock rather than late. |
| `ahead` | `number` | `0.5` | Seconds of audio `play` keeps scheduled before it asks its source for the next chunk: the source is pulled only as fast as it plays, so a speaker's `lookahead` counts sentences beyond the one sounding and a hosted voice requests no sentence long before it is reached. |

## Returns

A `Playback`:

| Name | Description |
|---|---|
| `play(chunks, signal?)` | Queue `chunks` (`{ samples, sampleRate }`, any rate) as they arrive; resolves when the last has played, or at once on `stop()` or the signal, closing the source so synthesis still under way is abandoned. Never rejects for a stop; rejects if `chunks` throws. |
| `enqueue(chunk)` | Schedule one chunk after the ones already queued. |
| `stop()` | Silence now: every scheduled chunk is stopped and dropped. Stays usable. |
| `playing()`, `idle()`, `subscribe(listener)` | Whether anything sounds or is scheduled, a promise for when nothing does, and a callback when that changes. |
| `close()` | Stop and release the context, when the playback made it. Idempotent. |
| `context` | The context it plays in. |

## Notes

- A chunk carries its own rate (24 kHz from most speech models); the context resamples it.
- One playback per voice session: pass its `context` to [`openMicrophone`](./open-microphone.md) to keep one context.

## See also

- [Voice types](../voice-types.md): `Speaker`, `SpeechChunk`, `SpeechPlayback`
- [`openMicrophone`](./open-microphone.md)
