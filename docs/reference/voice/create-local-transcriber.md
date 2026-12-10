---
description: "Dictation with a speech model on the person's device: Whisper, Moonshine or Voxtral Realtime in a worker, downloaded only after they agree, and the audio never leaves the device."
---

# `createLocalTranscriber`

A `Transcriber` that turns the person's speech into text with a model on their device. It runs transformers.js in a
Web Worker, WebGPU first and the CPU when there is no GPU, and cuts phrases with the Silero voice detector in the same
worker. Audio and text never leave the device: the only requests are for the model's files, from Hugging Face, after
the person agreed in the chat's download card. Pass it to [`<AgentChat transcriber>`](../chat/agent-chat.md).

## Import

```ts
import { createLocalTranscriber, DEFAULT_TRANSCRIBER_MODEL, LOCAL_TRANSCRIBER_MODELS, transcriberModel } from "@webmcp-agents/voice/local";
import type { LocalTranscriberModel, LocalTranscriberModelInfo, LocalTranscriberOptions } from "@webmcp-agents/voice/local";
import { TRANSCRIBER_CACHE_CHECK_MS } from "@webmcp-agents/voice/local";
import type { TranscriberRuntime } from "@webmcp-agents/voice/local";
```

`@huggingface/transformers` is an optional peer: install it beside the package
(`pnpm add @webmcp-agents/voice @huggingface/transformers`). It is loaded only inside the transcriber's worker.

## Example

Whisper base, the default:

```tsx
<AgentChat agent={shopper} transcriber={createLocalTranscriber()} />
```

Let the person pick between two sizes in the chat (their pick is remembered per browser):

```ts
const transcriber = createLocalTranscriber({ models: ["whisper-base", "whisper-small"] });
```

Vite apps add `optimizeDeps: { exclude: ["@webmcp-agents/voice", "@huggingface/transformers"] }` and
`worker: { format: "es" }`, as for `@webmcp-agents/local-agent`.

## Options

`createLocalTranscriber(options?)`:

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `LocalTranscriberModel` | `"whisper-base"` | The model to start with, by name. The only way to select `"moonshine-tiny-ar"`. |
| `models` | `LocalTranscriberModel[]` | just `model` | The models the person may pick from in the chat, each with its size and whether it is already on the device. `"voxtral-realtime"` is left out where there is no WebGPU. |
| `worker` | `Worker \| () => Worker` | the package's worker | The model worker, when your bundler cannot follow `new URL("./transcriber.worker.js", import.meta.url)`. |
| `label` | `string` | the selected model's name | Shown when the chat names the transcriber. |

## Returns

A [`Transcriber`](../chat/voice-types.md) plus `model`, the selected model's name. What the chat reads from it:

| Member | Behaviour |
|---|---|
| `status()` | `needs-download` with `bytes` until the model is in the browser's cache (with a note when there is no WebGPU); `downloading` with `progress` after the person's click; `loading` while a cached model is read; `ready`; `unavailable` with `code` `voice_needs_webgpu` (Voxtral without WebGPU), `voice_language_unsupported` (the chat's language is not the model's) or `voice_unavailable` (no workers, or under 8 GB of memory for Voxtral); `error` when it failed to load. |
| `prepare(signal?)` | Loads the model: the download, from the person's click, or a read from the cache. Aborting cancels the download. |
| `models()` / `selectModel(id)` | The picker. Switching frees the old model first; it is refused while dictating. |
| `openMicrophone()` | [`openMicrophone`](./open-microphone.md), called by the chat inside the person's press. |
| `listen({ audio, language, signal })` | Final text phrase by phrase (Whisper, Moonshine), or text as it is heard and one final phrase (Voxtral). Aborting the signal transcribes the phrase in progress, then ends. |
| `dispose()` | Stops the worker and frees the model. Leaving the page (`pagehide`) does the same. |

### Models

| Name | Hugging Face repository | Languages | Download | License |
|---|---|---|---|---|
| `whisper-base` (default) | `onnx-community/whisper-base` | en, ar, es (and Whisper's others) | 77 MB | MIT |
| `whisper-small` | `onnx-community/whisper-small` | en, ar, es (and Whisper's others) | 249 MB | MIT |
| `moonshine-base` | `onnx-community/moonshine-base-ONNX` | en | 63 MB | MIT |
| `moonshine-tiny-ar` | `onnx-community/moonshine-tiny-ar-ONNX` | ar | 28 MB | Moonshine AI Community License |
| `voxtral-realtime` | `onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX` | en, ar, es, fr, pt, hi, de, nl, it, zh, ja, ko, ru | 2.84 GB | Apache-2.0 |

Files are stored once per browser (Cache API), and the browser is asked to keep them (`navigator.storage.persist()`).
`LOCAL_TRANSCRIBER_MODELS` holds this table; `transcriberModel(name)` reads one row. A row's `runtime`
(`TranscriberRuntime`) says how the model runs: `"asr-pipeline"` (transformers.js' speech-recognition pipeline:
Whisper, Moonshine) or `"voxtral"` (Voxtral's own model and processor classes).

### Moonshine tiny Arabic and its license

The Arabic Moonshine model is not under MIT. Its weights come under the Moonshine AI Community License: free for
non-commercial use, and for commercial use only below the revenue threshold the license sets; above it, a commercial
license from Moonshine AI is needed. Redistributing it requires keeping the license and its attribution to Moonshine AI.
Read the license on the [model's page](https://huggingface.co/onnx-community/moonshine-tiny-ar-ONNX) before you ship it.

That is why the package never picks it for you: no default, no automatic choice and no fallback selects it. It runs
only when your app names it as `model`; listing it in `models` only offers it to the person. Whisper base and small
recognise Arabic under MIT.

## Notes

- Whisper is told the language (the chat's, primary subtag), so a short phrase is not taken for another language.
- Voxtral Realtime streams: text appears while the person speaks, and the whole dictation is one phrase. It needs
  WebGPU and a device that reports 8 GB of memory.
- A phrase is cut at 30 seconds of continuous speech, Whisper's window.
- The "already on the device?" check gives up after `TRANSCRIBER_CACHE_CHECK_MS` (4000 ms) and counts the model as not
  cached, so it never holds the chat's status.
- A `worker` of your own is built from [`TranscriberEngine`](./transcriber-engine.md) and `createMessageHandler`.

## See also

- [`createBrowserTranscriber`](./create-browser-transcriber.md): the browser's own on-device recognition
- [`createCloudTranscriber`](./create-cloud-transcriber.md): a hosted model through your server
- [Voice input](../../more/voice-input.mdx)
