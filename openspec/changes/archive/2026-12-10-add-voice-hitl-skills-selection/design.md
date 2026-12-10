# Design

Motivation and scope: see `proposal.md`. Requirements: see `specs/`. This file records how, and why this way.

## Context

### Where things are wired today (v0.6.0, `1de0481`)

- **Messages.** `AgentPart` is `text | reasoning | tool` (`packages/chat/src/types.ts`). The server's request
  schema is a `z.discriminatedUnion` over exactly those three (`server/validate.ts`), with `LIMITS` in `shared.ts`
  (1 MB body, 160 messages, 40 parts, 8,000 characters of text, 48 tools). `toolOutput` is a non-loose object of
  `content` and `isError`, so `structuredContent` is stripped on the way in.
- **Sending.** `Composer` holds a string; `AgentChat.send(text)` → `session.send(text)` → the reducer's `send`
  action. Nothing else can ride on a message.
- **The run.** One model step per request (`toToolLoopAgentSettings`, `stopWhen: stepCountIs(1)`); server tools have
  no `execute`. `run-agent.ts` `callTool` runs a page tool through `callModelContextTool`, or a `delegate_to_<id>`
  call as a nested run on the same adapter. That second branch is the precedent for tools the chat answers itself.
- **The wire.** `adapter/wire.ts` reads `text-delta`, `reasoning-*`, `tool-input-available`, `tool-input-error`,
  `start`, `finish`, `message-metadata` and `error`. It ignores `tool-output-available` and `data-*`.
- **The confirm gate.** `packages/core/src/confirm.ts` `waitForConfirmation` resolves only in a window-capture
  `click` listener when `e.isTrusted` and the target is inside the tool's control. It gives up after
  `CONFIRM_TIMEOUT_MS` (10 s) with `needs_user`, and when the person moves on (a trusted pointerdown elsewhere, a
  wheel, a touchmove, a scroll key), except for input inside `[data-web-agents-ui]`. It emits
  `{ type: "park", tool, prompt }`; `waitingForUser` and a paused declarative form emit the same event without a
  gate behind it. The chat's `ToolCallCard` shows the prompt and "Show me".
- **Agents and the prompt.** `defineWebAgent` is isomorphic data; the browser sends only the agent's id.
  `buildSystemPrompt(base, path, instructions, delegation)` is the only place text reaches the model's instructions,
  and page-supplied text never goes there.
- **On-device models.** `packages/local-agent/src/providers/transformers` (worker, protocol, engine) on
  `@huggingface/transformers ^4.3.2`, with `ModelRegistry.is_pipeline_cached`, the `needs-download` /
  `downloading` / `loading` statuses and a tsdown plugin that rewrites the worker URL.
- **Provider SDKs.** Only `packages/chat/src/server/**` may import `@ai-sdk/*` (Biome `noRestrictedImports`);
  `server/models.ts` holds `PROVIDERS` and `maskProviderKeys`. `scripts/check-build.mjs` fails the build if
  `dist/index.js` or `dist/agent.js` mentions a provider SDK.
- **No audio, skill, selection or catalog code exists** anywhere in `packages/`, `examples/` or `registry/`.

### Facts the change relies on (checked 2026-12-10)

