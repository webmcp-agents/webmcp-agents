---
description: "Dictation with the browser's own speech recognition, on the device only: no model to ship, and never the browser's cloud recognition."
---

# `createBrowserTranscriber`

A `Transcriber` on the browser's built-in `SpeechRecognition`, run on the device only. It sets `processLocally` before
recognition starts, so the browser never sends the audio to its own cloud service; where the browser cannot recognise a
language on the device, the transcriber is `unavailable` instead of falling back. Nothing is downloaded from your site.
Pass it to [`<AgentChat transcriber>`](../chat/agent-chat.md).

## Import

```ts
import { createBrowserTranscriber } from "@webmcp-agents/voice";
import type { BrowserTranscriberOptions, RecognitionAvailability, SpeechRecognitionClass } from "@webmcp-agents/voice";
import type { SpeechRecognitionLike } from "@webmcp-agents/voice";
```

## Example

```tsx
<AgentChat agent={shopper} transcriber={createBrowserTranscriber()} />
```

## Options

`createBrowserTranscriber(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `recognition` | `SpeechRecognitionClass` | the page's `SpeechRecognition` (or `webkitSpeechRecognition`) | The recognition class; tests pass a stand-in. |
| `partials` | `boolean` | `true` | Show text while the person speaks (interim results), replaced by the final text. |
| `label` | `string` | `"On-device recognition"` | Shown when the chat names it. |

## Returns

A [`Transcriber`](../chat/voice-types.md) that records the microphone itself (`listensItself`):

| Member | Behaviour |
|---|---|
| `status()` | Before the person's first press, feature detection only: `ready` where `SpeechRecognition.available` exists (the engine is not called), `unavailable` where it does not. From the first press on, `SpeechRecognition.available({ langs, processLocally: true })` for the chat's language, asked once and kept: `ready` (`available`), `needs-download` (`downloadable`, a language pack), `downloading`; `unavailable` with `code: "voice_language_unsupported"` when the browser has no on-device pack for it, or `code: "voice_unavailable"` when it has no on-device recognition at all. |
| `prepare(signal?)` | `SpeechRecognition.install()` for the language pack, from the person's click. |
| `listen({ language, signal })` | Continuous recognition; text as it is heard and final text per phrase. Aborting the signal stops it, and the last words are kept. |

The chat still opens the microphone in the person's press, so the permission prompt comes from that press, and
releases it on every way out.

## Notes

- Nothing calls into the speech engine when the chat mounts: some headless Chromium builds (Playwright's default
  `chrome-headless-shell`) crash the page on `SpeechRecognition.available`. The first press of the microphone asks; a
  language pack the browser must fetch then shows the download card, and nothing is installed until the person agrees.
- On-device recognition is new: Chrome 139 and later. Chrome has no Arabic pack: Arabic is `unavailable` there.
- The language is asked for as the chat's tag, then the region the browser's packs use (`es` → `es-ES`, `en` →
  `en-US`).
- A blocked microphone is `microphone_blocked`, a missing one `microphone_missing`.
- `SpeechRecognitionLike` is the recognition instance a stand-in `recognition` class constructs, typed locally
  because `processLocally` is newer than TypeScript's DOM types.

## See also

- [`createLocalTranscriber`](./create-local-transcriber.md): a model you choose, on the device
- [`createCloudTranscriber`](./create-cloud-transcriber.md)
- [Voice input](../../more/voice-input.mdx)
