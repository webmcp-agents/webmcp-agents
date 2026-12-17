/**
 * The voice contracts the speech features build on: transcribers, speakers and voice engines. The chat owns these
 * types and the UI that drives them; the voice engines implement them.
 */
import type { ChatErrorCode } from "@webmcp-agents/core/internal";
import type { Translate } from "./customize/types";
import type { WebAgent } from "@webmcp-agents/core/agent";
import type { AdapterStatus, AgentMessage, ModelChoice, ToolDescriptor, ToolOutput, VoiceLanguages } from "@webmcp-agents/core/internal";

// ---------- voice: the contracts the speech features build on (D27) ----------
//
// Chat owns these types and the UI that drives them; `@webmcp-agents/client/voice` implements them (on-device models, the
// browser's recognition, the app's speech endpoints, hosted realtime sessions, ElevenLabs Agents). Reusing
// `AdapterStatus` and `ModelChoice` lets the chat's download card and model picker serve speech unchanged.

/**
 * What every voice piece shares with an adapter: availability, an opt-in download, an optional model list. All
 * optional: a piece without `status` is always ready.
 */
export interface VoiceResource {
  /** Stable id, e.g. `"local-transcriber"`, `"server-speaker"`, `"realtime"`. */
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
   * The microphone, as 16 kHz mono frames of samples in -1…1 (`@webmcp-agents/client/voice`'s capture). Ends when the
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
   * Opens the microphone for `listen`, from the person's press: `@webmcp-agents/client/voice`'s capture (echo cancellation,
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
   * The playback `speak`'s chunks go to: `@webmcp-agents/client/voice`'s queue on one `AudioContext`. Called in the person's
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
   *
   * `spokenAt` (`performance.now()` when the person started saying it, when the engine knows): a question the agent
   * shows in the chat (a catalog `ask_*` call) is answered by these words only when it was asked before they started
   * speaking, so the late transcript of the request that made the agent ask never answers its own question.
   */
  user(text: string, options?: { final?: boolean; spokenAt?: number }): void;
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
 * current reply). `agent`: the agent hung up (the person said goodbye or asked it to end the call; hosted engines'
 * `end_call`). `disconnected`: the connection dropped. `error`: it failed to start or failed during the session.
 */
export type VoiceEndReason = "user" | "closed" | "agent" | "idle" | "max-duration" | "disconnected" | "error";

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
  /**
   * The agent's voice level now, 0–1 (0 while it is not speaking), for the same meter while it talks. Optional: an
   * engine without it shows a steady wave while speaking.
   */
  outputLevel?(): number;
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
