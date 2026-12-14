---
description: "The composer's microphone button and the dictation model's download card, and micButtonProps for a button of your own."
---

# `MicButton`

The chat's microphone button for one [`useDictation`](./use-dictation.md): one accessible name ("Dictate") with
`aria-pressed` while it listens and its state's words as the tooltip, a level meter that moves with the voice (none under reduced motion), a failure in the page's language
with the button left usable, and the start and stop said once to assistive technology.

## Import

```ts
import { DictationDownload, MicButton, micButtonProps, useDictation } from "@webmcp-agents/chat";
import type { MicButtonProps } from "@webmcp-agents/chat";
```

## Example

```tsx
const dictation = useDictation({ transcriber, language: "en", value, setValue, inputRef });
const name = transcriber.label;

<MicButton dictation={dictation} language="en" name={name} />;
<DictationDownload dictation={dictation} name={name} />;

// a button of your own, worded by the chat's catalog (t from useAgentChat()):
const props = micButtonProps(dictation, t, t.locale, "en", name);
```

## Props

`<MicButton>`:

| Name | Type | Default | Description |
|---|---|---|---|
| `dictation` | `DictationControls` | — | Required. What `useDictation` returns. |
| `language` | `string` | — | Required. The dictation's language (BCP 47), named in the message when the transcriber lacks it. |
| `name` | `string` | the catalog's word for the model | The transcriber's name, for "Whisper base doesn't support Arabic". |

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

### `DictationDownload`

| Name | Type | Default | Description |
|---|---|---|---|
| `dictation` | `DictationControls` | — | Required. Its `download` drives the card. |
| `name` | `string` | the catalog's word for the model | The model's name in the offer. |

## Returns

`<MicButton>` renders the button (named `t("voice.mic.start")` in every state, `aria-pressed` while it listens or
finishes, `aria-busy` while it starts or finishes, `label` as its tooltip), its level element (`micLevel`, driven by the `--wa-chat-mic-level` property), the
failure message and a live region. `<DictationDownload>` renders the chat's download card while
`dictation.download.card` is set (the model's name and size, Download, Cancel, Retry after a failure), else nothing.

`micButtonProps(dictation, t, locale, language, name?)` returns a `MicButtonProps`, every string worded with `t`.

## Notes

- Inside `<AgentChat>`, `components.MicButton` replaces the button; it gets `MicButtonProps` and `partProps`.
- Both components read the chat's context for words and parts; a chat of your own renders its own button from `micButtonProps`.
- A press while `stopping` does nothing: the last phrase is still being finalised.
- The download card fetches nothing until the person presses Download.
- `<AgentChat>` does not render the button while voice mode runs: one microphone at a time.

## See also

- [Voice input](../../more/voice-input.mdx)
- [`useDictation`](./use-dictation.md)
- [`ChatComponents`](./chat-components.md) (`MicButton`)
- [Chat parts](./chat-parts.md) (`mic`, `micButton`, `micLevel`, `micStatus`)
- [`<AgentChat>`](./agent-chat.md)
- [Voice helpers](./voice-helpers.md) (`useLevelMeter`, `LEVEL_PROPERTY`)
