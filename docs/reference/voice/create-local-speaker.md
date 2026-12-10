---
description: "Read-aloud with a voice model on the person's device: Supertonic 3 for 31 languages, downloaded only after they agree, and the text never leaves the device."
---

# `createLocalSpeaker`

A `Speaker` that reads the agent's replies aloud with a model on the person's device. Supertonic 3 speaks every
language it supports (31, Arabic, English and Spanish among them), in a Web Worker on onnxruntime-web, WebGPU first
and the CPU when there is no GPU. The text never leaves the device: the only requests are for the model's files,
from Hugging Face, after the person agreed in the chat. Pass it to [`<AgentChat speaker>`](../chat/agent-chat.md).

## Import

```ts
import { createLocalSpeaker, LOCAL_SPEECH_MODELS, localSpeechModelFor, SUPERTONIC_VOICES } from "@webmcp-agents/voice/local";
import type { LocalSpeaker, LocalSpeakerOptions, LocalSpeechBackend, SupertonicVoice } from "@webmcp-agents/voice/local";
import { DEFAULT_SUPERTONIC_VOICE, SUPERTONIC_LANGUAGES, SUPERTONIC_REPO } from "@webmcp-agents/voice/local";
import type { LocalSpeechModelId, LocalSpeechModelInfo, LocalSpeechRequest } from "@webmcp-agents/voice/local";
import type { SupertonicDevice, SupertonicLanguage, WorkerLike } from "@webmcp-agents/voice/local";
```

`onnxruntime-web` is an optional peer: install it beside the package (`pnpm add @webmcp-agents/voice onnxruntime-web`).
It is loaded only inside the speaker's worker, on the first use.

## Example

The chat's language, the default voice:

```tsx
const speaker = createLocalSpeaker();
<AgentChat agent={shopper} speaker={speaker} />;
```

Always Arabic, with a male voice, whatever the page's locale:

```ts
const speaker = createLocalSpeaker({ language: "ar", voice: "M2" });
```

Vite apps add `optimizeDeps: { exclude: ["@webmcp-agents/voice", "onnxruntime-web"] }` and `worker: { format: "es" }`,
as for `@webmcp-agents/local-agent`.

## Options

`createLocalSpeaker(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `"auto" \| "supertonic-3"` | `"auto"` | `"auto"` picks the model that speaks the language. A model id uses that model, and is `unavailable` for a language it does not speak. |
| `voice` | `SupertonicVoice` | `"F2"` | One of Supertonic 3's ten voices, `F1`–`F5` and `M1`–`M5`. Any voice speaks any of its languages. |
| `language` | `string` | the chat's locale | The language to speak, whatever the chat's locale (BCP 47, matched on the primary subtag). |
| `steps` | `number` | `5` | Denoising steps per sentence: more is cleaner and slower. |
| `speed` | `number` | `1.05` | Speaking rate. |
| `lookahead` | `number` | `1` | Sentences synthesised ahead of the one playing. |
| `worker` | `WorkerLike \| () => WorkerLike` | the package's worker | The speaker's worker, when your bundler cannot follow `new URL("./speaker.worker.js", import.meta.url)`. |
| `backend` | `LocalSpeechBackend` | the worker | Where the model runs. Tests pass their own (`cached`, `load`, `synthesize`, `dispose`), so nothing is downloaded. |
| `id` | `string` | `"local-speaker"` | The id the chat knows it by. |
| `label` | `string` | the chat's words for an on-device voice | Shown when the chat names it. |

## Returns

A `LocalSpeaker`: the chat's [`Speaker`](../chat/voice-types.md) plus:

| Name | Description |
|---|---|
| `model` | The model for the current language (`"supertonic-3"`), or `undefined` when none speaks it. |
| `voice` | The voice it speaks with. |
| `dispose()` | Stop the worker and release the model; it loads again on the next use. |

What the chat reads from it:

| Member | Behaviour |
|---|---|
| `status()` | `needs-download` with `bytes` until the model is in the browser's cache; `downloading` with `progress` after the person's click; `ready` once it is on the device; `loading` while a cached model is read on the first `speak`; `unavailable` with `code: "speech_language"` for a language no model speaks; `error` when it failed to load. |
| `prepare(signal?)` | The download, from the person's click. Aborting it cancels and nothing half-downloaded is kept. |
| `speak({ text, language, signal })` | Speech sentence by sentence: the first sentence plays while the next is synthesised. Aborting the signal abandons synthesis at once. |
| `createPlayback()` | The gapless playback queue ([`createPlayback`](./create-playback.md)). |

### Languages and sizes

| Model | Languages | Download |
|---|---|---|
| Supertonic 3 (`Supertone/supertonic-3`) | ar, bg, cs, da, de, el, en, es, et, fi, fr, hi, hr, hu, id, it, ja, ko, lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi | 398.6 MB, once per browser (Cache API) |

`localSpeechModelFor(language)` gives the model `"auto"` would use, or `undefined`.

`LOCAL_SPEECH_MODELS` maps each `LocalSpeechModelId` (only `"supertonic-3"`) to a `LocalSpeechModelInfo`: `label`,
`brief`, `bytes` (the model and one voice), `languages`, `voices`, `defaultVoice` and `license`, what the chat's
download card and picker show. `SUPERTONIC_LANGUAGES` lists the 31 primary subtags above (`SupertonicLanguage` is one
of them), `SUPERTONIC_REPO` is the Hugging Face repository the browser fetches from, and `DEFAULT_SUPERTONIC_VOICE`
is `"F2"`.

## Notes

- Supertonic 3's weights come under OpenRAIL-M, and its upstream repository is archived. A site that ships it must
  honour the license's use restrictions: say that the speech is synthetic, and never use it to impersonate a person.
  See [Read aloud](../../more/read-aloud.mdx).
- Kokoro is not offered: its only browser phonemizer is a build of eSpeak NG (GPL-3.0) and speaks English only.
- Markdown is not read out: emphasis markers, link targets, code blocks and bullets are dropped before synthesis.
- A sentence longer than 300 characters (120 in Korean and Japanese) is cut at a clause break.
- A `backend` of your own synthesises a `LocalSpeechRequest` per sentence (`model`, `text`, `language`, `voice`,
  `steps`, `speed`), and its `load` answers the `SupertonicDevice` the model opened on: `"webgpu"` or `"wasm"`.
- `WorkerLike` is what the `worker` option needs of a `Worker`: `postMessage`, `addEventListener` for `message` and
  `error`, and `terminate`.

## See also

- [`createCloudSpeaker`](./create-cloud-speaker.md): a hosted voice through your server
- [`speakSentences`](./speak-sentences.md): the streaming contract both speakers keep
- [Voice types](../chat/voice-types.md): `Speaker`, `SpeechChunk`, `SpeechPlayback`
