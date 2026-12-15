---
description: "Show a list of items in the chat, with links and thumbnails; optionally let the person pick one."
---

# `show_list`

Show a list of items in the chat, with links and thumbnails; optionally let the person pick one. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `show_list`,
and the chat renders it in the thread. It asks nothing: the call answers at once, and the component stays in the thread. With `selectable` it waits for the pick instead.

## Import

```ts
import { showList } from "@webmcp-agents/client/ui";
import type { ListItem, ShowListInput } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[showList]} />
```

The model calls it with:

```json
{ "title": "Mugs", "items": [{ "id": "mug-01", "title": "Blue mug", "meta": "$12", "url": "/products/mug-01" }] }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `title` | `string` (≤ 200) | — | Above the list. |
| `items` | `ListItem[]` (1–30) | required | Each `{ id, title, description?, meta?, url?, image? }`. `meta` is a short side note (a price, a duration); `url` and `image` are used only when https or same-origin. |
| `selectable` | `boolean` | `false` | Each item is a button; the person's pick answers the call. |

## Answer

`{ outcome: "shown" }` at once; with `selectable`, `{ outcome: "accept", value: "mug-01" }`, or `cancel` when dismissed.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- With `selectable`: each item is a button; once one is picked the items are plain rows again, the picked one marked with a check (`data-chosen`), and the answer note names it.
- A link to another site opens in a new tab (`rel="noopener noreferrer"`), and says so to screen readers.
- `ShowListInput` types the input above, and `ListItem` one of its `items`.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
