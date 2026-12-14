/**
 * The contract between the chat widget and whatever agent drives it. An
 * adapter owns the model ↔ tool loop and reports what happens as a stream of
 * parts; the widget only renders them. The cloud adapter (this package) and
 * the in-browser adapter (@webmcp-agents/local-agent) both implement it.
 */
import type { JSONSchema, ModelContextToolResult } from "@webmcp-agents/core";
import type { WebAgent } from "./agent";
import type { ChatErrorCode, Translate } from "./customize/types";
import type { RunRef, StepUsage } from "./session/run-events";

/** A page tool as the model sees it. */
export interface ToolDescriptor {
  name: string;
  description: string;
  inputSchema: JSONSchema;
}

/** What a tool call returns: an MCP result, `{ content, isError? }`. */
export type ToolOutput = ModelContextToolResult;

/** Whether an adapter can run right now (the composer explains anything but `ready`). */
export type AdapterStatus =
  | { state: "ready" }
  /** `code`: why, as a catalog code, so the chat words it in the page's language (`reason` stays for other callers). */
  | { state: "unavailable"; reason: string; code?: ChatErrorCode }
  /** `note`: a caveat for the download card, e.g. "No WebGPU here: a smaller, slower model runs on the CPU." */
  | { state: "needs-download"; bytes?: number; note?: string }
  | { state: "downloading"; progress: number }
  /** Starting up: connecting, or a model already on this device being read from disk (`progress`, 0–1, when known). */
  | { state: "loading"; progress?: number }
  | { state: "error"; error: string };

/** A model an adapter can run, for a picker: what it is good at and what it costs to get. */
export interface ModelChoice {
  id: string;
  /** Short name, e.g. "Qwen3 0.6B". */
  label: string;
  /** One sentence on when to pick it, e.g. "Fastest. Good at short tool calls." */
  brief: string;
  /** Download size in bytes, when known. */
  bytes?: number;
  /** Already on this device: no download. */
  cached?: boolean;
  /** The adapter's default. */
  recommended?: boolean;
  /** The one in use. */
  selected?: boolean;
}

/**
 * Where a tool call is: running, parked on a confirmation the person must click (`awaiting-confirmation`, set from
 * core's `park` event), waiting for the person to answer something the chat itself shows (`awaiting-answer`: a tool
 * the chat answers, such as a catalog component, set by the session while the call waits through
 * `ChatToolContext.waitForAnswer`), or finished. An `awaiting-answer` card never offers Confirm / Decline: nothing on
 * the page is parked. Both waiting states are open: Stop, a reload and a send end them.
 */
export type ToolCallState = "running" | "awaiting-confirmation" | "awaiting-answer" | "done" | "error" | "cancelled";

/**
 * A passage the person quoted from the page, sent with their message (user messages only, before its text part).
 * The server hands it to the model as quoted data, never merged into the person's words.
 */
export interface QuotePart {
  type: "quote";
  /** The passage, at most `LIMITS.quote` (2,000) characters: longer selections are cut at the limit. */
  text: string;
  /** Set when the selection was longer than the limit and `text` holds only its start: the model is told so. */
  shortened?: true;
  /**
   * Where the passage came from: the page's path (same-origin, e.g. "/products/mug"). The server drops a source that
   * is not a same-origin path; the text still reaches the model.
   */
  source?: { path: string };
}

/** A quote as a caller hands it to `send(text, { quotes })`: a `QuotePart` without its `type`. */
export type QuoteInput = Omit<QuotePart, "type">;

/** What can ride on a sent message besides its text (`session.send(text, options)`). */
export interface SendOptions {
  /**
   * Passages the person quoted from the page, in the order they were added; they go before the text. The session
   * keeps the first `LIMITS.quotes` (8), cuts each to `LIMITS.quote` (2,000) characters (marking it `shortened`) and
   * drops empty ones, so a request never fails the server's limits. Default: none.
   */
  quotes?: readonly QuoteInput[];
}

