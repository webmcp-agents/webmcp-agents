---
description: "Ask the person to pick one option, or several, from a list in the chat."
---

# `ask_choice`

Ask the person to pick one option, or several, from a list in the chat. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `ask_choice`,
and the chat renders it in the thread. It waits for the person's answer, with no time limit; a message sent meanwhile, Stop or a reload dismisses it.

## Import

```ts
import { askChoice } from "@webmcp-agents/client/ui";
import type { AskChoiceInput, AskChoiceValue, ChoiceOption } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[askChoice]} />
```

The model calls it with:

```json
{ "question": "Which shipping?", "options": [{ "id": "standard", "label": "Standard (3 days)" }, { "id": "express", "label": "Express (1 day)" }] }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `question` | `string` (1–300) | required | The question, the group's name. |
| `options` | `{ id, label, description? }[]` (1–20) | required | `id` is what the answer carries; `label` what the person reads; `description` a line under it. |
| `multiple` | `boolean` | `false` | Checkboxes instead of radio buttons. |
| `submitLabel` | `string` (1–40) | the catalog's `ui.submit` | The submit button. |

## Answer

`{ outcome: "accept", value: "express" }`: the picked id, or for `multiple` the ids in the order shown. `cancel` when dismissed. Submitting with nothing picked shows `ui.pickOne` and does not answer.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- One answer is a radio group named by the question: one tab stop, the arrow keys move between options and pick, Enter on Submit answers. Several answers are a checkbox group (each checkbox a stop, Space toggles). Both are the chat's own controls, so a theme styles them.
- Submitting with nothing picked announces the error and moves focus to the first option, which the error describes.
- Once answered, the options stay, disabled, with the picked ones checked, and the answer note under them takes focus.
- `AskChoiceInput` types the input above, `ChoiceOption` one of its `options`, and `AskChoiceValue` (`string | string[]`) the answer's `value`.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