| Fact | Source |
| --- | --- |
| `ai@7.0.163` (installed) exports `transcribe`, `generateSpeech`, `experimental_streamTranscribe`, `experimental_streamSpeech`, `experimental_getRealtimeToolDefinitions` and `Experimental_AbstractRealtimeSession`. The stable alias `streamTranscription` arrives in 7.0.187; the experimental name is kept. | `node_modules/ai/dist/index.d.ts`, `docs/03-ai-sdk-core/36-realtime.mdx`, [CHANGELOG](https://github.com/vercel/ai/blob/main/packages/ai/CHANGELOG.md) |
| Realtime: the server mints a token with `<provider>.experimental_realtime.getToken({ model, sessionConfig })`, where `sessionConfig.tools` carries the session's tool definitions; the browser's session calls `onToolCall` and answers with `addToolOutput`. Providers: OpenAI, Google, xAI, AI Gateway. | `docs/03-ai-sdk-core/36-realtime.mdx`, `docs/07-reference/02-ai-sdk-ui/05-use-realtime.mdx` |
| ElevenLabs Agents: a client tool's definition must exist on the platform; `clientTools` at session start carries handlers only. Tools can be created and attached over REST (`POST /v1/convai/tools`, `PATCH /v1/convai/agents/{id}`). A private agent needs a conversation token from `GET /v1/convai/conversation/token`. | [client tools](https://elevenlabs.io/docs/agents-platform/customization/tools/client-tools), [tools API](https://elevenlabs.io/docs/eleven-agents/api-reference/tools/create) |
| transformers.js 4.3: Whisper and Moonshine run through `pipeline("automatic-speech-recognition")` (Moonshine needs ≥ 4.3.0); Voxtral Realtime needs `VoxtralRealtimeForConditionalGeneration` + `VoxtralRealtimeProcessor` and streams from an iterable of features. Supertonic 3 has no transformers.js port. | [ASR pipeline source](https://github.com/huggingface/transformers.js/blob/main/packages/transformers/src/pipelines/automatic-speech-recognition.js), [Voxtral Arabic card](https://huggingface.co/onnx-community/Voxtral-Mini-4B-Realtime-Arabic-ONNX) |
| Licenses: Whisper MIT; Moonshine English MIT; **Moonshine Arabic: Moonshine AI Community License (non-commercial; commercial use only under USD 1M revenue, with registration and attribution)**; Voxtral Realtime Apache-2.0; Kokoro Apache-2.0; **Supertonic 3: OpenRAIL-M** (use restrictions must be passed on; synthetic speech must be disclosed as such). | [Moonshine LICENSE](https://github.com/moonshine-ai/moonshine/blob/main/LICENSE), [Supertonic 3 LICENSE](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE) |
| `SpeechRecognition.processLocally`: Chrome and Edge 139+ desktop, Firefox 160 desktop; not Safari, not Chrome Android. Chrome has no Arabic on-device pack (Spanish is `es-ES`); Firefox 160 lists `ar` and `es`. | MDN compatibility data, [Chromium `components/soda/constants.h`](https://github.com/chromium/chromium/blob/main/components/soda/constants.h) |
| Supertonic 3: four ONNX files, about 398 MB at fp32, 31 languages including Arabic, ten voices; the upstream repo is archived. Kokoro-82M ONNX: 86 MB at q8f16, English and Spanish among its languages, no Arabic. | [Supertone/supertonic-3](https://huggingface.co/Supertone/supertonic-3), [Kokoro ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) |
| ElevenLabs UI is MIT. `voice-button`, `live-waveform`, `waveform` and `bar-visualizer` import no Radix; `mic-selector` has one `asChild`; `speech-input` depends on `use-scribe`; `conversation-bar` on `@elevenlabs/react`. | [elevenlabs/ui](https://github.com/elevenlabs/ui) (sources read) |

## Goals / Non-Goals

**Goals:**

- One set of message, composer and tool-answering changes that all five features build on.
- Keep the confirm gate's guarantee and add no function that confirms.
- Every heavy thing optional: no model code, worker, catalog component or provider SDK reaches a page that did not
  import it; no weight is downloaded before the person agrees.
- Voice contracts small enough that a new model or provider is one factory.
- Each task group leaves `pnpm check` green and lands its own tests and docs.

**Non-Goals:**

- Everything in the proposal's "Out of scope" table.
- Skills in hosted realtime sessions and on ElevenLabs Agents. Their model runs outside the chat handler; only the
  cascade engine, which runs the normal chat request, gets skills.
- Provider-direct streaming transcription (a browser socket to the provider with a short-lived token). Hosted
  dictation goes phrase by phrase through the app's endpoint in this release (D30).
- Changing a declarative form's pause. It has no gate in `confirm.ts`; its card keeps the prompt only.

## Decisions

### Groundwork

#### D1. One new part kind, `quote`; everything else reuses `tool`

`AgentPart` gains `{ type: "quote"; text: string; shortened?: true; source?: { path: string } }`, on user messages
only. Catalog calls and skill loads are ordinary `tool` parts. `ToolCallState` gains `"awaiting-answer"` (a catalog
component waiting for the person), so the card for it never shows Confirm / Decline.

*Why:* a second mechanism (AI SDK data parts) would need a new wire path, a new server writer and a new renderer
for the same thing a tool part already carries: an id, an input, a state and an output the model reads.
*Alternative:* `data-*` parts for the catalog. Rejected: no return channel to the model.

#### D2. `structuredContent` survives the request schema

`toolOutput` in `server/validate.ts` gains `structuredContent` (a record, at most 8 KB serialised). Catalog answers
are also written into the text content, so a model that only reads text loses nothing.

#### D3. Reserved tool names belong to the chat and the server

`load_skill` and `read_skill_file` (server), and the ids of the catalog the app passed (chat), are resolved before
page tools. A page tool with a reserved server name is dropped from the request with one development log; a page
tool that clashes with a catalog id wins over the component (R-UI-7), because the page's tool is the app's own.

#### D4. The AI SDK stays at `ai@^7.0.163`

It already has every export used here. The code imports `experimental_streamTranscribe` and
`experimental_streamSpeech` by those names (kept as aliases after 7.0.187). No `@ai-sdk/react`: the realtime engine
subclasses `Experimental_AbstractRealtimeSession` with its own state store, as the React hook does.

#### D5. New page with an old server

A v0.7 page that sends a `quote` part or an `awaiting-answer` state to a v0.6 server gets a 400, since the old
schema is a closed union. The chat packages are a fixed group and an app deploys its page and its endpoint
together, so this is documented in the release notes, not worked around.

### Human in the loop

#### D6. The chat confirms with a marker that core itself listens for

`waitForConfirmation`'s existing window-capture click listener gains a second accepted target: an element with
`data-web-agents-confirm="<tool id>"` or `data-web-agents-decline="<tool id>"` whose composed path passes through a
`[data-web-agents-ui]` host. The checks are `e.isTrusted`, `e.type === "click"`, the marker's value equals the
waiting tool, and the host attribute is on an ancestor. Core exports the two attribute names as constants and
nothing else.

*Why not an exported `confirm(event)`:* any trusted click on any chat button could be captured by page script and
passed in. With a marker, the only thing that confirms is the person clicking a control that says, in the DOM,
which tool it confirms.
*Why not AI SDK `toolApproval`:* page tools have no server `execute`, and approval would move from the page, where
the person is, to a round trip through the endpoint.

A confirm or decline click does not set `userClickedAt`, so the agent's next call is not mistaken for the person's.

#### D7. `park` says whether it can be confirmed

The gate's `park` event gains `confirm: true`. `waitingForUser` and a paused declarative form do not set it, so
their cards stay as they are (R-HITL-1).

#### D8. A shown confirmation waits 120 s, with no new function

When the 10 s timer fires, the gate looks for a visible confirm control for its tool inside library UI
(`[data-web-agents-ui] [data-web-agents-confirm="<tool>"]`, `checkVisibility()`). If one exists it keeps waiting,
up to `CONFIRM_SHOWN_TIMEOUT_MS` (120 s) from the start; otherwise it gives up as today. A closed panel renders no
card, so a closed chat keeps the 10 s rule.

*Alternative:* `holdConfirmation(tool)` called by the chat. Rejected: it is state the chat could forget to
release; the DOM already says whether the person can see the control.

#### D9. After a chat confirm the cursor presses the control; the control's handler does not run

The gate resolves; visuals play the press on the page control so the person sees where the action happened. No
click is dispatched. Decline rejects with
`WebToolError("cancelled", '"<tool>" was waiting for the user's confirmation; the user declined. Do not call it again unless they ask.')`.

#### D10. Custom UIs get props, not a callback

`ToolCallCard` renders the two buttons. `ChatComponents.ToolCard` and `useAgentChat()` expose `confirmProps` and
`declineProps` (the marker attribute plus an accessible name) for an `awaiting-confirmation` call with
`confirm: true`. `registry/default/agent-tool` spreads them on its own buttons and its header comment is
rewritten. The five docs pages that say only the page click confirms are rewritten in the same group.

### UI catalog

#### D11. A component is a definition plus a renderer

`defineChatComponent({ id, description, inputSchema, asks, render })`: `id`, `description` and `inputSchema` (JSON
Schema) are what the model sees; `asks` is `true`, `false` or a function of the input (a card asks only when it has
actions); `render` gets the validated input, the state and `answer(outcome, value?)`. The entry
`@webmcp-agents/chat/ui` exports the eight built-ins one by one and as `catalog`, so `ui={[askChoice, showCard]}`
ships two components. `AgentChat`, `useAgentChat` and `useAgentSession` take `ui`.

Built-in ids: `ask_confirmation`, `ask_choice`, `ask_form`, `show_list`, `show_card`, `show_table`,
`show_details`, `show_notice`. The prefix tells the model which calls wait for the person.

#### D12. The session answers catalog calls

In `run-agent.ts`, the catalog's descriptors are appended to the tools the request sends, after the page's and
before the agent's `tools` filter (R-UI-8). `callTool` routes a catalog id to a registry of pending answers: a
promise the component's `answer` resolves. No core call, no cursor, no 30 s page-tool timeout.

Result: `{ content: [{ type: "text", text }], structuredContent: { outcome, value? | values? } }` with `outcome` one
of `accept | decline | cancel` (asking) or `shown` (display). These are MCP elicitation's three actions, and the
outcomes WebMCP's pending `requestUserInput` proposal uses, so a later move to the platform primitive maps one to
one. Bad input answers through core's `toolError("invalid_input", …)`.

#### D13. Sending while a question waits

`session.send` with pending answers resolves each with `cancel`, lets the current run end without a further model
step, then starts the new run with the person's message. The history stays well formed (every tool call has a
result) and the model reads that its question was skipped. Stop does the same without a new run.

#### D14. Input is validated in the chat with the schema the model was given

Catalog schemas are a fixed, small subset (objects, strings, numbers, booleans, enums, arrays of those), so the
chat validates with a small checker of its own for that subset; no schema library enters the browser bundle.
Custom components may pass a Standard Schema validator beside `inputSchema` when they need more.

#### D15. Rendering rules

Text only (`Text`'s paragraph rule), no markdown, no HTML. URLs are parsed; only `http:`, `https:` and same-origin
paths are kept; external links get `target="_blank" rel="noopener noreferrer"`. `ask_form` field types are a
closed enum without `password`.

### Text selection

#### D16. Capture is a React-free module that runs only while enabled and open

`packages/chat/src/selection/`: listeners on `selectionchange`, `pointerup` and `keyup`, added when
`textSelection` is on and the panel is open, removed otherwise (R-SEL-1). It reads the selection with
`getComposedRanges` where available (shadow roots) and `getRangeAt(0)` otherwise, and the active field's
`selectionStart` / `selectionEnd` for plain text inputs and textareas.

Quotable text is the range's text nodes minus any whose ancestors match `isSensitiveControl`
(`@webmcp-agents/core/redact`, the selector the cursor uses to mask), `[data-web-agents-ui]`, or
`[data-agent-no-quote]`.

#### D17. The button lives in the chat's host, in the top layer

It is rendered by the chat inside a `[data-web-agents-ui]` element, so a click on it neither yields the cursor nor
cancels a waiting confirmation. `position: fixed` at the last client rect of the range (below it for
`pointerType: "touch"`, after 400 ms without a `selectionchange`), `popover="manual"` where supported.
`pointerdown` is `preventDefault`ed so the selection survives the press.

#### D18. The highlight is a CSS Custom Highlight

`CSS.highlights.set("wa-quote", new Highlight(...ranges))` while chips exist, styled by `::highlight(wa-quote)`.
The rule goes in an optional `chat-highlight.css` if Turbopack rejects it in `chat.css` (the `cursor-native.css`
precedent); the first task of the group settles which.

#### D19. Quotes ride on the send

`session.send(text, { quotes })`, the reducer's `send` action, `useAgentChat().sendMessage({ text, quotes })`, and
`ChatComponents.Composer` gain the quotes. Limits: `LIMITS.quotes = 8`, `LIMITS.quote = 2000`. The default shortcut
is Alt+Shift+Q (the devtools use Alt+Shift+A); `textSelection={{ shortcut: false }}` removes it.

#### D20. The server turns quotes into quoted data

When converting a user message, each quote becomes a block before the person's text:
`<quote page="/products/mug">…</quote>`, with `&`, `<` and `>` escaped in the text and the path. The system prompt
gains one sentence about quotes only when the conversation holds one, so conversations without quotes keep their
cached prefix. A `source.path` that is not a same-origin path is dropped (R-SEL-10).

### Skills

#### D21. Three sources, one shape

From `@webmcp-agents/chat/server`:

- `skillsFrom(dir)`: reads `<dir>/*/SKILL.md` and their files synchronously when called (Node `fs`), so an invalid
  skill throws while the handler is being created.
- `defineSkill({ name, description, content, files? })`: inline, for runtimes without a file system.
- `remoteSkill(url, { integrity?, revalidate? })` and `remoteSkills(origin)` (the well-known index).

`createChatHandler({ skills })` and `webAgentsChatDev({ skills })` take a list of them. Frontmatter is parsed with
the `yaml` package (server entry only): folded and quoted descriptions are common, and a hand parser would get them
wrong. `name` follows the format's rule (1 to 64 of `a-z 0-9 -`). `defineWebAgent({ skills: [names] })` is names
only, so the agent definition stays isomorphic.

Serverless note for the docs: a skills folder must be in the function bundle (Vercel `includeFiles`, Next.js
`outputFileTracingIncludes`), or the skills defined inline.

#### D22. `load_skill` runs on the server inside the request

The agent's tool set gains `load_skill({ name })` and `read_skill_file({ name, path })` with `execute`. `stopWhen`
becomes: stop after a step unless every tool call in it was a skill tool, bounded by `maxSteps`. So a load and the
reply that follows are one request (R-SKILL-3), and a step that mixes a skill call with a page call stops for the
browser as today.

*Alternative:* answer `load_skill` in the browser with a second request. Rejected: an extra round trip per load,
and the skill's text would have to pass through the browser.

#### D23. Skill text never crosses to the browser

The handler transforms its UI stream: a skill tool's `tool-output-available` chunk is replaced by a stub naming the
skill. `wire.ts` learns `tool-output-available` and records the call as done with that stub, never handing it to
`callTool`. On the next request the server rebuilds the real output from its registry before
`convertToModelMessages`; a skill that is gone becomes "no longer available" (R-SKILL-4). Effects: the browser
cannot alter skill text, requests stay small, and the model sees byte-identical tool results across requests.

#### D24. Remote skills: fetched once, checked, revalidated in the background

- `https:` only; redirects followed only within the same origin (at most three); 5 s timeout.
- Limits: `SKILL.md` ≤ 64 KB, 32 skills per handler.
- `integrity` is `sha256-<base64>` or hex; a mismatch leaves the skill out (R-SKILL-9). No `integrity` logs once:
  the URL, the digest just computed and the line to paste.
- Cache: in memory per server instance, single flight. `revalidate` defaults to one hour (minimum 60 s), sent with
  the origin's `ETag` / `Last-Modified`. A request never waits for a revalidation; it runs through the handler's
  existing `waitUntil` where the runtime has one. A failed first fetch is retried after 60 s.
- A remote skill is its `SKILL.md` only. `read_skill_file` on it answers that the skill has no files: relative
  files could not be pinned by one digest.

*Why runtime and not vendoring:* the user's decision (no CLI exists to do the vendoring). The pin gives the same
guarantee a lockfile would for the one file that matters.

#### D25. The listing

`buildSystemPrompt` gains a `skills` argument and writes, after the agent's instructions:
"Skills you can load with `load_skill` when a task needs them:" and one `- name: description` line each. Nothing
else from a skill is in the prompt until it is loaded. `allowed-tools` is parsed and ignored (R-SKILL-6).

### Voice

#### D26. A new package for the browser side; server handlers stay in chat

`@webmcp-agents/voice` entries:

| Entry | Exports | Optional peer |
| --- | --- | --- |
| `.` | `createBrowserTranscriber`, `createCloudTranscriber`, `createCloudSpeaker`, `createCascadeVoice` | none |
| `./local` | `createLocalTranscriber`, `createLocalSpeaker` (and their workers) | `@huggingface/transformers`, `onnxruntime-web` |
| `./realtime` | `createRealtimeVoice` | none (the app passes the provider's realtime model) |
| `./elevenlabs` | `createElevenLabsVoice` | `@elevenlabs/client` |

Chat owns the types (`Transcriber`, `Speaker`, `VoiceEngine`) and the UI; voice depends on chat and core. The
handlers `createTranscriptionHandler`, `createSpeechHandler`, `createRealtimeHandler` and
`createElevenLabsHandler` live in `packages/chat/src/server`, the one place allowed to import provider SDKs, and
reuse `PROVIDERS`, the key-missing messages and `maskProviderKeys`. `@webmcp-agents/vercel-api` wraps them with its
origin, rate-limit and budget guards.

*Alternative:* everything inside `@webmcp-agents/chat` as subpath entries. Rejected: transformers.js and
onnxruntime-web would become chat's peers, and the worker build plugin would have to be duplicated there.

#### D27. The contracts

```ts
interface Transcriber {
  readonly id: string;
  /** Languages it recognises (BCP 47 primary tags), or "any". */
  readonly languages: readonly string[] | "any";
  status?(): AdapterStatus;            // the same statuses as an adapter
  subscribe?(listener: () => void): () => void;
  prepare?(signal?: AbortSignal): Promise<void>;
  models?(): readonly ModelChoice[];
  selectModel?(id: string): Promise<void>;
  /** Text for `audio` (16 kHz mono) until `signal` aborts: partial, then final, per phrase. */
  listen(input: { audio: AsyncIterable<Float32Array>; language: string; signal: AbortSignal }):
    AsyncIterable<{ text: string; final: boolean }>;
}

interface Speaker {
  readonly id: string;
  readonly languages: readonly string[] | "any";
  status?(): AdapterStatus; subscribe?(listener: () => void): () => void;
  prepare?(signal?: AbortSignal): Promise<void>;
  /** Audio for `text` (whole, or sentences as they arrive), in order. */
  speak(input: { text: string | AsyncIterable<string>; language: string; signal: AbortSignal }):
    AsyncIterable<{ samples: Float32Array; sampleRate: number }>;
}

interface VoiceEngine {
  readonly id: string;
  status?(): AdapterStatus; subscribe?(listener: () => void): () => void;
  prepare?(signal?: AbortSignal): Promise<void>;
  /** One session. The chat gives it the microphone, the page's tools and where to write the transcript. */
  start(context: VoiceContext): VoiceSession;   // state, mute(), end(), events
}
```

Reusing `AdapterStatus` and `ModelChoice` means the existing `DownloadCard` and `ModelPicker` render the download
offer and the model list for speech with no new component.

#### D28. Audio in and out is one shared module in the voice package

Capture: `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`,
called only from the person's press, resampled to 16 kHz mono in an `AudioWorklet`, with an `AnalyserNode` for the
level meter. Playback: one `AudioContext` created in that same gesture (so autoplay rules are met, R-TTS-9), a queue
of buffers, `stop()` that drops the queue. Every exit path stops the tracks (R-STT-3).

#### D29. On-device transcription

One worker, following `local-agent`'s protocol and its tsdown worker-URL plugin.

| Name | Repo | Size | Languages | How | License |
| --- | --- | --- | --- | --- | --- |
| `whisper-base` (default) | `onnx-community/whisper-base` | 77 MB (q8) | en, ar, es | ASR pipeline | MIT |
| `whisper-small` | `onnx-community/whisper-small` | 249 MB (q8) | en, ar, es | ASR pipeline | MIT |
| `moonshine-base` | `onnx-community/moonshine-base-ONNX` | 63 MB (q8) | en | ASR pipeline | MIT |
| `moonshine-tiny-ar` | `onnx-community/moonshine-tiny-ar-ONNX` | 28 MB (q8) | ar | ASR pipeline | Moonshine Community (non-commercial terms) |
| `voxtral-realtime` | `onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX` | 2.84 GB (q4f16) | 13 incl. en, ar, es | model + processor classes, streaming features | Apache-2.0 |

WebGPU with a WASM fallback, except Voxtral (WebGPU only, R-STT-9). Phrases are cut by Silero VAD run through
transformers.js in the same worker (`onnx-community/silero-vad`), so there is no second VAD dependency. Whisper and
Moonshine transcribe each phrase when it ends; Voxtral emits partial text as audio arrives.

`moonshine-tiny-ar` is never a default and never chosen automatically; its reference page states the license terms
and the attribution they require (R-STT-9). Whisper is the default for Arabic.

#### D30. Hosted transcription and speech go through the app's endpoint, phrase by phrase

`createCloudTranscriber({ endpoint })` cuts phrases with the same VAD and POSTs each as 16 kHz WAV to
`createTranscriptionHandler({ model })`, which calls `transcribe`. `createCloudSpeaker({ endpoint })` POSTs a
sentence to `createSpeechHandler({ model, voice })`, which answers audio from `generateSpeech`. Limits: 60 s and
2 MB per phrase, 1,000 characters per sentence, the handler's `guard`, and the same body checks as the chat
endpoint.

`ProviderSpec` gains optional `transcription(model)`, `speech(model)` and `realtime` loaders; new specs
`elevenlabs` (`@ai-sdk/elevenlabs`, `ELEVENLABS_API_KEY`) and `deepgram` (`@ai-sdk/deepgram`, `DEEPGRAM_API_KEY`);
`openai`, `groq`, `google` and `mistral` gain the loaders their SDKs offer.

*Why not a streaming upload:* a request body stream is Chromium-only and serverless functions cannot hold a
WebSocket. Phrase-sized requests work on every runtime and every provider, and a phrase is what a dictating
person waits for anyway.

#### D31. The browser transcriber never leaves the device

`createBrowserTranscriber()` sets `processLocally = true`, asks `SpeechRecognition.available({ langs,
processLocally: true })`, maps "downloadable" to `needs-download` (the person's click calls `install()`), and
reports `unavailable` otherwise. It never constructs a recognition without `processLocally` (R-STT-6). Known gap,
stated in the docs: Chrome has no Arabic pack.

#### D32. On-device speech: Supertonic 3, chosen by language

`createLocalSpeaker({ model: "auto" })`: every language Supertonic 3 speaks (31, English, Spanish and Arabic among
them) → Supertonic 3 (`Supertone/supertonic-3`, 398 MB, one model for all) on `onnxruntime-web`, ported from
`tts-supertonic-demo` (`workers/tts-worker.ts`, `lib/tts/supertonic-runtime.ts`: the four-model pipeline, the Cache
API store, 300-character chunks (120 for Korean and Japanese), ten voices, WebGPU then WASM); any other language →
`unavailable`. It synthesises sentence by sentence, so audio starts after the first (R-TTS-4). Weights are fetched
from Hugging Face by the person's browser after they agree; the package redistributes none. `model` also takes
`"supertonic-3"` by name, so a later model is one more id with no API change.

*Kokoro dropped (spike, `notes/kokoro-spike.md`):* `onnx-community/Kokoro-82M-v1.0-ONNX` runs on transformers 4.3.2,
but its only browser phonemizer (`phonemizer`, used by `kokoro-js`) embeds an Emscripten build of GPL-3.0 eSpeak NG
and speaks English only, so it can be neither the default of an MIT package nor a Spanish voice.

The docs state Supertonic 3's OpenRAIL-M terms a deploying site must honour (disclose synthetic speech, no
impersonation) and that its upstream repository is archived.

#### D33. The cascade is the existing run with ears and a mouth

`createCascadeVoice({ transcriber, speaker })`: VAD end of speech → `transcriber.listen` → `session.send(text)`,
the same call typing makes → assistant text deltas split into sentences → `speaker.speak` → playback. It adds no
model loop, so instructions, the allowlist, skills, the catalog and the confirm gate behave as in a typed
conversation (R-VOICE-7).

Barge-in: speech detected during playback stops playback at once and ends the run at the next step boundary; a
tool in flight finishes first (R-VOICE-6). A `park` event makes the engine speak the catalog's "this needs your
click" line once (R-VOICE-5).

#### D34. Hosted realtime: the app passes the model, the endpoint passes the rules

`createRealtimeVoice({ model, endpoint })`: `model` is the provider's realtime model object, created in app code
(`openai.experimental_realtime("gpt-realtime")`), so the voice package imports no provider SDK. The browser POSTs
`{ agent: id, tools }` to `createRealtimeHandler({ model, agents, tools, voice })`, which validates the tools with
the chat request's schema, applies the allowlist, builds the instructions from its registry (`buildSystemPrompt`),
and answers `getToken({ model, sessionConfig: { instructions, tools, voice } })`.

Tool calls arrive in the browser and run through `callModelContextTool`; transcripts from both sides are written
into the session as messages (R-VOICE-3).

#### D35. Tools that appear after a session starts are reached through a bridge

A hosted session's tool list is fixed when it starts. Every hosted session therefore also gets two generic tools:
`page_tools()` (the page's current tools with their schemas) and `call_page_tool({ name, arguments })`. The
instructions tell the model to use the bridge for a tool it was not given, and after any navigation. For the AI SDK
engines the bridge covers only what changed; for ElevenLabs it is the whole mechanism (D36).

*Alternative:* update the session's tools on every `toolchange`. Rejected for this release: not every provider
supports it, and ElevenLabs does not at all.

#### D36. ElevenLabs Agents: the two bridge tools are set up once

A client tool must exist in the agent's configuration, so the page's tools cannot be registered per session.
`setupElevenLabsAgent({ agentId })` (server, run once from a script the docs give) creates the two bridge tools
over REST and attaches them to the agent, with `expects_response` and a 120 s response timeout to match D8.
`createElevenLabsHandler({ agentId })` answers a conversation token. `createElevenLabsVoice({ agentId, endpoint })`
starts the session over WebRTC with handlers for the two tools and writes transcripts into the session.

Its reference page says in its first paragraph what does not apply: the handler's model, instructions and skills
(R-VOICE-10).

#### D37. Hosted sessions are bounded

Defaults: 10 minutes per session, ended after 60 s without speech from either side; both are options on the engine,
and the endpoint caps what a page may ask for. The chat says why a session ended (R-VOICE-9).

*Found in review (`notes/apply/10-hosted-realtime.md`, section 9):* these bounds run in the page, so they hold for
an honest client only. No provider lets the mint bind a session's length: the token's lifetime bounds connecting,
not the session, and a script that mints a token and connects by itself runs up to the provider's own cap. The
server-side bounds are the endpoint's per-IP rate limit and daily budget, and `docs/security/limits.mdx` says so with
each provider's cap. Two provider facts follow from the same review: `@ai-sdk/xai` drops the session config when it
mints a client secret, so an `xai/` realtime id is reported as not enabled until that changes (the agent's
instructions would never reach the model); and `@ai-sdk/google` mints a token that can open more than one session
inside its connect window, which the docs state beside the advice to keep that window short.

#### D38. The chat's voice surface

`AgentChatProps` gains `transcriber`, `speaker` and `voice`. New replaceable components: `MicButton`, `ReadAloud`,
`VoiceControl`, `QuoteChip`, `QuoteButton`; new parts for each in `CHAT_PARTS`; strings under `voice.*`, `quote.*`,
`ui.*` and `tool.confirm` / `tool.decline` in `en`, `ar`, `es`. The level meter is a CSS-only bar driven by one
custom property, with no animation under reduced motion.

#### D39. Registry blocks are ElevenLabs UI on Base UI, driven by our contracts

New items: `agent-voice-button`, `agent-live-waveform`, `agent-waveform`, `agent-bar-visualizer`,
`agent-mic-selector` (its `asChild` becomes Base UI's `render`), `agent-speech-input` (driven by a `Transcriber`,
not `use-scribe`), `agent-conversation-bar` (driven by a `VoiceEngine`, not `@elevenlabs/react`), and `agent-ui`
(the catalog on `examples/ui` primitives). Each ported file keeps ElevenLabs UI's MIT notice. `framer-motion` is
replaced by CSS transitions. The copies in `examples/nextjs/components/web-agents` stay identical.

### Testing and docs

#### D40. Tests never need a device, a model or a key

`@webmcp-agents/testing` gains `mockTranscriber`, `mockSpeaker`, `mockVoice`, `user.confirmInChat`,
`user.declineInChat`, `user.answer`, `user.select`, a `toHaveQuote` matcher, and `mockSpeechServer` beside
`mockChatServer`. Unit and browser tests download no weights (the workers take an injected pipeline kit, as
`local-agent`'s do). e2e runs Chromium with `--use-fake-device-for-media-stream` and
`--use-fake-ui-for-media-stream`.

#### D41. Docs land with each group

Pages in `docs/more/`: `ask-the-person`, `chat-ui-components`, `text-selection`, `agent-skills`, `voice-input`,
`read-aloud`, `voice-mode`. `docs/security/`: `remote-skills`, with `limits` and `redaction` updated. One reference
page per new API under `docs/reference/chat/`, `docs/reference/core/` and the new `docs/reference/voice/`. New
option types go in `OPTION_TYPES` (`apps/docs/scripts/check-docs.mjs`). Code is real files in `docs/_examples/`.
The examples follow the docs: ecommerce shows confirm in chat, the catalog and selection; nextjs shows the voice
blocks and skills.

## Risks / Trade-offs

- [Kokoro on transformers.js 4.x: `kokoro-js` pins transformers ^3.5, and its phonemizer wraps espeak-ng, whose
  license needs checking] → Resolved by the spike (`notes/kokoro-spike.md`): no-go. The phonemizer embeds GPL-3.0
  eSpeak NG and speaks English only, so `auto` maps every language to Supertonic 3 (D32, R-TTS-5) and no Kokoro code
  ships. The cost is the download: about 398 MB for English and Spanish instead of 86 MB.
- [Supertonic 3 is unmaintained upstream and 398 MB] → It is one factory behind `Speaker`; the docs say so, and a
  replacement is a new factory with no API change.
- [`moonshine-tiny-ar` is not free for all commercial use] → Never a default; its terms are on its reference
  page; Whisper covers Arabic by default.
- [The AI SDK's realtime API is experimental and may change in a patch] → Only `packages/voice/src/realtime` and
  the one server handler touch it; the version range is pinned by a test that imports the names used.
- [A hosted model may ignore the bridge tools and call a stale tool] → The stale call answers `unavailable`, and
  the system prompt already says what to do with that code.
- [Echo: the agent hears itself and interrupts itself] → `echoCancellation` on capture, and a higher VAD threshold
  while audio plays. Known weak spot on some laptops; the docs recommend headphones for voice mode.
- [ElevenLabs holds a tool call open while a confirmation waits] → The bridge tool's response timeout is set to
  120 s in setup; past it the agent is told the person has not answered.
- [Remote skill cache is per server instance, so a cold serverless start fetches again] → One fetch per instance,
  off the request path after the first; `integrity` makes a changed file a visible failure, not a silent change.
- [An unpinned remote skill can change the agent's instructions without a deploy] → The server logs the digest to
  pin on first fetch, and the security page recommends pinning as the default.
- [`::highlight()` in `chat.css` may fail a Turbopack build] → Settled by the first task of the selection group;
  the fallback is a separate optional stylesheet.
- [The confirm marker could be copied onto another button inside library UI by page script] → Page script is the
  app's own code and can already call its own order API; the gate's promise is that the *agent* cannot confirm.
  The docs say so in those words.
- [Core's size budgets (visuals ≤ 10.55 KB, whole ≤ 18.6 KB)] → D6 to D8 add a branch and two constants to an
  existing listener; `pnpm --filter @webmcp-agents/core size` runs in that group. Outcome: the visuals entry is
  unchanged, the whole package grew 336 B (the markers, the click branch, the 120 s wait) and could not be trimmed
  without dropping R-HITL behaviour, so the whole-package budget is 18.95 KB (the user's decision, 2026-12-10).

## Migration Plan

- Additive: no codemod. A v0.6 app upgrades and sees one visible change, the Confirm and Decline buttons (R-CHAT-10).
- Deploy the page and the endpoint together (D5).
- Rollback is a version pin. The only stored data that changes shape is the `sessionStorage` conversation, which
  may now hold `quote` parts and the `awaiting-answer` state. Task 1.7 checks what v0.6.0 does with such a
  conversation; if it fails to restore, the release notes say that New chat (or closing the tab) clears it.

## Open Questions

- Whether the stable `streamTranscription` name should replace the experimental import once the workspace's `ai`
  floor passes 7.0.187. It changes no behaviour.
- Whether ElevenLabs forwards client tools to a custom LLM. If it does, a later change could put the chat handler
  behind an ElevenLabs agent and lift the limits in D36.
- The on-device Arabic error rate of Whisper base against Whisper small on real page vocabulary, which decides
  whether the docs recommend `whisper-small` for Arabic sites. It changes a sentence in the docs, not the code.