/** One piece of a message. */
export type AgentPart =
  | { type: "text"; text: string }
  /** A quoted passage (user messages only; see `QuotePart`). */
  | QuotePart
  /**
   * The model's reasoning, kept so the next request can send it back (Claude
   * requires its signed thinking alongside its tool calls). Shown as a collapsed thought row (design D16).
   */
  | { type: "reasoning"; text: string; providerMetadata?: Record<string, Record<string, unknown>> }
  | {
      type: "tool";
      id: string;
      name: string;
      input: unknown;
      state: ToolCallState;
      output?: ToolOutput;
      error?: string;
      /** While `awaiting-confirmation`: what the person should click. */
      prompt?: string;
      /**
       * While `awaiting-confirmation`: core's confirm gate is the one waiting (its `park` said `confirm: true`), so the
       * chat offers Confirm and Decline (`confirmProps` / `declineProps`). Absent for any other wait.
       */
      confirm?: true;
      /**
       * Done, and the tool is confirm-gated or destructive (an order placed, a flight booked): the person committed to
       * it, so the chat never restores to before it (`canRestoreTo`).
       */
      committed?: boolean;
      /** A sub-agent's run behind a `delegate_to_<id>` call: the agent's id and its own messages, rendered nested. */
      agent?: { id: string; messages: AgentMessage[] };
      /** Provider data that must travel with the call (Gemini thought signatures, OpenAI item ids), like reasoning's. */
      providerMetadata?: Record<string, Record<string, unknown>>;
      /**
       * Where the call ran: `"server"` for a server tool (and a skill load), which the server ran inside its own
       * response; absent for a page tool (or a call from a server that does not say, R-RUN-5).
       */
      runsOn?: "server";
      /**
       * A server tool's result, sealed by the server (`v1.…`): only the server can open it, so the browser keeps it and
       * sends it back with the conversation. What the person sees is the output's text (the server's `display`).
       */
      sealed?: string;
      /** A `confirm: true` server call's input, sealed by the server: the request that carries the Confirm runs it. */
      sealedInput?: string;
      /** A server call waiting for the person's Confirm in the chat (R-STOOL-6): no page control is involved. */
      serverConfirm?: true;
    };

/** One turn of the conversation. */
export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  parts: AgentPart[];
  /**
   * Where the page was (path, query and hash) when the person sent this message (user), or when the run that wrote it ended (assistant). The
   * session sets it; when the two differ across a turn, the person changed pages themself in between and the model is
   * told so (`withPageMoves`). Never sent to the server as is.
   */
  page?: string;
  /**
   * A reply the person cut short by talking over it in voice mode: they did not hear the rest. The chat marks it, and
   * the next request tells the model so. Set by the session; never sent to the server as is.
   */
  interrupted?: true;
}

/** What an adapter reports while it runs, in order. */
export type AgentStreamPart =
  | { type: "message-start"; messageId: string }
  | { type: "text-delta"; messageId: string; delta: string }
  /**
   * A thought, finished: its whole text and the provider's metadata (Claude's signature), kept and sent back on the
   * next request. `id`: set when the thought was streamed with `reasoning-start` / `reasoning-delta` under the same
   * id; the finished thought then replaces the part those built instead of adding one. Without it (an adapter that
   * only reports finished thoughts), the thought is added as a part of its own.
   */
  | { type: "reasoning"; messageId: string; text: string; providerMetadata?: Record<string, Record<string, unknown>>; id?: string }
  /**
   * Optional: a thought started streaming. The chat shows "Thinking" at once and times the thought from here to its
   * `reasoning` end ("Thought for 5 seconds"). An adapter that sends it sends the thought's deltas under the same
   * `id`, then the finished `reasoning` with that `id`.
   */
  | { type: "reasoning-start"; messageId: string; id: string }
  /** Optional: more of a streaming thought's text (see `reasoning-start`). */
  | { type: "reasoning-delta"; messageId: string; id: string; delta: string }
  | {
      type: "tool-call";
      messageId: string;
      id: string;
      name: string;
      input: unknown;
      providerMetadata?: Record<string, Record<string, unknown>>;
      /** The server runs it (a server tool or a skill load): it is never handed to the page. */
      runsOn?: "server";
      /** A `confirm: true` server call: the chat asks the person, and their Confirm goes with the next request. */
      serverConfirm?: true;
      /** That call's input, sealed by the server. */
      sealedInput?: string;
    }
  /** `sealed`: a server tool's result as the server sealed it (the output holds only its `display`). */
  | { type: "tool-result"; id: string; output: ToolOutput; sealed?: string }
  | { type: "tool-error"; id: string; error: string }
  /**
   * A model step is about to start (before its request goes out). Optional: an adapter that never sends it gets its
   * steps opened by the first part of each step, so its `step-start` events are a little late.
   */
  | { type: "step-start"; step: number }
  /**
   * A model step ended: its reply is complete, before any of its tool calls run. `usage` and `model`: what the server
   * reported for the step, when it did (run events carry them on `step-finish`). An adapter that sends it after the
   * tool calls still works: the step is closed when its first call starts, and the late part is ignored.
   */
  | { type: "step-finish"; step: number; usage?: StepUsage; model?: string }
  | { type: "finish"; reason: "stop" | "max-steps" | "aborted" }
  /**
   * A failure. `code` says which (the chat shows the catalog's text for it, `errors[code]`); `error` is the English
   * text for callers that are not the UI (`agent.invoke`, logs). No code reads as `unknown`. `detail`: the server's
   * explanation under that text (a model error's status and provider message, and a suggested model id), sent in
   * development only, so a misconfigured server says why in the page; shown as is, never translated.
   */
  | { type: "error"; error: string; code?: ChatErrorCode; detail?: string };

