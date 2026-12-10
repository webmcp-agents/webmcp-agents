---
description: "Dictation for a message box of your own: the microphone opened in the person's press, text at the caret, Escape to discard, the download offer, and what to announce."
---

# `useDictation`

What [`<AgentChat transcriber>`](./agent-chat.md) runs on, for a message box of your own: it opens the microphone
only in the person's press, writes the recognised words at the caret (partial text replaced by the final text), stops
on the same press again, discards on Escape, and releases the microphone every way out. It drives any `Transcriber`.

## Import

```ts
import { createDictationDraft, useDictation } from "@webmcp-agents/chat";
import type {
  DictationAnnouncement,
  DictationControls,
  DictationDraft,
  DictationState,
  DraftState,
  UseDictationOptions,
} from "@webmcp-agents/chat";
```

## Example

```tsx
// transcriber: createLocalTranscriber() from @webmcp-agents/voice, created once outside the component
const [value, setValue] = useState("");
const inputRef = useRef<HTMLTextAreaElement>(null);
const dictation = useDictation({ transcriber, language: "en", value, setValue, inputRef, open });

<textarea ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} />;
<button type="button" onClick={dictation.toggle} aria-pressed={dictation.state === "listening"}>
  Dictate
</button>;
// render dictation.download.card as a download offer, and dictation.announcement in a polite live region
```

## Options

`useDictation(options)` takes a `UseDictationOptions`.

| Name | Type | Default | Description |
|---|---|---|---|
| `transcriber` | `Transcriber \| undefined` | — | Required (may be `undefined`). The app's transcriber. Without one, or without `openMicrophone`, dictation is not offered (`available: false`). |
| `language` | `string` | — | Required. The language to recognise (BCP 47). `<AgentChat>` passes `voiceLanguage`, else its locale. |
| `value` | `string` | — | Required. The message box's value. |
| `setValue` | `(value: string) => void` | — | Required. Sets the message box's value: the hook writes the dictated text through it. |
| `inputRef` | `RefObject<HTMLTextAreaElement \| null>` | — | Required. The message box, for the caret (text goes where it is, replacing a selection) and the focus after a stop. |
| `open` | `boolean` | `true` | Whether the chat is open. Turning `false` stops dictation and keeps the text. |
| `deviceId` | `string` | the system's default input | The microphone the person picked. |

## Returns

A `DictationControls`, what [`MicButton`](./mic-button.md) and a replacement for it are given:

| Name | Type | Description |
|---|---|---|
| `available` | `boolean` | Dictation is offered: a transcriber that can open the microphone. |
| `state` | `DictationState` | `idle`, `preparing` (the microphone, a model loading), `listening`, or `stopping` (the last words). |
| `level()` | `() => number` | The input level now, 0–1; 0 when not listening. Poll it once per frame for a meter ([`useLevelMeter`](./voice-helpers.md)). |
| `toggle()` | `() => void` | The button's press: start when idle, stop otherwise. Call it from the click itself: the permission prompt needs the press. |
| `stop()` | `() => void` | Stop and keep the text; the phrase in progress is finalised. |
| `discard()` | `() => void` | Stop and put the box back as it was before this dictation (what Escape does). |
| `error` | `ChatErrorCode \| null` | The last failure as a catalog code (microphone blocked or missing, `voice_language_unsupported`, an endpoint not set up), or `null`. |
| `status` | `AdapterStatus \| undefined` | The transcriber's status (unavailable with a reason, a download to offer…). |
| `languageSupported` | `boolean` | The transcriber's `languages` cover `language`. |
| `download` | `VoicePrepare` | The download offer and its progress ([`useVoicePrepare`](./voice-helpers.md)); render it with [`DictationDownload`](./mic-button.md). |
| `announcement` | `{ kind: DictationAnnouncement; id: number } \| null` | The latest thing to say once: `started`, `stopped` (text kept) or `discarded` (Escape). `id` changes with each one, so the same words can be said twice. |

### `createDictationDraft`

`createDictationDraft(value, start = value.length, end = start)` returns a `DictationDraft`: one dictation's edits to
a box whose value is `value` and whose selection is `start`…`end`. The hook uses it; it is pure, for a box that is not
a `<textarea>`.

| Name | Type | Description |
|---|---|---|
| `apply(chunk, current)` | `(chunk: TranscriptChunk, current: string) => DraftState` | Apply one chunk to the box as it is now. A partial chunk replaces the phrase's previous partial text; a final one settles it. If the person typed since, the draft keeps their edit and goes on from the end of the dictated text. |
| `restore(current)` | `(current: string) => DraftState` | What the box held before this dictation (Escape). If the person edited the box since, their text is kept as is. |
| `touched` | `boolean` | Anything was dictated yet. |

A `DraftState` is `{ value: string; caret: number }`: the box's new value and where the caret goes.

## Notes

- The microphone is asked for only inside `toggle()`, never on mount.
- A model not on the device is offered first (`download.card`): nothing is fetched until the person agrees, then they press again.
- A model already on the device loads without asking (`state` stays `preparing` meanwhile).
- A language the transcriber lacks fails the press with `voice_language_unsupported`; the microphone is not opened.
- Escape while dictating discards; closing the chat stops; unmounting or a new transcriber releases the microphone.
- In `<AgentChat>`, starting voice mode stops dictation (the words so far stay) and hides the microphone until it ends.
- The transcriber comes from your app: `@webmcp-agents/chat` never imports `@webmcp-agents/voice`.

## See also

- [Voice input](../../more/voice-input.mdx)
- [`MicButton`](./mic-button.md)
- [`<AgentChat>`](./agent-chat.md) (`transcriber`, `voiceLanguage`)
- [Voice helpers](./voice-helpers.md)
- [Voice types](./voice-types.md) (`Transcriber`, `TranscriptChunk`)
- [`createLocalTranscriber`](../voice/create-local-transcriber.md), [`createBrowserTranscriber`](../voice/create-browser-transcriber.md), [`createCloudTranscriber`](../voice/create-cloud-transcriber.md)
