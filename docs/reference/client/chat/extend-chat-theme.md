---
description: "Layers theme overrides over a base theme, group by group and key by key, per color scheme when the base has one."
---

# `extendChatTheme`

Returns a new theme: the base with each override laid over it, later ones winning. Use it to change a few values of a
preset or a shared brand theme without copying the rest, in both color schemes or in one.

## Import

```ts
import { extendChatTheme } from "@webmcp-agents/client/chat";
```

## Example

```ts theme.ts
import { defineChatTheme, extendChatTheme } from "@webmcp-agents/client/chat";

const brand = defineChatTheme({
  light: { color: { accent: "#0f62fe", bg: "#ffffff" } },
  dark: { color: { accent: "#78a9ff", bg: "#161616" } },
});

// both schemes: the override is not split by scheme
const rounder = extendChatTheme(brand, { radius: { panel: "20px" } });

// dark only
const night = extendChatTheme(brand, { dark: { color: { bg: "#000000" } } });
```

## Options

`extendChatTheme(base, ...overrides)`.

| Name | Type | Default | Description |
|---|---|---|---|
| `base` | `ChatThemeInput` | required | One theme, or `{ light, dark }`. |
| `overrides` | `ChatThemeInput[]` | none | Laid over `base` in order. Each is one theme (applies to both schemes) or `{ light, dark }` (each to its own). |

## Returns

A new `ChatThemeInput`. When no argument is split by scheme, one `ChatTheme`. When any is, `{ light, dark }`: a theme
given once is merged into both, a `light` or `dark` part into its own scheme only.

## Notes

- **Group by group, key by key.** `{ color: { accent } }` changes the accent and keeps every other color, every other
  group and the single keys (`z`, `zHandle`) of the base.
- A value that is `undefined` is skipped: it never clears the base's value.
- Pure: no argument is changed and nothing is read from the page, so it runs on the server and in a module scope.
- It does not check values. [`themeToCssVars`](./theme-to-css-vars.md) and `<AgentChat theme>` drop a key that is not
  a token and a value that is not one plain CSS value, as for any theme.

## See also

- [`ChatTheme`](./chat-theme.md), the keys, including the state tokens
- [`defineChatTheme`](./define-chat-theme.md)
- [Theme the chat](../../../more/chat-theming.mdx)
