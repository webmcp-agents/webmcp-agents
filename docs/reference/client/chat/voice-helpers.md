---
description: "The small helpers dictation, read-aloud and voice mode share (the selected model, reduced motion, the download flow's shape), and the five helper hooks their results now carry."
---

# Voice helpers

The pieces [`useDictation`](./use-dictation.md), [`useReadAloud`](./use-read-aloud.md) and
[`useVoiceMode`](./use-voice-mode.md) are built on, for any `VoiceResource` (a transcriber, a speaker, a voice
engine): the selected model, reduced motion, the consent and download flow's shape. What the five helper hooks returned
(`status`, `models`, `download`, the language, the level meter) is part of what those three hooks return now.

Reference tier: a building block. `@webmcp-agents/client/chat` exports it for code that builds its own layer on the library; most apps
never import it.

> `useVoiceStatus`, `useVoiceModels`, `useVoiceLanguage`, `useVoicePrepare` and `useLevelMeter` are gone: read
> `status`, `models`, `language` and `download` from the hook's result, and put its `meterRef` on the level element
> ([Migration](../../../more/migration.mdx#voice-helper-hooks)).

## Import

```ts
import { prefersReducedMotion, selectedModel } from "@webmcp-agents/client/chat";
import type { VoiceDownloadStatus, VoicePrepare, VoiceReadiness } from "@webmcp-agents/client/chat";
```

## Example

A download card of your own, from the `download` a voice hook returns, and the level from its `meterRef`:

```tsx
const dictation = useDictation({ chat, value, setValue, inputRef });
const { card, bytes, start, cancel } = dictation.download;

{card && <YourCard status={card} bytes={bytes} name={dictation.name} onDownload={start} onCancel={cancel} />}
<span ref={dictation.meterRef} />; // --wa-chat-mic-level, 0–1, while it listens
const model = selectedModel(dictation.transcriber)?.label; // "Whisper base"
```

## Options

The arguments of the helpers.

| Name | Type | Default | Description |
|---|---|---|---|
| `resource` | `VoiceResource \| undefined` | required | `selectedModel`: the transcriber, speaker or engine. `undefined` is allowed (no resource: no model). |

## Returns

| Name | Type | Description |
|---|---|---|
| `selectedModel(resource)` | `ModelChoice \| undefined` | The `models()` entry with `selected`, for a name in a message ("Whisper base"). |
| `prefersReducedMotion()` | `boolean` | The person asked for reduced motion. |

### `VoicePrepare`

| Name | Type | Description |
|---|---|---|
| `status` | `AdapterStatus \| undefined` | The resource's status now. |
| `card` | `VoiceDownloadStatus \| null` | What the download card shows now (`needs-download`, `downloading`, `loading` or `error`), or `null` for no card. |
| `bytes` | `number \| undefined` | The download's size, kept from `needs-download`, so progress reads "38 MB of 77 MB". |
| `ensure()` | `() => VoiceReadiness` | Call it in the person's press. `"ready"`: go on in the same gesture. `"loading"`: on the device or already downloading, go on once `whenReady()` resolves. `"offered"`: the card is shown, wait for the person. `"unavailable"`: `status` says why. |
| `whenReady()` | `() => Promise<void>` | Resolves once the resource is ready; rejects on failure or cancel. |
| `start()` | `() => void` | The card's Download or Retry: starts the resource's `prepare()`. |
| `cancel()` | `() => void` | The card's Cancel: aborts the download and hides the card. |

## Notes

- A language is matched on its primary subtag (`"es-ES"` is `"es"`), and a resource whose `languages` is `"any"`
  or not set handles every language.
- Nothing is downloaded until the person agrees in the card; a model already on the device loads without asking.
- A `meterRef` writes `--wa-chat-mic-level` (0–1), the custom property the chat's CSS reads. It never moves under reduced
  motion: the property stays unset and the state shows without a moving meter.
- A hook's `download` aborts a download in flight when the resource changes or the component unmounts.

## See also

- [Voice input](../../../more/voice-input.mdx)
- [Read aloud](../../../more/read-aloud.mdx)
- [Voice mode](../../../more/voice-mode.mdx)
- [Voice types](../voice-types.md) (`VoiceResource`, `AdapterStatus`, `ModelChoice`)
- [`useDictation`](./use-dictation.md), [`useReadAloud`](./use-read-aloud.md), [`useVoiceMode`](./use-voice-mode.md)
- [Chat error codes](./chat-error-codes.md)
