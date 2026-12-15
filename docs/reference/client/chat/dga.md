---
description: "The DGA Platforms Code preset: a light and a dark chat theme from @platformscode/core 0.0.53, its own entry of the package."
---

# `dga`

Returns the chat theme of the Saudi Digital Government Authority's "Platforms Code" design system, one per color
scheme, for `<AgentChat theme>` or as the base of [`extendChatTheme`](./extend-chat-theme.md).

## Import

```ts
import { dga } from "@webmcp-agents/client/themes/dga";
```

`@webmcp-agents/client/themes/dga` is its own entry: the main entry never imports it, so an app that does not use the
preset ships none of its values. The entry also exports the type `DgaThemeOptions` and DGA's scales as constants
(`SA_GREEN`, `NEUTRAL`, `RED`, `GREEN`, `BLUE`, `YELLOW`, `BASE`, `SPACING`, `RADIUS`, `SHADOW`, `CONTROL_HEIGHT`,
`FOCUS`, `TYPE`, `MOTION`, `DARK_READABLE`), for an app that builds on the same palette.

## Example

<include meta='title="chat.tsx"'>/_examples/chat/theme-dga.tsx</include>

Built on with `extendChatTheme`:

<include meta='title="theme.ts"'>/_examples/chat/theme-dga-extend.ts</include>

## Options

`dga(options?)`.

| Name | Type | Default | Description |
|---|---|---|---|
| `font` | `boolean` | `true` | Sets the font keys (family, sizes, line heights, weights) to DGA's type: IBM Plex Sans Arabic at 14 px on a 20 px line. Your app loads the font. `false` leaves every font key out, so the chat keeps the page's font or its default. |

## Returns

`{ light: ChatTheme; dark: ChatTheme }`, new objects on every call. Both schemes set the same keys:

| Group | Keys |
|---|---|
| `color` | `bg`, `fg`, `muted`, `soft`, `line`, `accent`, `accentInk`, `danger`, `success`, `warning`, `inputBg`, `inputLine`, `focusRing`, `errorBg`, `micActive`, `micLevel`, `readAloudActive`, `voiceActive`, `voiceSpeaking`, `voiceEnd`, `voiceEndInk`; every state: `primary*`, `neutral*`, `subtle*`, `outline*`, `danger*` (`Ink`, `Hover`, `Pressed`, `Selected`), `disabledBg`, `disabledInk`, `disabledInkSubtle`, `disabledLine`, `inputLineHover`, `inputLineFocus`, `inputLineError`, `inputLineReadonly`, `inputUnderline`, `link`, `linkHover`, `linkPressed`, `focusRingGap` |
| `radius` | `control` 4px, `card` and `bubble` 8px, `panel` 16px, `pill` and `launcher` 9999px, `composer` 4px, `send` 4px |
| `space` | `xxs` 2px, `xs` 4px, `sm` 6px, `md` 8px, `lg` 12px, `xl` 16px, `xxl` 20px, `pad` 12px, `padBubble` 8px 12px, `gap` 24px |
| `size` | `controlSm` 24px, `controlMd` 32px, `controlLg` 40px, `target` 24px, `control` 32px, `icon` 32px, `button` 40px, `inputMinHeight` 40px, `border` 1px, `focusRing` 2px, `focusRingGap` 1px, `focusOffset` 1px, `inputUnderline` 2px |
| `shadow` | `control` (DGA `xs`), `card` (`md`), `panel` (`2xl`) |
| `motion` | `durationUnderline` 0.2s, `ease` ease-in-out (DGA's field underline) |
| `font` (unless `font: false`) | `family`, `size` 14px, `sizeSmall` and `sizeXSmall` 12px, `sizeTitle` and `sizeInput` 16px, `lineHeight` 20px, `lineHeightTight` 1.5, `weight` 500, `weightStrong` 600 |

The colors of each scheme are in the table on [The DGA theme](../../../more/chat-theme-dga.mdx).

## Notes

- Source: `@platformscode/core` 0.0.53 (MIT), `dist/core/core.css` and the button, text input, text area, link and
  chip component styles, read on 2026-12-13. The package is not a dependency.
- The focus ring has a 1 px gap between the control and the ring, as DGA's official drawing shows; the package's CSS
  draws the ring on the control's edge.
- In dark, `danger` and the links take lighter steps of DGA's red and green (`DARK_READABLE`): the package's dark
  values read below 4.5:1 on its dark panel. Destructive buttons then carry dark text.
- In light, DGA's link hover and press (`#54c08a`, `#88d8ad`, below 4.5:1 on white) are replaced by the next darker SA
  greens that pass, `#166a45` and `#14573a`: readability wins over the literal value.
- The package's neutral button does not change color when hovered in light (`#f3f4f6` at rest and hovered); the preset
  keeps that.
- DGA's site documents light mode only; dark comes from the package.
- `quoteHighlight` and `font.mono` are not set: DGA has no counterpart.

## See also

- [The DGA theme](../../../more/chat-theme-dga.mdx)
- [`extendChatTheme`](./extend-chat-theme.md)
- [`ChatTheme`](./chat-theme.md)
- [Theme the chat](../../../more/chat-theming.mdx)
