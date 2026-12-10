/**
 * Voice mode on a hosted speech-to-speech model (D34): the person talks with the provider's realtime model directly,
 * over a socket opened with a short-lived credential from the app's own endpoint (`createRealtimeHandler`). The page's
 * tools run under the cursor through the chat (`context.callTool`), both sides' words become the chat's messages
 * (`context.transcript`), and the session ends after a pause or at its maximum length (D37).
 *
 * The model, its instructions and its tools are set by the server: the browser sends the agent's id and the page's
 * tools, nothing else. Skills and sub-agents do not apply (the model runs at the provider, not in the chat's loop).
 */
import type {
  AdapterStatus,
  ChatErrorCode,
  VoiceContext,
  VoiceEnd,
  VoiceEndReason,
  VoiceEngine,
  VoiceSession,
  VoiceSessionSnapshot,
  VoiceState,
} from "@webmcp-agents/chat";
import {
  experimental_encodeRealtimeAudio,
  type Experimental_RealtimeModel,
  type Experimental_RealtimeServerEvent,
  type Experimental_RealtimeSessionConfig,
} from "ai";
import { type Microphone, type OpenMicrophoneOptions, openMicrophone } from "../audio";
import { type AllowedPageTool, PAGE_TOOLS, pageTools, resultForModel, runBridgeTool } from "../bridge";
import { capLimits, createSessionBounds, type SessionBounds, type SessionLimits } from "./bounds";
import { type CreateRealtimeConnection, createSdkConnection, type RealtimeConnection } from "./session";

/** The endpoint `createRealtimeVoice` calls when none is named. */
export const DEFAULT_REALTIME_ENDPOINT = "/api/realtime";

/** The sample rate the microphone is sent at when the session configuration names none (PCM16, as OpenAI expects). */
export const REALTIME_SAMPLE_RATE = 24_000;

/**
 * How long the engine waits for a reply after the person stopped talking before it stops counting the wait as work
 * (a commit the provider answers with no response would otherwise hold the idle clock and the "thinking" state).
 */
export const REPLY_WAIT_MS = 15_000;

/**
 * The longest the person's speech holds the idle clock without a `speech-stopped` (a lost event, a drop): after it
 * the clock runs again. Muting releases it at once.
 */
export const SPEECH_HOLD_MS = 120_000;

/** The microphone as the engine reads it: `@webmcp-agents/voice`'s capture, or a test's stand-in. */
export type RealtimeMicrophone = Pick<Microphone, "frames" | "level" | "stop">;

/** Options for {@link createRealtimeVoice}. */
export interface RealtimeVoiceOptions {
  /**
   * The provider's realtime model, built in app code so this package imports no provider SDK:
   * `openai.experimental_realtime("gpt-realtime")` or `google.experimental_realtime("…")` (xAI is kept off by the endpoint).
   * It must be turn-based and connect over a client-secret WebSocket (the AI SDK's token flow); otherwise this throws.
   * Creating it is safe in the browser: it holds no key.
   */
  model: Experimental_RealtimeModel;
  /**
   * The app's realtime endpoint (`createRealtimeHandler` from `@webmcp-agents/chat/server`). GET reads its limits and
   * allowlist; POST (by the AI SDK session) mints the credential. Default `"/api/realtime"`.
   */
  endpoint?: string;
  /** The longest session, in ms, capped by the endpoint's own limit. Default 600000 (10 minutes). */
  maxDurationMs?: number;
  /** Silence from both sides that ends the session, in ms, capped by the endpoint's own limit. Default 60000. */
  idleMs?: number;
  /**
   * Browser-side session settings (turn detection, audio formats). Instructions, tools and the voice are the
   * endpoint's: they are dropped here if given.
   */
  sessionConfig?: Omit<Partial<Experimental_RealtimeSessionConfig>, "instructions" | "tools" | "voice">;
  /** The engine's id. Default `"realtime"`. */
  id?: string;
  /** Shown when the chat names the engine. Default: the chat's own words. */
  label?: string;
  /** The `fetch` the endpoint's GET goes through (the AI SDK session posts with the global one). Default `fetch`. */
  fetch?: typeof fetch;
  /** Test seam: makes the provider connection. Default: the AI SDK's realtime session. */
  connection?: CreateRealtimeConnection;
  /** Test seam: opens the microphone. Default `openMicrophone` from this package's audio module. */
  openMicrophone?: (options: OpenMicrophoneOptions) => Promise<RealtimeMicrophone>;
}

