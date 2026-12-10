---
description: "useVoicePrepare, useVoiceStatus, useLevelMeter and the other small helpers dictation, read-aloud and voice mode share, for a voice control of your own."
---

# Voice helpers

The pieces [`useDictation`](./use-dictation.md), [`useReadAloud`](./use-read-aloud.md) and
[`useVoiceMode`](./use-voice-mode.md) are built on, for any `VoiceResource` (a transcriber, a speaker, a voice
engine): its status and models, the language it serves, the consent and download flow, the level meter, and error codes.

## Import

```ts
import { languageName, LEVEL_PROPERTY, prefersReducedMotion, primaryLanguage, READY, selectedModel, supportsLanguage } from "@webmcp-agents/chat";
import { useLevelMeter, useVoiceLanguage, useVoiceModels, useVoicePrepare, useVoiceStatus, voiceErrorCode } from "@webmcp-agents/chat";
import type { VoiceDownloadStatus, VoicePrepare, VoiceReadiness } from "@webmcp-agents/chat";
```

## Example

```tsx
useVoiceLanguage(speaker, "en");
const status = useVoiceStatus(speaker);
const prep = useVoicePrepare(speaker);

function onPress() {
  if (prep.ensure() === "offered") return; // the card asks; nothing is fetched
}
// {prep.card && <YourCard status={prep.card} bytes={prep.bytes} onDownload={prep.start} onCancel={prep.cancel} />}
const meter = useRef<HTMLSpanElement>(null);
useLevelMeter(meter, dictation.level, dictation.state === "listening");
```

## Options

The arguments of the helpers.

| Name | Type | Default | Description |
|---|---|---|---|
| `resource` | `VoiceResource \| undefined` | — | `useVoicePrepare`, `useVoiceStatus`, `useVoiceModels`, `useVoiceLanguage`, `selectedModel`: the transcriber, speaker or engine. `undefined` is allowed (no resource: no status, no models). |
| `language` | `string` | — | `useVoiceLanguage`: the language the resource serves (BCP 47), passed to its `setLanguage` once mounted and on every change. |
| `ref` | `RefObject<HTMLElement \| null>` | — | `useLevelMeter`: the element whose `--wa-chat-mic-level` is set. |
| `level` | `(() => number) \| undefined` | — | `useLevelMeter`: the level to poll, 0–1 (a controls object's `level`). |
| `on` | `boolean` | — | `useLevelMeter`: poll only while true (listening). |
| `tag` | `string` | — | `primaryLanguage`, `supportsLanguage`, `languageName`: a BCP 47 tag such as `"es-ES"`. |
| `languages` | `VoiceLanguages \| undefined` | `"any"` | `supportsLanguage`: what a resource handles, a list of tags or `"any"`. |
| `locale` | `string` | — | `languageName`: the page's language, for the name's own language. |
| `err` | `unknown` | — | `voiceErrorCode`: a caught failure. |
| `fallback` | `ChatErrorCode` | `"voice_failed"` | `voiceErrorCode`: the code for an error without a known one. |

## Returns

| Name | Type | Description |
|---|---|---|
| `useVoicePrepare(resource)` | `VoicePrepare` | The consent and download flow for one control (below). |
| `useVoiceStatus(resource)` | `AdapterStatus \| undefined` | The status now, re-rendered on every change the resource reports; `READY` for a resource without `status()`; `undefined` without a resource. |
| `useVoiceModels(resource)` | `readonly ModelChoice[]` | The model list, the same array while its content is unchanged; empty when it has none. |
| `useVoiceLanguage(resource, language)` | `void` | Tells the resource its language; its availability may change with it. |
| `selectedModel(resource)` | `ModelChoice \| undefined` | The `models()` entry with `selected`, for a name in a message ("Whisper base"). |
| `primaryLanguage(tag)` | `string` | The primary subtag, lower case: `"es-ES"` → `"es"`. |
| `supportsLanguage(languages, tag)` | `boolean` | `languages` covers `tag`, matched on the primary subtag; `"any"` or `undefined` covers all. |
| `languageName(tag, locale)` | `string` | The language's name in `locale` (`"ar"` on an English page → "Arabic"); the tag where `Intl.DisplayNames` is missing. |
| `voiceErrorCode(err, fallback?)` | `ChatErrorCode \| null` | The catalog code a voice failure carries, else `fallback`; `null` for an abort, which is not a failure. |
| `useLevelMeter(ref, level, on)` | `void` | Writes `level()` to `ref`'s `--wa-chat-mic-level` once per frame while `on`; clears it when `on` turns false and on unmount. |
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

### Also exported

- `READY`: the frozen `{ state: "ready" }` status of a resource without `status()`, one object so React sees no change.
- `LEVEL_PROPERTY`: `"--wa-chat-mic-level"`, the custom property the meter writes (0–1) and the chat's CSS reads.

## Notes

- Nothing is downloaded until the person agrees in the card; a model already on the device loads without asking.
- `useLevelMeter` never runs under reduced motion: the property stays unset and the state shows without a moving meter.
- `useVoicePrepare` aborts a download in flight when the resource changes or the component unmounts.

## See also

- [Voice input](../../more/voice-input.mdx)
- [Read aloud](../../more/read-aloud.mdx)
- [Voice mode](../../more/voice-mode.mdx)
- [Voice types](./voice-types.md) (`VoiceResource`, `AdapterStatus`, `ModelChoice`)
- [`useDictation`](./use-dictation.md), [`useReadAloud`](./use-read-aloud.md), [`useVoiceMode`](./use-voice-mode.md)
- [Chat error codes](./chat-error-codes.md)
