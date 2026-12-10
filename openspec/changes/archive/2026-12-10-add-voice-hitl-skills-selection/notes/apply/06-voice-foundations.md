# Group 6: Voice foundations (handoff)

## 1. Tasks

- 6.1 done: the contracts in `packages/chat/src/types.ts` (section 3.1), reaching the main entry through the existing
  `export type * from "./types"`. Type test `packages/chat/test/voice-types.test.ts`.
- 6.2 done: `packages/voice` scaffold: four entries, one folder per feature with its own `index.ts`, stub folders for
  groups 7 to 11, tsdown (four entries + `*.worker.ts` entries by glob + the worker-URL plugin), tsconfig, vitest
  (`voice:node`, `voice:browser`), README, changeset fixed group, knip workspace.
- 6.3 done: the shared audio module `src/audio/` (capture, resampler, framer, level, worklet, playback, queue). Tests
  `test/resample.test.ts` (node) and `test/audio.browser.test.ts` (Chromium, synthetic oscillator stream).
- 6.4 done: `src/vad/` (detector, Silero runner over an injected kit, energy fallback). Test `test/vad.test.ts` with a
  recorded score track `test/fixtures/vad-two-phrases.json` (synthetic, see 5).
- 6.5 done: `mockTranscriber`, `mockSpeaker`, `mockVoice` in `packages/testing/src/chat/`, exported from
  `@webmcp-agents/testing/chat`. Kit test `packages/testing/test/voice-mocks.test.ts` (dictation text, recorded speech,
  a status change and a cancelled download, streamed sentences, stop mid-speech, a hosted turn, a cascade turn, mute
  and end, barge-in).
- 6.6 done: loaders, specs, messages, peers, env (section 3.6). Tests appended to `packages/chat/test/models.test.ts`.
  Exporting the voice resolvers from `@webmcp-agents/chat/server` is a pending edit (section 7): `server/index.ts` is
  not mine.
- 6.7 done: `docs/reference/voice/` (README with `slug: reference/voice`, `meta.ts`, `open-microphone.md`,
  `create-playback.md`, `voice-detector.md`), `docs/reference/chat/voice-types.md`, the voice section and rows in
  `docs/reference/chat/resolve-model.md`, three `OPTION_TYPES` rows in `apps/docs/scripts/check-docs.mjs`. Docs check
  and konsistent not run (deferred).
- 6.8 deferred (orchestrator).

Also applied group 2's pending edits 1 and 2 (in files I own): `confirm?: true` on the tool part of `AgentPart`, and
the `ConfirmControls`, `ConfirmProps`, `DeclineProps` type export in `packages/chat/src/index.ts`.

Run: `pnpm install` (lockfile updated), and the three typechecks, all green after those edits:
`pnpm --filter @webmcp-agents/voice typecheck`, `... chat typecheck`, `... testing typecheck`. No test was run.

## 2. Files

Created:
- `packages/voice/`: `package.json`, `README.md`, `tsconfig.json`, `tsdown.config.ts`, `vitest.config.ts`;
  `src/index.ts`, `src/entries/{local,realtime,elevenlabs}.ts`; `src/audio/{constants,queue,resample,worklet,capture,playback,index}.ts`;
  `src/vad/{model,silero,energy,detector,index}.ts`; stubs `src/{browser,cascade,bridge,realtime,elevenlabs}/index.ts`,
  `src/cloud/{transcriber,speaker}/index.ts`, `src/local/{transcriber,speaker}/index.ts`;
  `test/{resample,vad}.test.ts`, `test/audio.browser.test.ts`, `test/fixtures/vad-two-phrases.json`.
- `packages/chat/test/voice-types.test.ts`.
- `packages/testing/src/chat/{voice-shared,mock-transcriber,mock-speaker,mock-voice}.ts`,
  `packages/testing/test/voice-mocks.test.ts`.
- `docs/reference/voice/{README.md,meta.ts,open-microphone.md,create-playback.md,voice-detector.md}`,
  `docs/reference/chat/voice-types.md`.
- This note.

