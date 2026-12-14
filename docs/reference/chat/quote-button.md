---
description: "The \"Quote in chat\" button at the end of the person's selection: where it goes, how its press keeps the selection, and what a replacement gets."
---

# `QuoteButton`

The "Quote in chat" button that [`<AgentChat textSelection>`](./agent-chat.md) shows at the end of the person's
selection, for a chat of your own built on [`useTextSelection`](./use-text-selection.md); `components.QuoteButton`
replaces it ([`ChatComponents`](./chat-components.md)).

## Import

```ts
import { QuoteButton } from "@webmcp-agents/chat";
import type { HoldSelectionProps, PlaceRect, QuoteButtonPlace, QuoteButtonProps } from "@webmcp-agents/chat";
```

## Example

The button takes the quoting controls as one object ([`useTextSelection`](./use-text-selection.md)):

<include meta='title="components/my-quoting-chat.tsx" {47}'>/_examples/shared/reference/chat/use-text-selection.tsx</include>

## Props

| Name | Type | Default | Description |
|---|---|---|---|
| `quoting` | `Pick<TextSelectionControls, "offer" \| "quote">` | required | The quoting controls (`useTextSelection()`): where the selection ends (`offer`; `null` renders nothing) and the press that adds it as a chip and moves focus to the message box (`quote`). |
| `avoid` | `() => readonly PlaceRect[]` | none | Boxes in the chat's own host the button must never cover (the open panel, the launcher), read each time it is placed. Every other `[data-web-agents-ui]` host is always avoided. |
| `offer` | `QuoteOffer \| null` | none | Deprecated: pass `quoting` ([Migration](../../more/migration.mdx#quote-controls)). Where the selection ends. |
| `quote` | `() => void` | none | Deprecated: pass `quoting` ([Migration](../../more/migration.mdx#quote-controls)). Quotes the selection. |

Without `quoting`, `offer` and `quote` still work and warn once in development.

### `QuoteButtonProps`

What `components.QuoteButton` gets, with `PartProps`.

| Name | Type | Default | Description |
|---|---|---|---|
| `offer` | `QuoteOffer` | required | Where the selection ends, and whether it was made by touch. Place the button with `placeQuoteButton`. |
| `quote` | `() => void` | required | Quote the selection: adds the chip and moves focus to the message box. Call it from the press. |
| `label` | `string` | required | The button's accessible name and visible text in the page's language ("Quote in chat"). |
| `holdProps` | `HoldSelectionProps` | required | Spread on the button, or the press drops the selection before `quote` reads it. |

## Returns

The button, or nothing without an offer. It sits in the top layer through `popover="manual"` where the browser has
the Popover API, `position: fixed` above the page otherwise, and stays hidden until measured.

- `HoldSelectionProps`: `{ onPointerDown, onMouseDown }`, each calling `preventDefault()`, so a press neither moves
  focus nor collapses the selection.
- `PlaceRect`: a box in viewport pixels, `{ top, right, bottom, left }`, as `avoid` and `libraryUIRects` give them.
- `QuoteButtonPlace`: what `placeQuoteButton` returns, the button's top-left corner `{ x, y }`, with `hidden: true`
  when every place would cover a box it must avoid.

## Notes

- It renders inside the chat's host (`data-web-agents-ui`), so pressing it never yields the cursor nor cancels a waiting confirmation.
- Its position comes from `placeQuoteButton(offer, size, viewport?, avoid)`: after the selection's end with a pointer, centred below it on touch.
- Outside `<AgentChat>` it uses the English strings and the built-in markup (`quoteButton` part, `wa-chat__quote-button`).

## See also

- [Quote the page](../../more/text-selection.mdx)
- [`useTextSelection`](./use-text-selection.md)
- [`QuoteChip`](./quote-chip.md)
- [`ChatComponents`](./chat-components.md)
- [Chat parts](./chat-parts.md)
