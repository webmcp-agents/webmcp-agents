---
description: "An adapter's name in the page's language: built-in adapters are worded from the catalog, any other shows its own label."
---

# `adapterLabel`

Returns an adapter's name as the switcher shows it: a built-in adapter that describes itself (`labelParts`) is worded
from the catalog (`adapter.server`, `adapter.serverNamed`, `adapter.onDevice`); any other adapter, or one given an
explicit `label`, shows its `label`. Use it in a switcher or menu of your own.

Reference tier: a building block. `@webmcp-agents/client/chat` exports it for code that builds its own layer on the library; most apps never import it.

## Import

```ts
import { adapterLabel } from "@webmcp-agents/client/chat";
```

## Example

```tsx
const { adapters, t } = useAgentChat({ messages: es, locale: "es" });

adapters.map((a) => <option key={a.id}>{adapterLabel(a, t)}</option>);
// "Claude (nube)", …
```

## Options

`adapterLabel(adapter, t)`.

| Name | Type | Default | Description |
|---|---|---|---|
| `adapter` | `AgentAdapter` | required | The adapter. |
| `t` | `Translate` | required | The translate function ([`createTranslator`](./create-translator.md), or `useAgentChat().t`). |

## Returns

`string`: the worded name.

## See also

- [Adapter types](../adapter-types.md), `labelParts`
- [`ChatMessages`](./chat-messages.md), `adapter`