Changed: `packages/chat/src/types.ts`, `packages/chat/src/index.ts` (group 2's export only),
`packages/chat/src/model-ids.ts`, `packages/chat/src/server/models.ts`, `packages/chat/package.json`,
`packages/chat/test/models.test.ts`, `packages/testing/src/chat/index.ts`, `turbo.json`, `knip.json`,
`.changeset/config.json`, `pnpm-lock.yaml`, `examples/{ecommerce,flights,nextjs,playground}/.env.example`,
`docs/reference/chat/resolve-model.md`, `apps/docs/scripts/check-docs.mjs`.

## 3. Public surface (exact)

### 3.1 Contracts (`@webmcp-agents/chat`, type-only, from `src/types.ts`)

`ChatErrorCode` and `Translate` come from `customize/types`; `AdapterStatus`, `ModelChoice`, `ToolDescriptor`,
`ToolOutput`, `AgentMessage` are the existing adapter types; `WebAgent` is the existing agent type. Verbatim:

```ts
// ---------- voice: the contracts the speech features build on (D27) ----------
//
// Chat owns these types and the UI that drives them; `@webmcp-agents/voice` implements them (on-device models, the
// browser's recognition, the app's speech endpoints, hosted realtime sessions, ElevenLabs Agents). Reusing
// `AdapterStatus` and `ModelChoice` lets the chat's download card and model picker serve speech unchanged.

/**
 * The languages a transcriber, speaker or engine handles: BCP 47 primary subtags (`"en"`, `"ar"`, `"es"`), or `"any"`
 * when it takes whatever it is given. Matched on the primary subtag, so `"es"` covers `"es-ES"`.
 */
export type VoiceLanguages = readonly string[] | "any";

/**
 * What every voice piece shares with an adapter: availability, an opt-in download, an optional model list. All
 * optional: a piece without `status` is always ready.
 */
export interface VoiceResource {
  /** Stable id, e.g. `"local-transcriber"`, `"cloud-speaker"`, `"realtime"`. */
  readonly id: string;
  /** Shown when the chat names it (a picker, a download card). Default: the chat's own words for its kind. */
  readonly label?: string;
  /**
   * Current availability, the same states as an adapter's: `needs-download` (with `bytes`) asks the person before
   * anything is fetched, `downloading` and `loading` carry `progress`, `unavailable` carries a `reason` and a catalog
   * `code` (a language it cannot handle, no WebGPU, a missing package, an endpoint that is not set up). Returns the
   * same object until something changes (`useSyncExternalStore` compares by identity). Absent: always ready.
   */
  status?(): AdapterStatus;
  /** Called after every change `status()` or `models()` would report (a download progressing, a check finishing). */
  subscribe?(listener: () => void): () => void;
  /**
   * The heavy setup the person agreed to: a model download, a language pack install. Started only by their click;
   * aborting `signal` cancels it and the status returns to what it was. Resolves once `status()` is `ready`.
   */
  prepare?(signal?: AbortSignal): Promise<void>;
  /** The models the person can pick from, with sizes and whether each is on the device. Absent or one: no picker. */
  models?(): readonly ModelChoice[];
  /** Switch to one of `models()`; `status()` then reports what that model needs. Rejects while it is in use. */
  selectModel?(id: string): Promise<void>;
  /**
   * The language the chat speaks (its locale, or the language the app named). The chat calls it before reading
   * `status()` and `models()`, and again when the locale changes, because both can depend on it: an English-only model
   * is `unavailable` on an Arabic page, and an on-device speaker picks its voice (and its download size) by language.
   * Absent: the piece does not depend on the language until `listen` / `speak` / `start` hands it one.
   */
  setLanguage?(language: string): void;
}

/**
 * A failure a voice piece reports: thrown from `prepare`, `listen` or `speak`, or carried by `VoiceEnd`. `code` picks
 * the chat's text for it (in the page's language); `message` stays English for logs.
 */
export type VoiceError = Error & { code?: ChatErrorCode };

/** One piece of recognised text. */
export interface TranscriptChunk {
  /**
   * The current phrase's text so far (`final: false`, it replaces the previous partial text of the same phrase), or
   * its settled text (`final: true`, it replaces the partial text and closes the phrase; the next chunk starts a new
   * phrase). Never the whole dictation: one phrase at a time.
   */
  text: string;
  final: boolean;
}

/** What a transcriber listens to. */
export interface TranscriberListenInput {
  /**
   * The microphone, as 16 kHz mono frames of samples in -1…1 (`@webmcp-agents/voice`'s capture). Ends when the
   * capture ends. A transcriber with `listensItself` may ignore it.
   */
  audio: AsyncIterable<Float32Array>;
  /** The language to recognise (BCP 47, e.g. `"ar"`). A transcriber never recognises another one without saying so. */
  language: string;
  /**
   * Aborted when the person stops (the button again: finish the current phrase with a final chunk, then end) or
   * cancels (Escape, the chat closing). The iterable ends after it aborts; it never throws for the abort itself.
   */
  signal: AbortSignal;
}

/** Turns speech into text (dictation, and the cascade's ears). */
export interface Transcriber extends VoiceResource {
  /** The languages it recognises, or `"any"`. */
  readonly languages: VoiceLanguages;
  /**
   * The transcriber records the microphone itself (the browser's on-device `SpeechRecognition`) rather than reading
   * `audio`. The chat still captures for its level meter. Default false.
   */
  readonly listensItself?: boolean;
  /**
   * Opens the microphone for `listen`, from the person's press: `@webmcp-agents/voice`'s capture (echo cancellation,
   * noise suppression, 16 kHz mono frames, the level). The chat cannot import the voice package (it depends on the
   * chat), so the voice factories set this; a hand-written transcriber sets it to voice's `openMicrophone`. Rejects
   * with a `VoiceError` whose `code` says why (blocked, no microphone, not a secure page). Absent: the chat cannot
   * capture for it, and offers no dictation with it.
   */
  openMicrophone?(request?: MicrophoneRequest): Promise<MicrophoneCapture>;
  /**
   * Text for `audio` until `signal` aborts: per phrase, partial chunks (when the model has them), then one final
   * chunk. Throws a `VoiceError` for a failure that ends dictation (a phrase over the endpoint's limit: `code` says so,
   * after a final chunk for the text so far).
   */
  listen(input: TranscriberListenInput): AsyncIterable<TranscriptChunk>;
}

/** What the chat asks of the microphone. */
export interface MicrophoneRequest {
  /** The input the person picked. Default: the system's default microphone. */
  deviceId?: string;
  /** Aborting it stops the capture (the same as `stop()`). */
  signal?: AbortSignal;
}

/** The microphone, open. Whatever way it ends (`stop`, the signal, the track ending), its tracks are stopped. */
export interface MicrophoneCapture {
  /** 16 kHz mono frames of samples in -1…1, as they are captured. Ends when the capture stops. One reader. */
  readonly frames: AsyncIterable<Float32Array>;
  /** The input level now, 0–1, for the meter. */
  level(): number;
  /** Stop: the tracks end (the browser's recording indicator goes off) and `frames` ends. Idempotent. */
  stop(): void;
}

/** What a speaker says. */
export interface SpeakerSpeakInput {
  /**
   * The text: a whole message (read-aloud), or sentences as they arrive (the cascade, while the reply streams). Only
   * the words: the chat never passes tool cards, reasoning, quotes or error details.
   */
  text: string | AsyncIterable<string>;
  /** The language to speak (BCP 47). */
  language: string;
  /** Aborted to stop: synthesis is abandoned and the iterable ends without throwing. */
  signal: AbortSignal;
}

/** A piece of synthesised speech, in the order it plays. */
export interface SpeechChunk {
  /** Mono samples in -1…1. */
  samples: Float32Array;
  /** Their rate in Hz (24000 for most models). */
  sampleRate: number;
  /** The text these samples say (one sentence or chunk), when known: what was spoken before an interruption. */
  text?: string;
}

/** Turns text into speech (read-aloud, and the cascade's mouth). */
export interface Speaker extends VoiceResource {
  /** The languages it speaks, or `"any"`. */
  readonly languages: VoiceLanguages;
  /**
   * Audio for `text`, in order, sentence by sentence: the first chunk is yielded as soon as the first sentence is
   * synthesised, so playback starts before the rest is ready. Throws a `VoiceError` on failure (text over the
   * endpoint's limit, a voice that cannot speak `language`).
   */
  speak(input: SpeakerSpeakInput): AsyncIterable<SpeechChunk>;
  /**
   * The playback `speak`'s chunks go to: `@webmcp-agents/voice`'s queue on one `AudioContext`. Called in the person's
   * press, so the browser's autoplay rules are met. Set by the voice factories (a hand-written speaker sets it to
   * voice's `createPlayback`). Absent: the chat cannot play it, and offers no read-aloud with it.
   */
  createPlayback?(): SpeechPlayback;
}

/** Plays speech chunks in order, without gaps between them. */
export interface SpeechPlayback {
  /**
   * Queue `chunks` as they arrive and resolve when the last one has played, or at once when `signal` aborts or `stop()`
   * is called (what was not played is dropped). Never rejects for a stop.
   */
  play(chunks: AsyncIterable<SpeechChunk>, signal?: AbortSignal): Promise<void>;
  /** Stop now: the sound ends and the queue is dropped. The playback stays usable. */
  stop(): void;
  /** Whether audio is playing now. */
  playing(): boolean;
  /** Called when `playing()` changes. */
  subscribe(listener: () => void): () => void;
  /** Stop and release the audio context. The playback is unusable after. */
  close(): void;
}

/**
 * A tool call a voice session makes through the chat. `id`: the provider's call id when it has one (it becomes the
 * card's id); absent, the chat makes one.
 */
export interface VoiceToolCall {
  id?: string;
  name: string;
  input: unknown;
}

/**
 * What happens to a tool call while voice mode is on, for every call of the conversation (the cascade's runs and a
 * hosted session's calls alike): it started, it parked on the person, it finished. A `park` with `confirmable` is a
 * gated control waiting for a click: the engine says that a click is needed (`translate`), and nothing it hears
 * confirms it.
 */
export type VoiceToolEvent =
  | { type: "start"; id: string; name: string }
  | {
      type: "park";
      id: string;
      name: string;
      /** What the person should do, from the tool (core's `park` event). */
      prompt: string;
      /** A gated control that a click on the page or the chat's Confirm will release. */
      confirmable: boolean;
    }
  | { type: "done"; id: string; name: string; output: ToolOutput };

/** How a cascade reply ended. */
export interface VoiceReplyEnd {
  /**
   * `stop`: the agent finished. `max-steps`: it ran out of steps. `interrupted`: `interrupt()` cut it short (the
   * conversation keeps what was generated, marked so the model knows). `aborted`: the session ended under it.
   * `error`: the run failed (`code`, `error`).
   */
  reason: "stop" | "max-steps" | "interrupted" | "aborted" | "error";
  code?: ChatErrorCode;
  error?: string;
}

/** One cascade turn: the person's words sent as a message, and the agent's reply as it streams. */
export interface VoiceReply {
  /**
   * The reply's words as they arrive (text deltas, in order, across every model step of the run). Tool calls run in
   * between exactly as in a typed turn. Ends when the run ends or is interrupted.
   */
  readonly text: AsyncIterable<string>;
  /** Resolves once, when the run is over. Never rejects. */
  readonly done: Promise<VoiceReplyEnd>;
  /**
   * Barge-in: the person started speaking. The run ends at the next step boundary (a tool already running finishes
   * and its card shows its result), `text` ends at once, and the reply is kept as far as it was generated, marked cut
   * short. Idempotent.
   */
  interrupt(): void;
}

/**
 * Where a session writes what was said, for engines whose model runs outside the chat's adapter (hosted realtime,
 * ElevenLabs). The chat turns it into messages in the same conversation, so a person can end voice mode and go on
 * typing, and the model sees the voice turns as earlier messages.
 */
export interface VoiceTranscript {
  /**
   * The person's words for the current turn. Call again with more text to replace it while it is still being heard
   * (`final: false`, the default); `final: true` settles it. The first call of a turn opens a user message; when the
   * transcription arrives after the agent's reply has started (providers transcribe late), the message is placed
   * before that reply.
   */
  user(text: string, options?: { final?: boolean }): void;
  /** Words the agent spoke, appended to its current reply (the first call of a turn opens an assistant message). */
  agent(delta: string): void;
  /**
   * The agent's reply is over. `interrupted`: the person cut it short (the message keeps what was said and is marked
   * so). `error`: it failed; the chat shows it on the reply.
   */
  endReply(options?: { interrupted?: boolean; error?: { code?: ChatErrorCode; message: string } }): void;
}

/** What the chat gives a voice session: the language, the agent, the page's tools and where the conversation goes. */
export interface VoiceContext {
  /** The language to listen and speak in (BCP 47): the chat's locale unless the app named one. */
  readonly language: string;
  /** The page's agent, when it set one (`defineWebAgent`). A hosted engine sends only its `id` to its endpoint. */
  readonly agent?: WebAgent;
  /**
   * The tools the agent may call right now (a getter: read it fresh): the page's tools and the chat's own, through the
   * agent's tool selection, as a typed turn would offer them. A hosted session gets these when it starts and reaches
   * later ones through the bridge tools.
   */
  readonly tools: readonly ToolDescriptor[];
  /** Called after `tools` changed (a navigation, a form opening), once the page's tools have settled. */
  onToolsChange(listener: () => void): () => void;
  /** The conversation so far (a getter), e.g. to seed a hosted session's context. */
  readonly messages: readonly AgentMessage[];
  /**
   * Run a tool the way a typed turn does: on the page under the cursor (or a tool the chat answers itself), with a
   * card in the current reply, the confirm gate and the redaction rules. A name that is not in `tools` now is answered
   * `Error [unavailable]: …` and nothing runs. Never rejects: failures are `isError` results to hand back to the model.
   */
  callTool(call: VoiceToolCall): Promise<ToolOutput>;
  /** Every tool call's start, park and result while the session lasts (see `VoiceToolEvent`). */
  onToolEvent(listener: (event: VoiceToolEvent) => void): () => void;
  /**
   * The cascade's turn: send `text` as the person's message, exactly as typing does (the adapter, the agent's
   * instructions, its tool selection, skills, the catalog and the confirm gate all apply), and stream the reply.
   */
  send(text: string): VoiceReply;
  /** Where an engine whose model runs elsewhere writes both sides' words. Not used by the cascade (`send` writes them). */
  readonly transcript: VoiceTranscript;
  /** The chat's strings in the page's language, for the lines an engine speaks itself (`voice.*` keys). */
  readonly translate: Translate;
  /** The microphone the person picked, when the page offers a choice. Absent: the default input. */
  readonly deviceId?: string;
}

/**
 * Where a voice session is. `connecting`: starting (the microphone, a token, a socket). `listening`: waiting for or
 * hearing the person. `thinking`: the agent is working (a model step, a tool). `speaking`: the agent's audio is
 * playing. `ended`: over (see `VoiceSessionSnapshot.end`).
 */
export type VoiceState = "connecting" | "listening" | "thinking" | "speaking" | "ended";

/**
 * Why a session ended. `user`: the voice control again, or Escape. `closed`: the chat closed or unmounted. `idle`: no
 * speech from either side for the idle limit. `max-duration`: the session reached its maximum length (after the
 * current reply). `disconnected`: the connection dropped. `error`: it failed to start or failed during the session.
 */
export type VoiceEndReason = "user" | "closed" | "idle" | "max-duration" | "disconnected" | "error";

/** How a session ended, for the chat's message (`code` picks its text; `error` is English, for logs). */
export interface VoiceEnd {
  reason: VoiceEndReason;
  code?: ChatErrorCode;
  error?: string;
}

/** A session's state, as one value (`useSyncExternalStore`): the same object until something changes. */
export interface VoiceSessionSnapshot {
  state: VoiceState;
  /** The microphone is muted: nothing the person says is heard; the session stays open. */
  muted: boolean;
  /** Set once the session has ended (`state` is `ended`). */
  end?: VoiceEnd;
}

/**
 * One voice-mode session, from `VoiceEngine.start`. Whatever way it ends, the microphone is released, playback stops
 * and the conversation stays.
 */
export interface VoiceSession {
  /** The current state, mute and end (stable between changes). */
  snapshot(): VoiceSessionSnapshot;
  /** Called after every change `snapshot()` would report. Not called for the input level. */
  subscribe(listener: () => void): () => void;
  /** The input level now, 0–1 (0 while muted or not listening). Polled by the meter, e.g. once per frame. */
  level(): number;
  /** Mute (`true`, the default) or unmute the microphone. */
  mute(muted?: boolean): void;
  /**
   * End the session: `"user"` (the default) for the person's own action, `"closed"` when the chat closes. Releases the
   * microphone and stops playback at once; a tool already running finishes on the page. Idempotent.
   */
  end(reason?: Extract<VoiceEndReason, "user" | "closed">): void;
  /** Resolves once, when the session has ended for any reason. Never rejects. */
  readonly ended: Promise<VoiceEnd>;
}

/** Voice mode: a conversation by speech, run by the cascade, a hosted realtime model or ElevenLabs Agents. */
export interface VoiceEngine extends VoiceResource {
  /**
   * What `prepare()` would download, each with its size and whether it is on the device, so the consent card can list
   * them all (the cascade's on-device transcriber and voice). Absent or empty: nothing to download.
   */
  downloads?(): readonly ModelChoice[];
  /**
   * Start a session. Called from the person's press (the microphone and audio playback need that gesture), so it
   * returns at once in `connecting` and does its async work after. Failures end the session with `reason: "error"`.
   */
  start(context: VoiceContext): VoiceSession;
}
```

### 3.2 Package layout (`@webmcp-agents/voice`)

| Entry | File | Re-exports | Peers it may load |
|---|---|---|---|
| `.` | `src/index.ts` | `./audio`, `./vad`, `./browser`, `./cloud/transcriber`, `./cloud/speaker`, `./cascade` | none |
| `./local` | `src/entries/local.ts` | `../local/transcriber`, `../local/speaker` | `@huggingface/transformers`, `onnxruntime-web` (in workers) |
| `./realtime` | `src/entries/realtime.ts` | `../realtime`, `../bridge` | none (`ai` is a dependency) |
| `./elevenlabs` | `src/entries/elevenlabs.ts` | `../elevenlabs` | `@elevenlabs/client` |

Which group fills each folder (stubs hold `// Group <n>: …` plus `export {};`):

| Folder | Group | What |
|---|---|---|
| `src/audio/` | 6 (done) | capture, resample, worklet, playback, queue |
| `src/vad/` | 6 (done) | detector, Silero runner, energy model |
| `src/browser/` | 7 | the browser's `SpeechRecognition` transcriber, `speechSynthesis` speaker |
| `src/cloud/transcriber/` | 7 | the transcriber that posts phrases to the app's endpoint |
| `src/local/transcriber/` | 7 | on-device transcriber; its worker goes in `transcriber.worker.ts` here |
| `src/cloud/speaker/` | 8 | the speaker that streams from the app's endpoint |
| `src/local/speaker/` | 8 | on-device speaker; worker `speaker.worker.ts` here |
| `src/cascade/` | 9 | the cascade `VoiceEngine` |
| `src/realtime/`, `src/bridge/` | 10 | hosted realtime engine; the bridge tools |
| `src/elevenlabs/` | 11 | ElevenLabs Agents engine |

Workers: any `src/**/<name>.worker.ts` becomes a tsdown entry `<name>.worker` (by basename, so keep basenames unique).
Reference it in source as `new Worker(new URL("./<name>.worker.ts", import.meta.url), { type: "module" })`; the
`web-agents:worker-url` plugin rewrites it to `./<name>.worker.js` in dist. Apps need `optimizeDeps.exclude` for
`@webmcp-agents/voice` and transformers, and `worker: { format: "es" }` (like local-agent).

### 3.3 Audio API (`@webmcp-agents/voice`, from `src/audio/`)

```ts
export const SPEECH_SAMPLE_RATE = 16000;
export const SPEECH_FRAME_SIZE = 512;            // 32 ms at 16 kHz
export const CAPTURE_CONSTRAINTS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as const satisfies MediaTrackConstraints;

export interface AsyncQueue<T> extends AsyncIterable<T> { push(value: T): void; end(): void; fail(error: unknown): void; readonly ended: boolean }
export function createAsyncQueue<T>(): AsyncQueue<T>;

export type Resampler = (input: Float32Array) => Float32Array;  // stateful, streaming
export function createResampler(inputRate: number, outputRate: number): Resampler; // box average down, linear up
export function createFramer(size: number): (input: Float32Array) => Float32Array[];
export function levelOf(samples: Float32Array): number;       // RMS, -60…0 dBFS mapped to 0…1

export const CAPTURE_PROCESSOR = "web-agents-speech-capture";
export function captureWorkletSource(): string;               // built from the resampler/framer's own source
export function loadCaptureWorklet(context: BaseAudioContext): Promise<void>; // Blob URL, once per context

export type MicrophoneErrorCode = "microphone_blocked" | "microphone_missing" | "microphone_insecure" | "microphone_failed";
export class MicrophoneError extends Error { readonly code: MicrophoneErrorCode }
export interface OpenMicrophoneOptions {
  deviceId?: string; signal?: AbortSignal; stream?: MediaStream; keepTracks?: boolean;
  context?: AudioContext; sampleRate?: number /* 16000 */; frameSize?: number /* 512 */;
}
export interface Microphone {            // structurally a MicrophoneCapture
  readonly frames: AsyncIterable<Float32Array>; readonly sampleRate: number; readonly stream: MediaStream;
  level(): number; stop(): void; readonly stopped: boolean; onStop(listener: () => void): () => void;
}
export function releaseStream(stream: MediaStream): void;
export function openMicrophone(options?: OpenMicrophoneOptions): Promise<Microphone>;

export interface PlaybackChunk { samples: Float32Array; sampleRate: number }
export interface PlaybackOptions { context?: AudioContext; lead?: number /* 0.02 s */ }
export interface Playback {              // structurally a SpeechPlayback
  enqueue(chunk: PlaybackChunk): void;
  play(chunks: AsyncIterable<PlaybackChunk>, signal?: AbortSignal): Promise<void>;
  stop(): void; playing(): boolean; idle(): Promise<void>;
  subscribe(listener: () => void): () => void; close(): void; readonly context: AudioContext;
}
export function createPlayback(options?: PlaybackOptions): Playback;
```

Behaviour later groups rely on:
- `openMicrophone` creates the `AudioContext` and calls `getUserMedia` before its first `await`, so it must be called
  synchronously inside the person's press. Graph: source → analyser (level) and source → worklet → zero-gain node →
  destination. Tracks are stopped on every exit (stop, abort, track `ended`, failure), unless `keepTracks` with a
  caller's `stream`. Error mapping: `NotAllowedError`/`SecurityError`/`PermissionDeniedError` → `microphone_blocked`;
  `NotFoundError`/`OverconstrainedError`/`DevicesNotFoundError` or no audio track → `microphone_missing`; not a secure
  context → `microphone_insecure`;
  anything else → `microphone_failed`.
- The factories in groups 7/8 should set `openMicrophone: (request) => openMicrophone(request)` and
  `createPlayback: () => createPlayback()` on their pieces (the chat cannot import voice).
- `Playback.play` closes the source iterator (`return()`) on stop/abort, so a speaker's synthesis loop must stop on
  `return` (an `async *` generator does) and on its own `signal`.

### 3.4 VAD API (`@webmcp-agents/voice`, from `src/vad/`)

```ts
export interface VadModel { readonly frameSize: number; score(frame: Float32Array): number | Promise<number>; reset(): void; dispose?(): void }

export const SILERO_VAD_REPO = "onnx-community/silero-vad";
export type SileroTensor = unknown;
export type SileroSession = (inputs: { input: SileroTensor; sr: SileroTensor; state: SileroTensor }) => Promise<{ output: { data: ArrayLike<number | bigint> }; stateN: SileroTensor }>;
export interface SileroKit {
  loadModel(repo: string, options: { signal?: AbortSignal; onProgress?: (progress: number) => void }): Promise<SileroSession>;
  tensor(type: "float32" | "int64", data: Float32Array | BigInt64Array, dims: readonly number[]): SileroTensor;
}
export interface TransformersForSilero { AutoModel: { from_pretrained(repo: string, options: Record<string, unknown>): Promise<unknown> }; Tensor: new (type: string, data: unknown, dims: number[]) => unknown }
export function transformersSileroKit(transformers: TransformersForSilero): SileroKit; // model_type "custom", fp32
export interface LoadSileroOptions { repo?: string; signal?: AbortSignal; onProgress?: (progress: number) => void }
export function loadSileroVad(kit: SileroKit, options?: LoadSileroOptions): Promise<VadModel>; // input [1,512], sr int64 16000, state [2,1,128]

export interface EnergyVadOptions { floorDb?: number /* -50 */; speechDb?: number /* -30 */; frameSize?: number /* 512 */ }
export function createEnergyVad(options?: EnergyVadOptions): VadModel; // RangeError if speechDb <= floorDb

export type VoiceActivity =
  | { type: "speech-start"; time: number }
  | { type: "speech-end"; time: number; audio: Float32Array; duration: number; reason: "silence" | "max-length" | "flush" }
  | { type: "misfire"; time: number };
export interface VoiceDetectorOptions {
  model: VadModel; sampleRate?: number /* 16000 */; threshold?: number /* 0.5 */; exitThreshold?: number /* 0.35 */;
  minSilenceMs?: number /* 500 */; minSpeechMs?: number /* 250 */; padMs?: number /* 150 */; maxPhraseMs?: number /* 30000 */;
}
export interface VoiceDetector { push(audio: Float32Array): Promise<VoiceActivity[]>; flush(): VoiceActivity[]; reset(): void; readonly speaking: boolean }
export function createVoiceDetector(options: VoiceDetectorOptions): VoiceDetector;
export function detectPhrases(frames: AsyncIterable<Float32Array>, detector: VoiceDetector, signal?: AbortSignal): AsyncGenerator<VoiceActivity>;
```

Times are ms of audio since start/reset. `speech-start` fires on the first speech frame (barge-in hook); a phrase
shorter than `minSpeechMs` ends as `misfire` instead of `speech-end`. `push` calls must not overlap. Silero is meant to
run in a worker that has transformers loaded; the `.` entry never imports transformers.

### 3.5 Mocks (`@webmcp-agents/testing/chat`)

```ts
// shared by all three
export interface MockVoiceResourceOptions {
  id?: string; label?: string; status?: AdapterStatus /* ready */; models?: readonly ModelChoice[];
  download?: readonly number[] /* [0.5]: progress steps prepare() reports */; stepMs?: number /* 0 */;
}
export interface MockVoiceResourceControls {
  setStatus(status: AdapterStatus): void; readonly statuses: readonly AdapterStatus[]; readonly prepares: number;
  readonly language: string | undefined; readonly selectedModel: string | undefined;
}
// prepare(): downloading (each `download` step) → loading → ready; abort restores the previous status and rejects AbortError.

export type MockPhrase = string | { partials?: readonly string[]; final: string };
export interface MockTranscriberOptions extends MockVoiceResourceOptions {
  languages?: VoiceLanguages /* "any" */; partials?: boolean /* true: word-by-word partials for string phrases */;
  listensItself?: boolean; error?: VoiceError /* thrown by listen after the script */; endAfterScript?: boolean /* false: waits for abort */;
}
export interface MockListen { language: string; signal: AbortSignal; frames: number; chunks: TranscriptChunk[] }
export type MockTranscriber = Transcriber & MockVoiceResourceControls & {
  say(...phrases: MockPhrase[]): void; readonly listens: readonly MockListen[];
  readonly microphoneOpens: number; readonly microphoneOpen: boolean;   // openMicrophone gives a silent capture
};
export function mockTranscriber(script?: readonly MockPhrase[], options?: MockTranscriberOptions): MockTranscriber;

export interface MockSpeakerOptions extends MockVoiceResourceOptions {
  languages?: VoiceLanguages /* "any" */; sampleRate?: number /* 24000 */; sentenceMs?: number; error?: VoiceError;
}
export interface MockSpeech { text: string; sentences: string[]; language: string; interrupted: boolean }
export type MockPlayback = SpeechPlayback & { readonly played: readonly SpeechChunk[]; readonly stops: number; readonly closed: boolean };
export type MockSpeaker = Speaker & MockVoiceResourceControls & {
  readonly speeches: readonly MockSpeech[]; readonly spoken: readonly string[]; readonly playbacks: readonly MockPlayback[];
};
export function mockSpeaker(options?: MockSpeakerOptions): MockSpeaker; // one silent chunk per sentence (. ! ? ؟ 。), chunk.text set

export type VoiceScriptStep =
  | { say: string } | { tool: string; input?: unknown } | { reply: string } | { bargeIn: true }
  | { state: VoiceState } | { wait: number }
  | { end: Exclude<VoiceEndReason, "user" | "closed">; code?: ChatErrorCode; error?: string };
export interface MockVoiceOptions extends MockVoiceResourceOptions { mode?: "hosted" | "cascade" /* hosted */; level?: number /* 0.5 */; connectMs?: number }
export interface MockVoiceSession {
  readonly session: VoiceSession; readonly context: VoiceContext; readonly states: readonly VoiceState[];
  readonly toolEvents: readonly VoiceToolEvent[]; readonly toolResults: readonly { name: string; output: ToolOutput }[];
  readonly replies: readonly VoiceReplyEnd[]; readonly replyTexts: readonly string[]; readonly unheard: readonly string[];
  readonly played: Promise<void>;
}
export type MockVoice = VoiceEngine & MockVoiceResourceControls & { readonly sessions: readonly MockVoiceSession[]; readonly lastSession: MockVoiceSession | undefined };
export function mockVoice(script?: readonly VoiceScriptStep[], options?: MockVoiceOptions): MockVoice;
```

`mockVoice` hosted mode: `say` → `transcript.user(partial)` then `user(text, { final: true })`; `tool` →
`context.callTool`; `reply` → `transcript.agent` word by word then `endReply()`, state `speaking` then `listening`.
Cascade mode: `say` → `context.send(text)`, reads `reply.text`, awaits `done`. `bargeIn` cuts the preceding reply after
its first word (hosted: `endReply({ interrupted: true })`; cascade: `interrupt()`). The session subscribes to
`onToolEvent` for the whole session. `end()` from the chat resolves `ended` with the given reason. Nothing touches a
microphone, `AudioContext` or the network: the mocks run in node tests as well as the browser.

### 3.6 Server loaders and resolution (`packages/chat/src/server/models.ts`)

```ts
export type ProviderTranscriptionModel = Exclude<TranscriptionModel, string>; // from "ai"
export type ProviderSpeechModel = Exclude<SpeechModel, string>;
export interface ProviderSpec {
  // …existing fields; `load` is now optional (absent: no chat models, prefix is not a chat provider)
  load?: (apiKey: string) => Promise<(modelId: string) => LanguageModel>;
  transcription?: (apiKey: string) => Promise<(modelId: string) => ProviderTranscriptionModel>;
  speech?: (apiKey: string) => Promise<(modelId: string) => ProviderSpeechModel>;
  realtime?: (apiKey: string) => Promise<Experimental_RealtimeFactory>;
}
export type VoiceModelKind = "transcription" | "speech" | "realtime";
export function providersFor(kind: VoiceModelKind): string[];
export function parseVoiceModelId(id: string, kind: VoiceModelKind): ParsedModelId; // throws ModelUnavailableError
export function voiceModelAvailability(id: string, kind: VoiceModelKind, env: Env): ModelAvailability;
export function resolveTranscriptionModel(id: TranscriptionModelId, env: Env): Promise<{ model: ProviderTranscriptionModel; provider: string }>;
export function resolveSpeechModel(id: SpeechModelId, env: Env): Promise<{ model: ProviderSpeechModel; provider: string }>;
export function resolveRealtimeModel(id: RealtimeModelId, env: Env): Promise<{ realtime: Experimental_RealtimeFactory; model: string; provider: string }>;
// ModelUnavailableError.code: "missing_env" | "missing_package" | "unknown_provider" | "unsupported_kind"
```

| Provider | transcription | speech | realtime |
|---|---|---|---|
| openai | `createOpenAI({apiKey}).transcription` | `.speech` | `.realtime` |
| google | `createGoogleGenerativeAI` `.transcription` | `.speech` | `.realtime` |
| xai | `.transcription` | — (factory takes no id) | `.realtime` |
| mistral | `.transcription` | `.speech` | — (server-owned LiveKit session) |
| groq | `.transcription` | — | — |
| elevenlabs (new, `@ai-sdk/elevenlabs`, no `load`) | `createElevenLabs` `.transcription` | `.speech` | — |
| deepgram (new, `@ai-sdk/deepgram`, no `load`) | `createDeepgram` `.transcription` | `.speech` | — |

`providersFor("transcription")` = openai, google, xai, mistral, groq, elevenlabs, deepgram; `"speech"` = openai,
google, mistral, elevenlabs, deepgram; `"realtime"` = openai, google, xai.

How a handler resolves (groups 7, 8, 10): at creation call `parseVoiceModelId(id, kind)` so a bad id fails at start;
per request `voiceModelAvailability(id, kind, process.env)`: when `!enabled`, log `message` server-side and answer the
browser with the not-configured code only; otherwise `await resolveTranscriptionModel(id, env)` and
`transcribe({ model, audio })` / `resolveSpeechModel` and `generateSpeech({ model, text, voice })` /
`resolveRealtimeModel` and `realtime.getToken({ model, sessionConfig, expiresAfterSeconds })` → `{ token, url,
expiresAt? }` to the browser. No gateway fallback for any voice kind. Factories load once per `kind:provider:key`.

Ids (`packages/chat/src/model-ids.ts`; `X = KnownX | (string & {})`):
- `KnownTranscriptionModelId`: `elevenlabs/scribe_v2`, `deepgram/nova-3`, `openai/gpt-4o-transcribe`,
  `openai/gpt-4o-mini-transcribe`, `openai/whisper-1`, `groq/whisper-large-v3-turbo`, `groq/whisper-large-v3`,
  `mistral/voxtral-mini-transcribe-latest`, `google/gemini-3.5-transcribe`.
- `KnownSpeechModelId`: `openai/gpt-4o-mini-tts`, `openai/tts-1`, `elevenlabs/eleven_flash_v2_5`,
  `elevenlabs/eleven_multilingual_v2`, `deepgram/aura-2`, `mistral/voxtral-mini-tts-latest`,
  `google/gemini-2.5-flash-preview-tts`.
- `KnownRealtimeModelId`: `openai/gpt-realtime`, `openai/gpt-realtime-mini`.

### 3.7 Error messages and codes

| Where | Code | Message |
|---|---|---|
| `parseVoiceModelId`, bare id | `unknown_provider` | `"<id>" names no provider: write a <transcription\|speech\|realtime> model as <provider>/<model>, e.g. <example>. Providers with a <kind words>: <list>.` |
| unknown prefix | `unknown_provider` | `Unknown provider "<p>" in <id>. Did you mean "<nearest>"? (<nearest>/<rest>) Providers with a <kind words>: <list>.` (the guess only within 2 edits) |
| provider without the kind | `unsupported_kind` | `<Label> (<prefix>) has no <transcription model\|speech model\|realtime session credential>. Providers with a <kind words>: <list>.` |
| empty model part | `TypeError` | `Model id "<id>" has no model after the provider prefix.` |
| key missing | `missing_env` | `Set <ENV_KEY> on the server to use <id> as a <kind words>.` |
| package missing | `missing_package` | `Install <pkg> on the server to use <id> (pnpm add <pkg>).` |
| browser capture | `MicrophoneError.code` | `microphone_blocked`, `microphone_missing`, `microphone_insecure`, `microphone_failed` (English messages; not yet in `ChatErrorCode`, see 7) |

`ModelUnavailableError` codes are server-side only; they are not `ChatErrorCode`s.

### 3.8 Env vars

`ELEVENLABS_API_KEY`, `DEEPGRAM_API_KEY` (server only; in `turbo.json` `globalPassThroughEnv` and commented in every
example's `.env.example`). Existing keys serve voice too: `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`,
`XAI_API_KEY`, `MISTRAL_API_KEY`, `GROQ_API_KEY`. `maskProviderKeys` covers the new keys through `PROVIDERS`.

## 4. Choices and deviations

- The chat cannot import voice (voice depends on chat), so the contracts carry optional `Transcriber.openMicrophone`
  and `Speaker.createPlayback`. Voice's factories set them; without them the chat offers no dictation / read-aloud.
- `Transcriber.listen` receives 16 kHz frames the chat captured (via `openMicrophone`); `listensItself` covers
  `SpeechRecognition`. `TranscriptChunk` is per phrase, never the whole dictation.
- `VoiceContext` carries both `send` (cascade) and `transcript` (hosted, ElevenLabs), plus `onToolEvent` so engines
  can say aloud that a gated control needs a click (`park.confirmable`).
- No AI Gateway fallback for voice ids: the gateway's transcription/speech coverage is unverified and the messages
  stay one-key-per-id. `elevenlabs` and `deepgram` have no `load`, and every chat path (`parseModelId`, `modelIdHint`,
  `modelAvailability`'s provider list, `listModels`) uses chat providers only, so `elevenlabs/x` as a chat id still
  goes to the gateway exactly as in v0.6.0 (R-MODEL-21; tested).
- No speech loader on xai (its factory takes no model id); no realtime loader on mistral (sessions are server-owned).
- `deepgram/aura-2` rather than a voice-specific id (`aura-2-thalia-en`): the voice is the `voice` option.
- `.` ships `createEnergyVad` so the default entry needs no peer; Silero only through an injected kit.
- The worklet's code is built from `createResampler`/`createFramer`'s own `toString()` and loaded from a Blob URL:
  no extra served file. A CSP without `blob:` blocks it.
- Voice package version 0.6.0 (the fixed group's current version); `ai` is a regular dependency (`^7.0.163`).

## 5. Unverified or fragile

- No test has run. Most likely failures: `test/audio.browser.test.ts` (depends on Chromium's `AudioContext` and an
  oscillator `MediaStream` inside a trusted click; the generator-closed check waits 50 ms), and `test/vad.test.ts`'s
  exact event times (320, 3328, 3456, 4064, 4192, 5504 ms; durations 2646 / 950; audio lengths 44896 / 17248), which
  were computed by hand from the fixture.
- The VAD fixture is a synthetic score track, not a recording.
- `resample.test.ts`'s 44.1 kHz case allows ±1 sample of output length.
- knip: the stub folders export nothing, and `ai` is declared in voice but not imported yet (groups 9/10 use it); knip
  may report the dependency and possibly the empty stubs. Entries: `src/*/index.ts`, `src/entries/*.ts`,
  `src/**/*.worker.ts` (two-level stubs like `src/cloud/transcriber/index.ts` are reached through `src/index.ts`, a
  `package.json` export).
- publint / are-the-types-wrong on the new package not run; the tsdown worker glob returns nothing until a group adds a
  worker.
- Docs check, konsistent (the voice README should clear its warning), `blume validate` not run. The `OPTION_TYPES`
  rows I added require every option of `OpenMicrophoneOptions`, `PlaybackOptions`, `VoiceDetectorOptions` to have a row.
- The `resolve-model.md` Import section shows the voice resolvers from `@webmcp-agents/chat/server`; they are not
  exported there until pending edit 1 lands, so docs-examples that import them would fail until then.

## 6. Dependencies

- `packages/voice/package.json`: dependency `ai ^7.0.163`; peers `@webmcp-agents/chat workspace:^`, optional peers
  `@huggingface/transformers ^4.3.2`, `onnxruntime-web >=1.30`, `@elevenlabs/client >=1.38`; devDependencies
  `@huggingface/transformers ^4.3.2`, `onnxruntime-web ^1.31.1`, `@elevenlabs/client ^1.38.0` (installed 1.40.0),
  `@webmcp-agents/chat workspace:*`, `@types/node`, `tsdown`.
- `packages/chat/package.json`: optional peers `@ai-sdk/elevenlabs >=3`, `@ai-sdk/deepgram >=3`; devDependencies
  `@ai-sdk/elevenlabs 3.0.80`, `@ai-sdk/deepgram 3.1.47` (both on `@ai-sdk/provider` 4.0.36 / provider-utils 5.0.75,
  matching `ai` 7.0.163).

## 7. Pending edits in others' files

1. `packages/chat/src/server/index.ts` (chat server owner), next to the `resolveModel` exports:

   ```ts
   export {
     parseVoiceModelId,
     providersFor,
     resolveRealtimeModel,
     resolveSpeechModel,
     resolveTranscriptionModel,
     voiceModelAvailability,
   } from "./models";
   export type { ProviderSpeechModel, ProviderTranscriptionModel, VoiceModelKind } from "./models";
   export type {
     KnownRealtimeModelId,
     KnownSpeechModelId,
     KnownTranscriptionModelId,
     RealtimeModelId,
     SpeechModelId,
     TranscriptionModelId,
   } from "../model-ids";
   ```

2. Group 7: add the microphone codes (`microphone_blocked`, `microphone_missing`, `microphone_insecure`,
   `microphone_failed`) and the voice handlers' not-configured code to `ChatErrorCode` / `CHAT_ERROR_CODES` and to
   `en`, `ar`, `es`, so a `MicrophoneError`'s `code` is a `VoiceError` code the chat can word.
3. `docs/reference/README.md`: a row in the packages table:
   `| \`@webmcp-agents/voice\` | Speech to text, text to speech and voice mode behind the chat's voice contracts | [voice](./voice/README.md) |`
4. `docs/reference/testing/`: a page for `mockTranscriber`, `mockSpeaker`, `mockVoice` (then
   `node apps/docs/scripts/generate-partials.mjs` for the testing partial).
5. `CLAUDE.md` Project Structure: a `packages/voice/` entry (layout in 3.2).
