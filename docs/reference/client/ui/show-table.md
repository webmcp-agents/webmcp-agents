---
description: "Show rows and columns in the chat: a comparison, an order's lines, a schedule."
---

# `show_table`

Show rows and columns in the chat: a comparison, an order's lines, a schedule. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `show_table`,
and the chat renders it in the thread. It asks nothing: the call answers at once, and the component stays in the thread.

## Import

```ts
import { showTable } from "@webmcp-agents/client/ui";
import type { ShowTableInput } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[showTable]} />
```

The model calls it with:

```json
{ "title": "Your orders", "columns": [{ "label": "Order" }, { "label": "Total", "align": "end" }], "rows": [["1014", "$36"]] }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `title` | `string` (≤ 200) | — | Shown above the table, and its name (`aria-labelledby`). |
| `columns` | `{ label, align? }[]` (1–8) | required | Column headers; `align: "end"` for numbers. |
| `rows` | `string[][]` (≤ 50, ≤ 8 cells) | required | One array of cell texts per row, in column order. |

## Answer

`{ outcome: "shown" }`.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- The chat's own table (React Aria's): column headers, the first column naming each row. The table is one tab stop; the arrow keys move through its cells, and a wide table scrolls sideways inside the panel to the cell in focus.
- `ShowTableInput` types the input above.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
