---
description: "Splits a reply into sentences to speak, whole or as it streams, with Markdown reduced to its words."
---

# `splitSentences`

Splits text into the sentences a speaker synthesises one at a time. A sentence ends at its terminal punctuation once
the next character shows it was not a decimal point, an abbreviation, an initial or a list number, or at a line
break. Markdown is reduced to its words: link text without its target, no emphasis or code markers, no bullets or
heading marks, fenced code blocks skipped. Both speakers use it; a custom speaker or a voice engine can too.

Reference tier: a building block. `@webmcp-agents/client/voice` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { splitSentences } from "@webmcp-agents/client/voice";
import type { SentenceOptions } from "@webmcp-agents/client/voice";
```

## Example

```ts
splitSentences("Dr. Lee replied. The total is 3.5 kg! Ready?");
// ["Dr. Lee replied.", "The total is 3.5 kg!", "Ready?"]

splitSentences("**Placed.** See [the order](/orders/42).");
// ["Placed.", "See the order."]
```

## Options

`splitSentences(text, options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `maxChars` | `number` | `300` | The longest piece handed to a synthesiser. A longer sentence is cut at its last clause break (comma, semicolon, dash) or space before the limit. |

## Returns

A `string[]`: the sentences in order, each with its Markdown reduced to words, blank ones left out.

## Notes

- Ends recognised: `. ! ? …` and Arabic `؟ ۔`, CJK `。！？` (which need no space after them).
- A reply that streams is split as it arrives by [`speakSentences`](./speak-sentences.md): a sentence is spoken once
  the text after it shows it has ended, and a long run with no end yet (more than twice `maxChars`) is spoken up to
  its last space rather than waiting.

## See also

- [`speakSentences`](./speak-sentences.md)
- [`createLocalSpeaker`](./create-local-speaker.md), [`createServerSpeaker`](./create-server-speaker.md)