/** What an adapter gets for one run (one user message, possibly many model steps). */
export interface AgentRunRequest {
  /** The conversation so far, ending with the new user message. */
  messages: AgentMessage[];
  /**
   * The page's tools right now. A getter: tools change as the page changes (a
   * form hides itself, a route swaps), so read it fresh before every model call.
   */
  readonly tools: ToolDescriptor[];
  /** Aborts when the person presses Stop. */
  signal: AbortSignal;
  /**
   * Run a tool on the page (cursor and all). Never rejects: failures come back as `isError` results. A call the
   * server marked `serverConfirm` (a `confirm: true` server tool) is not run here: it waits for the person's Confirm
   * in the chat, and its result is their answer, which the next request carries to the server.
   */
  callTool(call: {
    id: string;
    name: string;
    input: unknown;
    runsOn?: "server";
    serverConfirm?: true;
    sealedInput?: string;
  }): Promise<ToolOutput>;
  /**
   * The agent running this turn (`defineWebAgent`), when the page set one. `tools` is already filtered through it.
   * Adapters that run in the browser read `instructions` and `maxSteps`; the cloud adapter sends only `id`.
   */
  agent?: WebAgent;
  /**
   * The run's ids (conversation, run, the delegate call of a sub-agent's run, the trace context). The cloud adapter
   * sends them with every step request (`trace` in the body, a `traceparent` header) so the server's telemetry joins
   * the browser's. Absent when the adapter is driven outside `runAgent`.
   *
   * @experimental
   */
  ref?: RunRef;
}

/** An agent the chat can talk to: the model ↔ tool loop behind a stream of parts. */
export interface AgentAdapter {
  readonly id: string;
  /** Shown in the adapter switcher, e.g. "Claude (cloud)". */
  readonly label: string;
  /**
   * What a built-in adapter is, so the chat can word its name in the page's language (`adapter.cloud`,
   * `adapter.cloudNamed`, `adapter.onDevice`) instead of showing `label`. Absent: the chat shows `label` as is (an
   * adapter's explicit label always wins, so adapters given one leave this out).
   */
  readonly labelParts?: { kind: "cloud" | "on-device"; model?: string };
  /** Current availability. Absent means always ready. */
  status?(): AdapterStatus;
  /** Status changes (a download progressing, the cloud check finishing). */
  subscribe?(listener: () => void): () => void;
  /** Opt-in heavy setup, e.g. a model download, started by the person's click. Aborting `signal` cancels it. */
  prepare?(signal?: AbortSignal): Promise<void>;
  /** The models the person can pick from (the chat shows a picker when there is more than one). */
  models?(): readonly ModelChoice[];
  /** Switch to one of `models()`; the status then reports what the new model needs. Rejects while a run is in flight. */
  selectModel?(id: string): Promise<void>;
  run(req: AgentRunRequest): AsyncIterable<AgentStreamPart>;
  /**
   * The adapter talks to a server that runs server tools (`createCloudAdapter` does). Absent or false (an on-device
   * model): an agent's server tool ids are skipped, and the console says so once per agent (R-STOOL-7).
   */
  readonly serverTools?: boolean;
}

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