/** What the endpoint's GET answers (`RealtimeEndpointInfo` in `@webmcp-agents/chat/server`); every field optional here. */
interface EndpointInfo {
  enabled?: boolean;
  limits?: Partial<SessionLimits>;
  allowlist?: AllowedPageTool[] | null;
  /** Session settings the server set at mint time: the page leaves them out of its `session.update`. */
  fixed?: string[];
}

const READY: AdapterStatus = { state: "ready" };
const NOT_CONFIGURED: AdapterStatus = {
  state: "unavailable",
  reason: "Voice mode isn't set up on this site.",
  code: "voice_not_configured",
};

/** A failure with a catalog code. */
class RealtimeError extends Error {
  constructor(
    message: string,
    readonly code: ChatErrorCode,
  ) {
    super(message);
    this.name = "RealtimeError";
  }
}

/** The catalog code for an HTTP status from the endpoint. */
function codeForStatus(status: number): ChatErrorCode {
  if (status === 503) return "voice_not_configured";
  if (status === 429) return "rate_limited";
  return "voice_failed";
}

/** The catalog code for a failure (a `MicrophoneError`'s own code, the AI SDK's "Failed to fetch realtime setup: 503"). */
function codeOf(err: unknown): ChatErrorCode {
  const own = (err as { code?: unknown } | null)?.code;
  if (typeof own === "string" && (own.startsWith("microphone_") || own.startsWith("voice_") || own === "rate_limited"))
    return own as ChatErrorCode;
  const status = /realtime setup: (\d{3})/.exec(String((err as Error)?.message ?? ""))?.[1];
  return status ? codeForStatus(Number(status)) : "voice_failed";
}

/** The endpoint URL with query parameters added. */
function withQuery(endpoint: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
  const text = query.toString();
  return text ? `${endpoint}${endpoint.includes("?") ? "&" : "?"}${text}` : endpoint;
}

/** Page-supplied text for a spoken line: control characters out, capped. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching control characters is the point
const clean = (text: string): string => text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 300);

/** The one-reply instruction when a tool parks on the person's click (R-VOICE-5): the model says it; speech never confirms. */
export function confirmationLine(prompt: string): string {
  return `A tool is waiting for the person's confirmation: ${JSON.stringify(clean(prompt))}. In one short sentence, in the language you are speaking, say what needs confirming and that they must click Confirm on the page or in the chat; saying yes does not confirm it. Do not call any tool in this reply.`;
}

/**
 * Voice mode on a hosted realtime model (D34, R-VOICE-4, R-VOICE-8, R-VOICE-9). Pass it to `<AgentChat voice={…} />`.
 *
 * A session: the microphone opens in the person's press (this package's capture, echo-cancelled), the endpoint's
 * GET gives the bounds and the allowlist, the AI SDK's realtime session posts the page's tools to the endpoint (the
 * agent's id in the URL) and connects with the credential it answers. Tool calls run through `context.callTool`, the
 * two bridge tools reach tools that appeared later (`page_tools`, `call_page_tool`), and both sides' transcripts go
 * to `context.transcript`. A tool that parks on a confirmation makes the model say a click is needed; nothing it hears
 * confirms it.
 *
 * Ends with `user` / `closed` (the chat), `idle` / `max-duration` (the bounds), `disconnected` (the connection
 * dropped after it was open) or `error` (it could not start: `code` says why). Every way out releases the
 * microphone, stops playback and keeps the conversation.
 *
 * @example
 * import { openai } from "@ai-sdk/openai";
 * import { createRealtimeVoice } from "@webmcp-agents/voice/realtime";
 * const voice = createRealtimeVoice({ model: openai.experimental_realtime("gpt-realtime"), endpoint: "/api/realtime" });
 */
