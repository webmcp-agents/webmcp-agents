---
description: "Quotes as chips: the composer's pending quotes with their remove buttons and live region, and a sent message's quotes."
---

# `QuoteChip`

One quote as a chip: pending above the message box with a remove button named for the quote, or on a sent message
without one. `QuoteChips` lists the composer's from the quoting controls (`quoting`), or a sent message's
(`quotes` with `sent`); `components.QuoteChip` replaces each chip ([`ChatComponents`](./chat-components.md)).

## Import

```ts
import { QuoteChip, QuoteChips } from "@webmcp-agents/chat";
import type { QuoteChipProps, QuoteChipsProps } from "@webmcp-agents/chat";
```

## Example

The composer's chips take the quoting controls as one object; a sent message's take its quote parts:

<include meta='title="components/my-quoting-chat.tsx" {29-39}'>/_examples/shared/reference/chat/use-text-selection.tsx</include>

## Props

`<QuoteChip quote remove? />`: `quote` is a `QuoteInput` (`text`, `shortened?`, `source?`), `remove` removes it (a
pending chip only).

### `QuoteChipsProps`

| Name | Type | Default | Description |
|---|---|---|---|
| `quoting` | `QuotingControls` | none | The composer's quoting controls ([`useTextSelection()`](./use-text-selection.md)): the pending chips with their remove buttons, the refused quote's note and the live region. |
| `quotes` | `readonly (QuoteInput & { id?: string })[]` | none | A sent message's quotes, with `sent`: shown without remove buttons. |
| `sent` | `boolean` | `false` | The quotes were sent with a message: no remove buttons, no note, no live region; nothing when there are none. |
| `remove` | `(id: string) => void` | none | Deprecated: pass `quoting` ([Migration](../../more/migration.mdx#quote-controls)). Removes one by id. |
| `notice` | `string \| null` | none | Deprecated: pass `quoting` ([Migration](../../more/migration.mdx#quote-controls)). Why the last quote was not added. |
| `announcement` | `string` | none | Deprecated: pass `quoting` ([Migration](../../more/migration.mdx#quote-controls)). The live region's text. |

Passing `quotes` without `quoting` or `sent` (the earlier four props) still works and warns once in development.

### `SentQuotes`

Deprecated: `<QuoteChips quotes={…} sent />`. `<SentQuotes quotes />` still renders a sent message's chips and warns
once in development ([Migration](../../more/migration.mdx#sent-quotes)).

### `QuoteChipProps`

What `components.QuoteChip` gets, with `PartProps`.

| Name | Type | Default | Description |
|---|---|---|---|
| `quote` | `QuoteInput` | required | The quote: its text (at most 2,000 characters), `shortened` when the chat cut it, and the page it came from. |
| `remove` | `() => void` | none | Remove it from the message (a pending chip). Absent on a sent message's quote. |
| `removeLabel` | `string` | required | The remove button's accessible name, naming the quote: "Remove quote: Stoneware, 350 ml…". |
| `shortenedLabel` | `string` | none | The "shortened" mark in the page's language, when `quote.shortened`. |

## Returns

`QuoteChip`: an `<li>` (`quoteChip` part) with the text, the shortened mark and the remove button. `QuoteChips` with
`quoting`: a labelled `<ul>` of chips (nothing when there are none), the notice, and a polite live region that is
always rendered, so its first announcement is read. With `sent`: the same chips without remove buttons, or nothing for
no quotes.
Inside `<AgentChat>`, `components.Quotes` replaces either list: it gets `ChatQuotesProps` (`quotes`, `remove` on the
composer's list, `sent`, `label`, `notice`, `announcement`), `partProps`, and the built-in chips as `children`.

## Notes

- The text is rendered as text, never HTML, with `dir="auto"`.
- The remove button's name is `t("quote.remove", { quote })`, `quote` being `quoteExcerpt(text)` (the first 40 characters, on one line).
- `QuotingControls` is `Pick<TextSelectionControls, "quotes" | "remove" | "notice" | "announcement">`: a whole `useTextSelection()` result fits.
- Outside `<AgentChat>` they use the English strings and the built-in markup (`quotes`, `quoteChip`, `quoteRemove` parts).

## See also

- [Quote the page](../../more/text-selection.mdx)
- [`useTextSelection`](./use-text-selection.md)
- [`QuoteButton`](./quote-button.md)
- [`ChatComponents`](./chat-components.md)
- [Chat parts](./chat-parts.md)
