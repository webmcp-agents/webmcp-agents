---
description: "Splits a reply into sentences to speak, whole or as it streams, with Markdown reduced to its words."
---

# `splitSentences`

Splits text into the sentences a speaker synthesises one at a time. A sentence ends at its terminal punctuation once
the next character shows it was not a decimal point, an abbreviation, an initial or a list number, or at a line
break. Markdown is reduced to its words: link text without its target, no emphasis or code markers, no bullets or
heading marks, fenced code blocks skipped. Both speakers use it; a custom speaker or a voice engine can too.

## Import

```ts
import { createSentenceSplitter, SENTENCE_MAX_CHARS, sentencesOf, speakableText, splitSentences } from "@webmcp-agents/voice";
import type { SentenceOptions, SentenceSplitter } from "@webmcp-agents/voice";
```

## Example

```ts
splitSentences("Dr. Lee replied. The total is 3.5 kg! Ready?");
// ["Dr. Lee replied.", "The total is 3.5 kg!", "Ready?"]

const split = createSentenceSplitter(); // for a reply that streams
split.push("Your order is pla"); // []
split.push("ced. It ships tom"); // ["Your order is placed."]
split.flush(); // ["It ships tom"]
```

## Options

`splitSentences(text, options?)`, `createSentenceSplitter(options?)`, `sentencesOf(text, signal, options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `maxChars` | `number` | `300` (`SENTENCE_MAX_CHARS`) | The longest piece handed to a synthesiser. A longer sentence is cut at its last clause break (comma, semicolon, dash) or space before the limit. |

## Returns

- `splitSentences`: `string[]`.
- `createSentenceSplitter`: `{ push(delta): string[]; flush(): string[] }`. `push` returns the sentences a piece
  completed; `flush` the rest, and empties the splitter.
- `sentencesOf(text, signal)`: an async generator over a string or an `AsyncIterable<string>` of deltas; it ends
  without throwing when `signal` aborts.
- `speakableText(markdown)`: one string, the words only.

## Notes

- Ends recognised: `. ! ? …` and Arabic `؟ ۔`, CJK `。！？` (which need no space after them).
- A long run with no end yet (more than twice `maxChars`) is spoken up to its last space rather than waiting.

## See also

- [`speakSentences`](./speak-sentences.md)
- [`createLocalSpeaker`](./create-local-speaker.md), [`createCloudSpeaker`](./create-cloud-speaker.md)