export function createRealtimeVoice(options: RealtimeVoiceOptions): VoiceEngine {
  const { model } = options;
  const connections = model.capabilities?.connections ?? ["client-secret-websocket"];
  if (model.capabilities?.conversation === "continuous" || !connections.includes("client-secret-websocket") || !model.getWebSocketConfig) {
    throw new TypeError(
      `[web-agents/voice] createRealtimeVoice needs a turn-based realtime model that connects with a short-lived credential (the AI SDK's token flow); ${model.provider}/${model.modelId} does not.`,
    );
  }
  const endpoint = options.endpoint ?? DEFAULT_REALTIME_ENDPOINT;
  const fetchImpl = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const createConnection = options.connection ?? createSdkConnection;
  const openMic = options.openMicrophone ?? openMicrophone;

  // ---------- availability: one GET, on the first subscriber ----------
  let status = READY;
  let checked = false;
  const statusListeners = new Set<() => void>();
  const check = (): void => {
    if (checked) return;
    checked = true;
    void readInfo(fetchImpl, endpoint)
      .then((info) => {
        if (info.enabled === false && status !== NOT_CONFIGURED) {
          status = NOT_CONFIGURED;
          for (const l of statusListeners) l();
        }
      })
      .catch(() => {
        // the session reports it when it starts
      });
  };

  return {
    id: options.id ?? "realtime",
    ...(options.label !== undefined && { label: options.label }),
    status: () => status,
    subscribe(listener) {
      statusListeners.add(listener);
      check();
      return () => statusListeners.delete(listener);
    },
    start: (context) => startSession(context, { ...options, endpoint, fetchImpl, createConnection, openMic }),
  };
}

/** The endpoint's GET. Throws a `RealtimeError` with a catalog code when it answers an error. */
async function readInfo(fetchImpl: typeof fetch, endpoint: string, signal?: AbortSignal): Promise<EndpointInfo> {
  const res = await fetchImpl(endpoint, { method: "GET", headers: { accept: "application/json" }, ...(signal && { signal }) });
  if (!res.ok) throw new RealtimeError(`The realtime endpoint answered ${res.status}.`, codeForStatus(res.status));
  return ((await res.json().catch(() => ({}))) ?? {}) as EndpointInfo;
}

interface Resolved extends RealtimeVoiceOptions {
  endpoint: string;
  fetchImpl: typeof fetch;
  createConnection: CreateRealtimeConnection;
  openMic: (options: OpenMicrophoneOptions) => Promise<RealtimeMicrophone>;
}

