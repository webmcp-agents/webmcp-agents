---
description: "Define a component the model can show in the chat: a tool name, a description, an input schema and a render function; the person's answer is the call's result."
---

# `defineChatComponent`

Defines a component the model can show in `<AgentChat>`'s thread. Add it to the chat's [`ui`](./agent-chat.md#props)
next to, or instead of, the [built-in catalog](./chat-ui-catalog.md). The chat offers it to the model as a tool with
your `id`, `description` and `inputSchema`; when the model calls it, the chat checks the input and renders your
component in the thread. A component that asks waits for the person: `answer` ends the call, and the model reads the
answer as the tool's result.

## Import

```ts
import { defineChatComponent } from "@webmcp-agents/chat/ui";
import type {
  ChatAnswer, ChatAnswerOutcome, ChatCatalog, ChatComponent, ChatComponentConfig, ChatComponentProps,
  ChatComponentResult, ChatComponentState, ChatInputCheck, ChatJsonSchema, ChatUICall,
  StandardSchemaResult, StandardSchemaV1,
} from "@webmcp-agents/chat/ui";
import type {
  ChatAnswer, ChatAnswerOutcome, ChatCatalog, ChatComponent, ChatComponentConfig, ChatComponentProps,
  ChatComponentResult, ChatComponentState, ChatInputCheck, ChatJsonSchema, ChatUICall,
  StandardSchemaResult, StandardSchemaV1,
} from "@webmcp-agents/chat";
```

## Example

<include meta='title="chat.tsx"'>/_examples/chat/ui-custom.tsx</include>

## Options

`defineChatComponent<Input, Value>(config)`. `config` is a `ChatComponentConfig`:

| Name | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | required | The tool name the model calls: 1–128 letters, digits, `_`, `.` or `-`. Start what waits for the person with `ask_`, what only shows with `show_`. A page tool with the same name wins, and the component is not offered. |
| `description` | `string` | required | What the model reads: what it shows, when to use it, what comes back. |
| `inputSchema` | `ChatJsonSchema` | required | The input as JSON Schema, an object at the top. The chat checks the subset it knows (`type`, `properties`, `required`, `enum`, `minLength`/`maxLength`, `minimum`/`maximum`, `minItems`/`maxItems`, `pattern`, `items`); keys not declared are dropped. A property named or formatted `password` is refused. |
| `asks` | `boolean \| (input) => boolean` | `false` | Whether a call waits for the person. `true`: it waits until `answer`; `false`: it answers `{ outcome: "shown" }` at once. A function decides per call (a card that has actions). |
| `validate` | `StandardSchemaV1` | — | A [Standard Schema](https://standardschema.dev) (Zod, Valibot, ArkType) run after the JSON Schema check, for rules it cannot say. A failure answers `Error [invalid_input]` with its message. |
| `render` | `(props: ChatComponentProps) => ReactNode` | required | Renders one call. Props: `id` (the call's, stable), `input` (checked), `state` (`waiting`, `answered`, `dismissed`, `shown`), `result` once it ended, and `answer(outcome, value?)`. |

## Returns

A `ChatComponent`: the config with `asks(input)`, `check(input)` and `parse(input)` filled in. Throws when the `id`
is not a valid tool name, the schema's top is not an object, or `render` is missing.

The shapes around it: `check` and `parse` return a `ChatInputCheck` (`{ ok: true, value }` or `{ ok: false, error }`);
`ChatComponentState` adds `pending` (called, not yet waiting: controls inert) to the states above; `answer` is a
`ChatAnswer` taking a `ChatAnswerOutcome` (`accept`, `decline`, `cancel`); `result` is a `ChatComponentResult`
(`{ outcome, value?, values?, truncated? }`, `outcome` also `shown`); `ChatCatalog` is a list of components;
`ChatUICall` is one call as a chat renders it (`ChatComponentProps` plus `component`, `name` and `asks`);
`StandardSchemaV1` and its `StandardSchemaResult` are the [Standard Schema](https://standardschema.dev) shapes `validate` takes.

## Notes

- `answer("accept", value)`: a plain object goes to the model as `values`, anything else as `value`;
  `answer("decline")` and `answer("cancel")` carry nothing. Only the first answer counts, and only while `waiting`.
  The answer is capped at 8 KB; past that the model gets `truncated: true` and a shortened text.
- A waiting component never locks the chat: a message sent, Stop, a restore or a reload dismisses it (`cancel`), and
  the model never waits on it with a timer.
- Render text only: never pass the model's strings to `dangerouslySetInnerHTML`, and use a URL only through
  `safeUrl(url)` (https or same-origin, no credentials). Put `data-answer="<value>"` on a control that answers, so
  [`user.answer`](../testing/user.md) finds it in tests.
- Read your strings from the chat's catalog when it has them (`ui.submit`, `ui.skip`…), or take them as input.
- The main entry re-exports these types type-only, so a chat that only types a call (`ChatUICall` from `toolPhase(part).ui`) never imports `/ui`'s components.

## See also

- [Show UI in the chat](../../more/chat-ui-components.mdx)
- [The UI catalog](./chat-ui-catalog.md)
- [`<AgentChat>`](./agent-chat.md)
