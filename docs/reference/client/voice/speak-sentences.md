---
description: "The streaming contract every speaker keeps: sentence by sentence, the next one synthesised while the first plays, and a stop that abandons synthesis."
---

# `speakSentences`

Builds a speaker's `speak` from a function that synthesises one sentence. It splits the text with
[`splitSentences`](./split-sentences.md) (a whole message, or deltas as a reply streams), starts the next sentence
while the current one is handed over to play, and yields the audio in order, each chunk carrying the sentence it
says. Aborting the signal, or the reader stopping (playback stopped), abandons the synthesis in flight and ends the
stream without throwing.

Reference tier: a building block. `@webmcp-agents/client/voice` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { speakSentences } from "@webmcp-agents/client/voice";
import type { SentenceSynthesizer, SpeakSentencesOptions } from "@webmcp-agents/client/voice";
```

## Example

A custom speaker over your own synthesiser:

```ts
const speaker: Speaker = {
  id: "my-voice",
  languages: ["en"],
  speak: (input) => speakSentences(input, (sentence, signal) => mySynth(sentence, { signal })),
  createPlayback: () => createPlayback(),
};
```

## Options

`speakSentences(input, synthesize, options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `lookahead` | `number` | `1` | Sentences synthesised ahead of the one being read, so the next is ready when this one ends. A slot frees when the reader asks for the sentence after the current one ([`createPlayback`](./create-playback.md) asks when it has nearly played), never when audio was merely received. |
| `maxChars` | `number` | `300` | The longest piece handed to `synthesize` (see [`splitSentences`](./split-sentences.md)). |

`synthesize(sentence, signal)` returns a `SpeechChunk`, several, or nothing, or a promise of one of those. Stop work
when `signal` aborts; whatever it then returns is ignored.

## Returns

An `AsyncGenerator<SpeechChunk>`. It throws what `synthesize` throws (after abandoning the rest), except for an
abort, which ends it quietly.

## See also

- [Voice types](../voice-types.md): `Speaker`, `SpeakerSpeakInput`, `SpeechChunk`
- [`createPlayback`](./create-playback.md)