/** One session. Called in the person's press: the microphone is asked for before anything is awaited. */
function startSession(context: VoiceContext, options: Resolved): VoiceSession {
  const {
    instructions: _i,
    tools: _t,
    voice: _v,
    ...ownConfig
  } = (options.sessionConfig ?? {}) as Partial<Experimental_RealtimeSessionConfig>;
  const rate = ownConfig.inputAudioFormat?.rate ?? REALTIME_SAMPLE_RATE;
  const language = context.language.split("-")[0]!.toLowerCase();

  // ---------- 1. state ----------
  let snap: VoiceSessionSnapshot = { state: "connecting", muted: false };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<VoiceSessionSnapshot>): void => {
    const next = { ...snap, ...patch };
    if (next.state === snap.state && next.muted === snap.muted && next.end === snap.end) return;
    snap = next;
    for (const l of [...listeners]) {
      try {
        l();
      } catch (err) {
        console.error("[web-agents/voice] a voice session listener threw:", err);
      }
    }
  };
  let resolveEnded!: (end: VoiceEnd) => void;
  const ended = new Promise<VoiceEnd>((resolve) => (resolveEnded = resolve));

  let over = false;
  let connected = false;
  let playing = false;
  let personSpeaking = false;
  let awaitingReply = false;
  let toolsRunning = 0;
  let responseOpen = false;
  let currentResponse: string | undefined;
  /** The agent message open in the chat: `done` once its response finished while its audio still plays. */
  let reply: { done: boolean } | undefined;
  /** Responses cut by a barge-in: their late words are not the conversation's. */
  const cut = new Set<string>();
  /** This session's tool call ids, and those whose confirmation was already announced. */
  const calls = new Set<string>();
  const announced = new Set<string>();
  const pendingLines: string[] = [];
  let lastError: { message: string; code: ChatErrorCode } | undefined;
  let allowlist: AllowedPageTool[] | null = null;
  let mic: RealtimeMicrophone | undefined;
  let connection: RealtimeConnection | undefined;
  let bounds: SessionBounds | undefined;
  const held = new Map<string, () => void>();
  const abort = new AbortController();
  /** Ceilings on the two holds that wait on the provider's events (R-VOICE-2, R-VOICE-9). */
  let replyWait: ReturnType<typeof setTimeout> | undefined;
  let speechHold: ReturnType<typeof setTimeout> | undefined;
  const clearTimer = (timer: ReturnType<typeof setTimeout> | undefined): undefined => {
    if (timer !== undefined) clearTimeout(timer);
    return undefined;
  };

  const derive = (): VoiceState => {
    if (over) return "ended";
    if (!connected) return "connecting";
    if (playing) return "speaking";
    if (toolsRunning > 0 || awaitingReply) return "thinking";
    return "listening";
  };
  const holdIf = (key: string, on: boolean): void => {
    if (!bounds) return;
    const release = held.get(key);
    if (on && !release) held.set(key, bounds.hold());
    else if (!on && release) {
      held.delete(key);
      release();
    }
  };
  /** Recompute the state, and what holds the idle clock: a reply playing, the model or a tool working, the person mid-sentence. */
  const sync = (): void => {
    holdIf("playing", playing);
    holdIf("working", toolsRunning > 0 || awaitingReply || responseOpen);
    holdIf("speech", personSpeaking);
    set({ state: derive() });
  };

  // ---------- 2. the conversation: both sides' words ----------
  const agentWords = (delta: string): void => {
    if (!delta) return;
    reply ??= { done: false };
    context.transcript.agent(delta);
  };
  const endReply = (end?: Parameters<VoiceContext["transcript"]["endReply"]>[0]): void => {
    if (!reply) return;
    reply = undefined;
    context.transcript.endReply(end);
  };
  /** A line the model should say now, or after the reply under way. */
  const say = (line: string): void => {
    if (responseOpen || playing) pendingLines.push(line);
    else connection?.say(line);
  };
  const flushLines = (): void => {
    if (responseOpen || playing) return;
    const line = pendingLines.shift();
    if (line) connection?.say(line);
  };

  // ---------- 3. ending: every way out releases the microphone and stops playback ----------
  const finish = (reason: VoiceEndReason, code?: ChatErrorCode, error?: string): void => {
    if (over) return;
    over = true;
    replyWait = clearTimer(replyWait);
    speechHold = clearTimer(speechHold);
    bounds?.stop();
    abort.abort();
    unsubscribeTools();
    try {
      mic?.stop();
    } catch {
      // already stopped
    }
    try {
      connection?.disconnect();
    } catch {
      // already closed
    }
    // a reply cut by the end is kept as far as it was said, marked so
    endReply({ interrupted: true });
    const end: VoiceEnd = { reason, ...(code && { code }), ...(error && { error }) };
    set({ state: "ended", end });
    resolveEnded(end);
  };

  // ---------- 4. tools: every call through the bridge's runner (allowlist, then context.callTool) ----------
  const unsubscribeTools = context.onToolEvent((event) => {
    if (over || event.type !== "park" || !event.confirmable || !calls.has(event.id) || announced.has(event.id)) return;
    announced.add(event.id);
    say(confirmationLine(event.prompt));
  });
  const onToolCall = async ({ toolCall }: { toolCall: { toolCallId: string; toolName: string; args: unknown } }): Promise<unknown> => {
    if (over) return undefined;
    calls.add(toolCall.toolCallId);
    // the chat opened an assistant message for this call's card: it is this response's, so the response's end closes
    // it, and words said while the tool runs go after it, not into it (R-VOICE-3)
    reply ??= { done: false };
    toolsRunning++;
    sync();
    try {
      const output = await runBridgeTool(
        context,
        { id: toolCall.toolCallId, name: toolCall.toolName, input: toolCall.args },
        { allowlist },
      );
      // the page_tools listing goes whole: it is JSON, already bounded by the bridge (tool count, description and
      // schema size, `omitted`), and cut at the text cap it would reach the model broken; as ElevenLabs' engine does
      const listing =
        toolCall.toolName === PAGE_TOOLS && !output.isError && output.content[0]?.type === "text" ? output.content[0].text : undefined;
      return typeof listing === "string" ? listing : resultForModel(output);
    } finally {
      toolsRunning--;
      if (!over) sync();
    }
  };

  // ---------- 5. the provider's events ----------
  const onEvent = (event: Experimental_RealtimeServerEvent): void => {
    if (over) return;
    switch (event.type) {
      case "speech-started": {
        personSpeaking = true;
        bounds?.activity();
        speechHold = clearTimer(speechHold);
        speechHold = setTimeout(() => {
          speechHold = undefined;
          if (over || !personSpeaking) return;
          personSpeaking = false;
          sync();
        }, SPEECH_HOLD_MS);
        // barge-in: the SDK stops the audio and truncates the model's reply; the response is cancelled and its late
        // audio dropped (R-VOICE-6); the chat keeps what was said, marked cut
        if (responseOpen && currentResponse && !cut.has(currentResponse)) {
          cut.add(currentResponse);
          connection?.cancel(currentResponse);
        }
        if (reply && (playing || !reply.done)) endReply({ interrupted: true });
        awaitingReply = false;
        replyWait = clearTimer(replyWait);
        break;
      }
      case "speech-stopped":
        personSpeaking = false;
        speechHold = clearTimer(speechHold);
        awaitingReply = true;
        bounds?.activity();
        // a commit the provider answers with no response must not hold the clock and the state forever
        replyWait = clearTimer(replyWait);
        replyWait = setTimeout(() => {
          replyWait = undefined;
          if (over || responseOpen || !awaitingReply) return;
          awaitingReply = false;
          sync();
        }, REPLY_WAIT_MS);
        break;
      case "input-transcription-completed": {
        const text = event.transcript.trim();
        if (text) context.transcript.user(text, { final: true });
        bounds?.activity();
        break;
      }
      case "response-created":
        currentResponse = event.responseId;
        responseOpen = true;
        awaitingReply = true;
        replyWait = clearTimer(replyWait);
        break;
      case "audio-transcript-delta":
      case "text-delta":
        if (cut.has(event.responseId)) break;
        agentWords(event.delta);
        bounds?.activity();
        break;
      case "response-done": {
        responseOpen = false;
        awaitingReply = false;
        if (cut.delete(event.responseId)) break;
        if (reply) {
          if (event.status === "cancelled") endReply({ interrupted: true });
          else if (event.status === "failed") endReply({ error: { code: "voice_failed", message: "The realtime model's reply failed." } });
          else if (playing) reply.done = true;
          else endReply();
        }
        flushLines();
        break;
      }
      case "session-closed":
        finish(
          connected ? "disconnected" : "error",
          connected ? undefined : "voice_failed",
          `The provider closed the session: ${event.reason}`,
        );
        return;
      case "error":
        lastError = { message: event.message, code: "voice_failed" };
        break;
      default:
        return;
    }
    sync();
  };

  // ---------- 6. start: the microphone in the press, then the endpoint, then the socket ----------
  const micReady = options
    .openMic({ ...(context.deviceId && { deviceId: context.deviceId }), sampleRate: rate, frameSize: Math.round(rate * 0.04) })
    .then((m) => {
      if (over) {
        m.stop();
        return undefined;
      }
      mic = m;
      return m;
    });

  const pump = async (m: RealtimeMicrophone): Promise<void> => {
    try {
      for await (const frame of m.frames) {
        if (over) break;
        if (snap.muted || !connected) continue;
        try {
          connection?.sendAudio(experimental_encodeRealtimeAudio(frame));
        } catch {
          // a send while the socket closes: the status change ends the session
        }
      }
    } catch {
      // the capture failed: handled below
    }
    if (!over) finish("error", "microphone_failed", "The microphone stopped.");
  };

  const run = async (): Promise<void> => {
    const info = await readInfo(options.fetchImpl, options.endpoint, abort.signal);
    if (over) return;
    if (info.enabled === false) return finish("error", "voice_not_configured", "The realtime endpoint is not configured.");
    const m = await micReady;
    if (over || !m) return;
    allowlist = Array.isArray(info.allowlist) ? info.allowlist : null;
    bounds = createSessionBounds(capLimits({ maxDurationMs: options.maxDurationMs, idleMs: options.idleMs }, info.limits), (reason) =>
      finish(reason),
    );
    sync();
    const tools = pageTools(context, { allowlist }).map((t) => ({
      type: "function" as const,
      name: t.name,
      description: t.description,
      parameters: t.inputSchema as Record<string, unknown>,
    }));
    // the AI SDK sends this as the socket's first session.update: whatever the server set at mint time is left out,
    // so its values (a transcription model, a prompt, turn detection) are not overwritten
    const sessionConfig: Record<string, unknown> = {
      ...ownConfig,
      tools,
      inputAudioTranscription: { ...ownConfig.inputAudioTranscription, language },
      outputAudioTranscription: { ...ownConfig.outputAudioTranscription },
    };
    for (const key of Array.isArray(info.fixed) ? info.fixed : []) if (key !== "tools") delete sessionConfig[key];
    connection = options.createConnection({
      model: options.model,
      // the AI SDK posts `{ sessionConfig }` here; the agent's id and the language ride in the URL
      api: { token: withQuery(options.endpoint, { agent: context.agent?.id, language }) },
      sessionConfig: sessionConfig as Partial<Experimental_RealtimeSessionConfig>,
      sampleRate: rate,
      onToolCall,
      onEvent,
      onError: (err) => {
        lastError = { message: err.message, code: codeOf(err) };
      },
      onStatus: (status) => {
        if (over) return;
        if (status === "connected") {
          if (!connected) {
            connected = true;
            bounds?.start();
            void connection?.resumePlayback().catch(() => {});
          }
          sync();
        } else if (status === "disconnected" || status === "error") {
          // a drop after the socket was open: `disconnected`; never open: it failed to start
          if (connected) finish("disconnected", undefined, lastError?.message);
          else finish("error", lastError?.code ?? "voice_failed", lastError?.message ?? "The realtime session could not start.");
        }
      },
      onPlaying: (value) => {
        if (over) return;
        playing = value;
        if (value) bounds?.activity();
        else {
          if (reply?.done) endReply();
          bounds?.activity();
          flushLines();
        }
        sync();
      },
    });
    void pump(m);
    await connection.connect({ capture: false });
  };

  micReady.catch((err) => finish("error", codeOf(err), String((err as Error)?.message ?? err)));
  run().catch((err) => {
    if (abort.signal.aborted) return;
    finish("error", codeOf(err), String((err as Error)?.message ?? err));
  });

  return {
    snapshot: () => snap,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    level: () => (!over && snap.state === "listening" && !snap.muted ? (mic?.level() ?? 0) : 0),
    mute(muted = true) {
      if (over) return;
      set({ muted });
      if (!muted) return;
      // muted mid-sentence: no frames, so no speech-stopped will come; the person is not speaking any more
      personSpeaking = false;
      speechHold = clearTimer(speechHold);
      if (!responseOpen) {
        awaitingReply = false;
        replyWait = clearTimer(replyWait);
      }
      sync();
    },
    end(reason = "user") {
      finish(reason);
    },
    ended,
  };
}
