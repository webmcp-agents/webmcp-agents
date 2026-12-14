---
description: "The composer's microphone button with its own download card for the dictation model, and micButtonProps for a button of your own."
---

# `MicButton`

The chat's microphone button for one [`useDictation`](./use-dictation.md): one accessible name ("Dictate") with
`aria-pressed` while it listens and its state's words as the tooltip, a level meter that moves with the voice (none under reduced motion), a failure in the page's language
with the button left usable, and the start and stop said once to assistive technology. When a press offers the
model's download, its card follows the button.

## Import

```ts
import { MicButton, micButtonProps, useDictation } from "@webmcp-agents/chat";
import type { MicButtonProps } from "@webmcp-agents/chat";
```

## Example

`<MicButton dictation={dictation} />` in a message box of your own ([`useDictation`](./use-dictation.md)'s example).
A button of your own takes its words from `micButtonProps`:

<include meta='title="components/my-mic-button.tsx"'>/_examples/shared/reference/chat/mic-button-props.tsx</include>

## Props

`<MicButton>`:

| Name | Type | Default | Description |
|---|---|---|---|
| `dictation` | `DictationControls` | required | What `useDictation` returns: the state, the language and the model's name come from it. |
| `language` | `string` | `dictation.language` | The spoken language (BCP 47), named in the message when the transcriber lacks it. |
| `name` | `string` | `dictation.name` | The transcriber's name, for "Whisper base doesn't support Arabic" and the download card. |
| `downloadCard` | `boolean` | `true` | Show the model's download card right after the button when a press offers it, in the chat's language and naming the model. `false` where the card is placed elsewhere (`<AgentChat>` shows it above the message box). |

### `MicButtonProps`

What the built-in button renders from, and what `components.MicButton` gets (with `PartProps`):

| Name | Type | Default | Description |
|---|---|---|---|
| `state` | `DictationState` | — | `idle`, `preparing`, `listening` or `stopping`. |
| `toggle()` | `() => void` | — | The press: start when idle (the microphone is opened in this gesture), stop otherwise. |
| `level()` | `() => number` | — | The input level now, 0–1. Poll it once per frame while `listening`; skip it under reduced motion. |
| `label` | `string` | — | The button's accessible name for its state ("Dictate", "Stop dictating"…), in the page's language. |
| `unavailable` | `boolean` | — | The transcriber cannot run here (a language it lacks, no WebGPU, an endpoint not set up): render `aria-disabled`. |
| `hint` | `string` | — | The button's tooltip: `label`, or why dictation cannot run here when `unavailable` ("Voice isn't set up on this site."), so a disabled button explains itself. |
| `message` | `string \| null` | — | Why the last press failed (blocked, no microphone, the reason it is unavailable), or `null`. Show it with `role="alert"`. |
| `announcement` | `string` | — | "Listening…", "Stopped listening." or "Dictation discarded.", once each, for a polite live region. |

### `micButtonProps` options

`micButtonProps(dictation, options)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `t` | `Translate` | required | The chat's translate function (`useAgentChat().t`): the words and their language. |
| `locale` | `string` | `t.locale` | The page's language, for naming another one ("Arabic"). |
| `language` | `string` | `dictation.language` | The spoken language, for "doesn't support Arabic". |
| `name` | `string` | `dictation.name` | The transcriber's name, for "Whisper base doesn't support Arabic". |

The positional form `micButtonProps(dictation, t, locale, language, name)` still works. Deprecated: it warns once in
development; pass one options object ([Migration](../../more/migration.mdx#voice-props-helpers)).

### `DictationDownload`

Deprecated: `MicButton` shows its own download card. `<DictationDownload dictation name? />` still renders the card
and warns once in development ([Migration](../../more/migration.mdx#voice-download-cards)).

## Returns

`<MicButton>` renders the button (named `t("voice.mic.start")` in every state, `aria-pressed` while it listens or
finishes, `aria-busy` while it starts or finishes, `label` as its tooltip), its level element (`micLevel`, driven by the `--wa-chat-mic-level` property), the
failure message and a live region, then, with `downloadCard`, the chat's download card while `dictation.download.card`
is set (the model's name and size, Download, Cancel, Retry after a failure).

`micButtonProps(dictation, options)` returns a `MicButtonProps`, every string worded with `t`.

## Notes

- Inside `<AgentChat>`, `components.MicButton` replaces the button; it gets `MicButtonProps` and `partProps`.
- `MicButton` reads the chat's context for words and parts (English outside `<AgentChat>`); a button of your own takes its words from `micButtonProps`.
- A press while `stopping` does nothing: the last phrase is still being finalised.
- The download card fetches nothing until the person presses Download.
- `<AgentChat>` does not render the button while voice mode runs: one microphone at a time.

## See also

- [Voice input](../../more/voice-input.mdx)
- [`useDictation`](./use-dictation.md)
- [`ChatComponents`](./chat-components.md) (`MicButton`)
- [Chat parts](./chat-parts.md) (`mic`, `micButton`, `micLevel`, `micStatus`)
- [`<AgentChat>`](./agent-chat.md)
- [Voice helpers](./voice-helpers.md) (`LEVEL_PROPERTY`)
