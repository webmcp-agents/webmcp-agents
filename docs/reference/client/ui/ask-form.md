---
description: "Ask the person to fill a few fields in the chat: text, number, yes/no, a choice, a date, an email."
---

# `ask_form`

Ask the person to fill a few fields in the chat: text, number, yes/no, a choice, a date, an email. A built-in component of the [UI catalog](./chat-ui-catalog.md): the model calls it as a tool named `ask_form`,
and the chat renders it in the thread. It waits for the person's answer, with no time limit; a message sent meanwhile, Stop or a reload dismisses it.

## Import

Reference tier: a building block. `@webmcp-agents/client/ui` exports `FORM_FIELD_TYPES` and `formFieldDefault` for code that builds its own layer on the library; most apps never import it.

```ts
import { askForm, FORM_FIELD_TYPES, formFieldDefault } from "@webmcp-agents/client/ui";
import type { AskFormInput, AskFormValues, FormField } from "@webmcp-agents/client/ui";
```

## Example

```tsx
<AgentChat ui={[askForm]} />
```

The model calls it with:

```json
{ "title": "Delivery details", "fields": [{ "name": "date", "label": "Delivery date", "type": "date", "required": true }] }
```

## Input

What the model sends. Keys the schema does not declare are dropped; an input that does not match answers
`Error [invalid_input]` and nothing is shown.

| Name | Type | Default | Description |
|---|---|---|---|
| `title` | `string` (1–200) | required | What the form is for. |
| `description` | `string` (≤ 1000) | — | A line under the title. |
| `fields` | `FormField[]` (1–12) | required | Each `{ name, label, type, required?, options?, hint?, default? }`. `name` matches `[a-zA-Z][a-zA-Z0-9_]{0,63}` and is unique; `type` is one of `FORM_FIELD_TYPES`: `text`, `number`, `boolean`, `choice`, `date`, `email`; a `choice` field needs `options` (`{ id, label }[]`, 1–30). `default` is the starting value as text. |
| `submitLabel` | `string` (1–40) | the catalog's `ui.submit` | The submit button. |

## Answer

`{ outcome: "accept", values: { date: "2026-12-24", gift: true, qty: 2, note: null } }`: every field by name, a number as a number, a yes/no as a boolean, an empty optional field as `null`. `decline` from its Not now button, `cancel` when dismissed.

## Notes

- Everything the model writes is shown as text, never as markup, and laid out in its own direction (`dir="auto"`): an Arabic line in an English chat reads right to left.
- There is no password type, and no field is masked: never ask for a secret in the chat.
- Fields are the chat's own controls (a text box, a select for `choice`, a checkbox for `boolean`), so a theme styles them. A required field shows a `*` (its label says `ui.required` on hover; the field itself is `aria-required`).
- A required field left empty, a malformed email or number is marked invalid and shows its error under the field, linked with its hint (`aria-describedby`), and focus moves to the first one (a choice's button).
- An optional `choice` offers `ui.choose` first, to clear it. Once answered, the fields stay, disabled, showing what was sent.
- `AskFormInput` types the input above, `FormField` one of its `fields`, and `AskFormValues` the answer's `values`.
- `formFieldDefault(field)` is a field's `default` as its control holds it (a boolean for yes/no), or `undefined` when it does not fit the field (a choice not among the options, a malformed number, date or email): a default that does not fit is dropped, so what is sent is what was shown.

## See also

- [Show UI in the chat](../../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`defineChatComponent`](./define-chat-component.md)
- [`<AgentChat>`](../chat/agent-chat.md)
