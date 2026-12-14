---
description: "Ask the person a yes-or-no question in the chat, with two buttons."
---

# `ask_confirmation`

Ask the person a yes-or-no question in the chat, with two buttons. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `ask_confirmation`,
and the chat renders it in the thread. It waits for the person's answer, with no time limit; a message sent meanwhile, Stop or a reload dismisses it.

## Import

```ts
import { askConfirmation } from "@webmcp-agents/client/ui";
import type { AskConfirmationInput } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[askConfirmation]} />
```

The model calls it with:

```json
{ "question": "Remove the mug from your cart?", "confirmLabel": "Remove it", "declineLabel": "Keep it" }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `question` | `string` (1–300) | required | The question. |
| `detail` | `string` (≤ 1000) | — | More context, under the question. |
| `confirmLabel` | `string` (1–40) | the catalog's `ui.confirm` | The yes button. |
| `declineLabel` | `string` (1–40) | the catalog's `ui.decline` | The no button. |

## Answer

`{ outcome: "accept" }` for yes, `{ outcome: "decline" }` for no, `{ outcome: "cancel" }` when dismissed, in the result's `structuredContent`; its text says the same in words.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- Once answered, the two buttons go: the answer note ("You confirmed." / "You declined.") is left, and takes focus when the button the person used was focused.
- It is not core's confirm gate: it answers the model, and runs nothing on the page. To gate a tool on the person's click, use [`requireConfirmation`](../../core/define-web-tool.md#options).
- `AskConfirmationInput` types the input above, for a test or a component of your own built on it.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
