---
description: "Quotes as chips: the composer's pending quotes with their remove buttons and live region, and a sent message's quotes."
---

# `QuoteChip`

One quote as a chip: pending above the message box with a remove button named for the quote, or on a sent message
without one; `QuoteChips` lists the composer's, `SentQuotes` a sent message's, and `components.QuoteChip` replaces
each chip ([`ChatComponents`](./chat-components.md)).

## Import

```ts
import { QuoteChip, QuoteChips, SentQuotes } from "@webmcp-agents/chat";
import type { QuoteChipProps, QuoteChipsProps } from "@webmcp-agents/chat";
```

## Example

```tsx
const quoting = useTextSelection({ textSelection: true, open, inputRef, t: chat.t });

<QuoteChips
  quotes={quoting.quotes}
  remove={quoting.remove}
  notice={quoting.notice}
  announcement={quoting.announcement}
/>
// on a sent message: <SentQuotes quotes={quotes} />
```

## Props

`<QuoteChip quote remove? />`: `quote` is a `QuoteInput` (`text`, `shortened?`, `source?`), `remove` removes it (a
pending chip only). `<SentQuotes quotes />` takes a sent message's `readonly QuoteInput[]`.

### `QuoteChipsProps`

| Name | Type | Default | Description |
|---|---|---|---|
| `quotes` | `readonly (QuoteInput & { id: string })[]` | required | The pending quotes, in order (`useTextSelection().quotes`). |
| `remove` | `(id: string) => void` | required | Remove one by id (`useTextSelection().remove`). |
| `notice` | `string \| null` | required | Why the last quote was not added (the limit, a duplicate), or `null`. Shown under the chips. |
| `announcement` | `string` | required | The live region's text (`useTextSelection().announcement`). |

### `QuoteChipProps`

What `components.QuoteChip` gets, with `PartProps`.

| Name | Type | Default | Description |
|---|---|---|---|
| `quote` | `QuoteInput` | required | The quote: its text (at most 2,000 characters), `shortened` when the chat cut it, and the page it came from. |
| `remove` | `() => void` | none | Remove it from the message (a pending chip). Absent on a sent message's quote. |
| `removeLabel` | `string` | required | The remove button's accessible name, naming the quote: "Remove quote: Stoneware, 350 ml…". |
| `shortenedLabel` | `string` | none | The "shortened" mark in the page's language, when `quote.shortened`. |

## Returns

`QuoteChip`: an `<li>` (`quoteChip` part) with the text, the shortened mark and the remove button. `QuoteChips`: a
labelled `<ul>` of chips (nothing when there are none), the notice, and a polite live region that is always rendered,
so its first announcement is read. `SentQuotes`: the same chips without remove buttons, or nothing for no quotes.
Inside `<AgentChat>`, `components.Quotes` replaces either list: it gets `ChatQuotesProps` (`quotes`, `remove` on the
composer's list, `sent`, `label`, `notice`, `announcement`), `partProps`, and the built-in chips as `children`.

## Notes

- The text is rendered as text, never HTML, with `dir="auto"`.
- The remove button's name is `t("quote.remove", { quote })`, `quote` being `quoteExcerpt(text)` (the first 40 characters, on one line).
- Outside `<AgentChat>` they use the English strings and the built-in markup (`quotes`, `quoteChip`, `quoteRemove` parts).

## See also

- [Quote the page](../../more/text-selection.mdx)
- [`useTextSelection`](./use-text-selection.md)
- [`QuoteButton`](./quote-button.md)
- [`ChatComponents`](./chat-components.md)
- [Chat parts](./chat-parts.md)
