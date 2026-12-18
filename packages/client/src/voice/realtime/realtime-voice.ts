/**
 * Voice mode on a hosted speech-to-speech model (D34): the person talks with the provider's realtime model directly,
 * over a socket opened with a short-lived credential from the agent server's `/realtime` route. The page's
 * tools run under the cursor through the chat (`context.callTool`), both sides' words become the chat's messages
 * (`context.transcript`), and the session ends after a pause or at its maximum length (D37).
 *
 * The model, its instructions and its tools are set by the server: the browser sends the agent's id and the page's
 * tools, nothing else. Skills and sub-agents do not apply (the model runs at the provider, not in the chat's loop).
 */
import type { AdapterStatus, ChatErrorCode } from "@webmcp-agents/core/internal";
import type {
  VoiceContext,
  VoiceEnd,
  VoiceEndReason,
  VoiceEngine,
  VoiceSession,
  VoiceSessionSnapshot,
  VoiceState,
} from "../../chat/voice-types";
import { textLanguage } from "@webmcp-agents/core/internal";
import {
  experimental_encodeRealtimeAudio,
  type Experimental_RealtimeModel,
  type Experimental_RealtimeServerEvent,
  type Experimental_RealtimeSessionConfig,
} from "ai";
import { levelOf, type Microphone, type OpenMicrophoneOptions, openMicrophone } from "../audio";
import { type AllowedPageTool, BRIDGE_TOOLS, END_CALL, PAGE_TOOLS, pageTools, resultForModel, runBridgeTool } from "../bridge";
import { capLimits, createSessionBounds, type SessionBounds, type SessionLimits } from "./bounds";
import { type CreateRealtimeConnection, createSdkConnection, type RealtimeConnection } from "./session";
import { type VoiceRoute, voiceRoute } from "../server/agent-server";
import { voiceDebugOn, voiceLog } from "../../voice-debug";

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

/**
 * The most microphone audio, in ms, kept while the socket connects and sent once it is open: the person starts talking
 * as they press, and their first words would otherwise be lost (or misheard from half a word).
 */
export const PRECONNECT_AUDIO_MS = 10_000;

/**
 * How long the agent's words and tool cards wait for the transcript of what the person just said, so the chat shows
 * the turn in order: the provider often answers (or calls a tool) before it has transcribed the question.
 */
export const TRANSCRIPT_WAIT_MS = 2_500;

/**
 * How long a tool result with no reply after it waits for the SDK's own follow-up before the engine asks for one,
 * counted from the result (or from the end of the reply open then). The SDK asks only once every call of its response
 * has a result: one call still waiting (a question in the chat the person answered out loud) kept it from asking
 * again for the rest of the session, and the provider refuses it while another reply is open (a noise turn's). Either
 * way the agent went quiet after one tool.
 */
export const TOOL_FOLLOW_UP_MS = 900;

/**
 * The longest an `end_call` waits for the agent's goodbye to be said before the session ends anyway (a reply that
 * never finishes, audio that never stops).
 */
export const END_CALL_WAIT_MS = 8_000;

/**
 * What a refused `end_call` answers the model: the person did not ask to hang up (a tool ran since they last spoke,
 * so the model is closing after a task), so the call goes on and the model asks instead.
 */
export const END_CALL_REFUSED =
  "Error [not_ended]: The call is still on. Only the person ends the call: they have not said goodbye or asked to hang up since they last spoke. Ask if there is anything else you can help with, and call end_call only after they say goodbye.";

/** The window, in ms, of one step of the agent's output level. */
const OUTPUT_LEVEL_STEP_MS = 40;

/**
 * The levels of base64 PCM16 audio at `rate`, one per {@link OUTPUT_LEVEL_STEP_MS}: what the meter shows as the
 * agent speaks. Exported for tests.
 */
export function pcm16Levels(base64: string, rate: number): number[] {
  const bin = atob(base64);
  const count = Math.floor(bin.length / 2);
  const step = Math.max(1, Math.round((rate * OUTPUT_LEVEL_STEP_MS) / 1000));
  const levels: number[] = [];
  const window = new Float32Array(step);
  for (let start = 0; start < count; start += step) {
    const n = Math.min(step, count - start);
    for (let i = 0; i < n; i++) {
      const at = (start + i) * 2;
      const v = bin.charCodeAt(at) | (bin.charCodeAt(at + 1) << 8);
      window[i] = (v >= 0x8000 ? v - 0x10000 : v) / 0x8000;
    }
    levels.push(levelOf(n === step ? window : window.subarray(0, n)));
  }
  return levels;
}

/** A provider event in the voice log (audio deltas are counted, not logged: there are hundreds a reply). */
function logEvent(event: Experimental_RealtimeServerEvent): void {
  if (!voiceDebugOn() || event.type === "audio-delta") return;
  const e = event as Record<string, unknown> & { raw?: Record<string, unknown> };
  const raw = e.raw ?? {};
  const data: Record<string, unknown> = {};
  for (const key of ["responseId", "itemId", "callId", "name", "status", "message", "code", "transcript", "rawType", "reason"])
    if (e[key] !== undefined) data[key] = e[key];
  if (event.type === "response-done") data.details = (raw.response as { status_details?: unknown } | undefined)?.status_details;
  if (event.type === "custom") data.error = (raw as { error?: unknown }).error;
  voiceLog("realtime", `event:${event.type}`, data);
}

/**
 * Provider error codes that are part of a normal conversation, never shown: a reply asked for while another is open
 * (the engine asks again once it ends), a cancel with nothing to cancel (the reply ended first), a truncate of audio
 * already shorter than asked.
 */
const BENIGN_ERRORS = new Set(["conversation_already_has_active_response", "response_cancel_not_active", "invalid_value"]);

/** The catalog code for a provider's failed reply (`response.done` with `status: "failed"`) or its `error` event. */
export function providerErrorCode(code: unknown, type?: unknown): ChatErrorCode {
  const text = `${String(code ?? "")} ${String(type ?? "")}`;
  if (/rate_limit/.test(text)) return "rate_limited";
  // "credit_balance_exhausted": an OpenAI account with no credit left (the socket then closes with code 1013)
  if (/insufficient_quota|billing|quota|credit/.test(text)) return "provider_limit";
  if (/invalid_api_key|authentication|unauthorized|permission/.test(text)) return "provider_auth";
  return "voice_failed";
}

/** A session's tool definitions as the provider takes them: the page's tools now, then the bridge tools. */
function sessionTools(context: VoiceContext, allowlist: AllowedPageTool[] | null) {
  return [
    ...pageTools(context, { allowlist }).map((t) => ({
      type: "function" as const,
      name: t.name,
      description: t.description,
      parameters: (t.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>,
    })),
    ...BRIDGE_TOOLS.map((t) => ({ type: "function" as const, name: t.name, description: t.description, parameters: { ...t.parameters } })),
  ];
}

/** The microphone as the engine reads it: `@webmcp-agents/client/voice`'s capture, or a test's stand-in. */
export type RealtimeMicrophone = Pick<Microphone, "frames" | "level" | "stop">;

/** Options for {@link realtimeEngine}. */
export interface RealtimeVoiceOptions {
  /**
   * The provider's realtime model, built in app code so this package imports no provider SDK:
   * `openai.experimental_realtime("gpt-realtime")` or `google.experimental_realtime("…")` (xAI is kept off by the endpoint).
   * It must be turn-based and connect over a client-secret WebSocket (the AI SDK's token flow); otherwise this throws.
   * Creating it is safe in the browser: it holds no key.
   */
  model: Experimental_RealtimeModel;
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
  /** The `fetch` the agent server's manifest is read through without a provider (the AI SDK session posts with the global one). Default `fetch`. */
  fetch?: typeof fetch;
  /** Test seam: makes the provider connection. Default: the AI SDK's realtime session. */
  connection?: CreateRealtimeConnection;
  /** Test seam: opens the microphone. Default `openMicrophone` from this package's audio module. */
  openMicrophone?: (options: OpenMicrophoneOptions) => Promise<RealtimeMicrophone>;
}

/** What the endpoint's GET answers (`RealtimeEndpointInfo` in `@webmcp-agents/server`); every field optional here. */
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
  // the server's key was refused by the provider (the AI SDK keeps only the status of the credential's answer)
  if (status === 424) return "provider_auth";
  if (status === 429) return "rate_limited";
  return "voice_failed";
}

/** The catalog code for a failure (a `MicrophoneError`'s own code, the AI SDK's "Failed to fetch realtime setup: 503"). */
function codeOf(err: unknown): ChatErrorCode {
  const own = (err as { code?: unknown } | null)?.code;
  if (typeof own === "string" && (own.startsWith("microphone_") || own.startsWith("voice_") || own === "rate_limited"))
    return own as ChatErrorCode;
  const message = String((err as Error)?.message ?? "");
  const status = /realtime setup: (\d{3})/.exec(message)?.[1];
  // the socket's close reason names the provider's code ("code 1013: insufficient_quota.credit_balance_exhausted")
  return status ? codeForStatus(Number(status)) : providerErrorCode(message);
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

/**
 * The one-reply instruction when a tool parks on the person's click (R-VOICE-5): the model says it; speech never confirms.
 * A reply's own instructions replace the session's for that reply (OpenAI), so the line names the language itself:
 * without it the model guessed one from the conversation (an address in Riyadh) and answered in Arabic to an English
 * speaker, and the conversation followed.
 */
export function confirmationLine(prompt: string, language = "en"): string {
  const code = JSON.stringify(language.split("-")[0]!.toLowerCase());
  return `A tool is waiting for the person's confirmation: ${JSON.stringify(clean(prompt))}. In one short sentence, in the language whose code is ${code} (the one the person speaks), say what needs confirming and that they must click Confirm on the page or in the chat; saying yes does not confirm it. Do not call any tool in this reply.`;
}

/**
 * Voice mode on a hosted realtime model (D34, R-VOICE-4, R-VOICE-8, R-VOICE-9). `@webmcp-agents/client/chat` builds it when the agent
 * server's manifest offers realtime voice (`voice.realtime` on the server); not for app code.
 *
 * A session: the microphone opens in the person's press (this package's capture, echo-cancelled), the endpoint's
 * GET gives the bounds and the allowlist, the AI SDK's realtime session posts the page's tools to the endpoint (the
 * agent's id in the URL) and connects with the credential it answers. Tool calls run through `context.callTool`, the
 * bridge tools reach tools that appeared later (`page_tools`, `call_page_tool`), `end_call` hangs up once the goodbye
 * has been said, and both sides' transcripts go to `context.transcript`. A tool that parks on a confirmation makes the model say a click is needed; nothing it hears
 * confirms it.
 *
 * Ends with `user` / `closed` (the chat), `agent` (the model called `end_call`, once its goodbye was said), `idle` /
 * `max-duration` (the bounds), `disconnected` (the connection dropped after it was open) or `error` (it could not
 * start: `code` says why). Every way out releases the
 * microphone, stops playback and keeps the conversation.
 *
 * @internal
 */
export function realtimeEngine(options: RealtimeVoiceOptions): VoiceEngine {
  const { model } = options;
  const connections = model.capabilities?.connections ?? ["client-secret-websocket"];
  if (model.capabilities?.conversation === "continuous" || !connections.includes("client-secret-websocket") || !model.getWebSocketConfig) {
    throw new TypeError(
      `[web-agents/voice] Realtime voice needs a turn-based realtime model that connects with a short-lived credential (the AI SDK's token flow); ${model.provider}/${model.modelId} does not.`,
    );
  }
  // the provider's `{endpoint}/realtime`
  const route = voiceRoute("realtime", options.fetch);
  const createConnection = options.connection ?? createSdkConnection;
  const openMic = options.openMicrophone ?? openMicrophone;

  // ---------- availability: one GET, on the first subscriber ----------
  let status = READY;
  let checked = false;
  const statusListeners = new Set<() => void>();
  const check = (): void => {
    if (checked) return;
    checked = true;
    void readInfo(route)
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
    start: (context) => startSession(context, { ...options, route, createConnection, openMic }),
  };
}

/** The endpoint's GET. Throws a `RealtimeError` with a catalog code when it answers an error. */
async function readInfo(route: VoiceRoute, signal?: AbortSignal): Promise<EndpointInfo> {
  const res = await route.info({ headers: { accept: "application/json" }, ...(signal && { signal }) });
  if (!res.ok) throw new RealtimeError(`The realtime endpoint answered ${res.status}.`, codeForStatus(res.status));
  return ((await res.json().catch(() => ({}))) ?? {}) as EndpointInfo;
}

interface Resolved extends RealtimeVoiceOptions {
  route: VoiceRoute;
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
  const outputRate = ownConfig.outputAudioFormat?.rate ?? REALTIME_SAMPLE_RATE;
  /** The agent's audio as levels, one per step, from where its playback started. */
  const outputLevels: number[] = [];
  let outputStart = 0;
  const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const language = context.language.split("-")[0]!.toLowerCase();
  /** The language the person speaks: their last words' script, else the page's (lines the engine asks for use it). */
  let spoken = language;

  // ---------- 1. state ----------
  let snap: VoiceSessionSnapshot = { state: "connecting", muted: false };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<VoiceSessionSnapshot>): void => {
    const next = { ...snap, ...patch };
    if (next.state === snap.state && next.muted === snap.muted && next.end === snap.end) return;
    voiceLog("realtime", "state", { state: next.state, muted: next.muted, ...(next.end && { end: next.end }) });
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
  /**
   * This session's calls waiting on the person (a confirm gate, a chat question). They are not work under way: the
   * recorded run parked `place_order`, then the person asked for a change, and the next tool's follow-up waited for
   * the parked call forever ("Thinking…", no reply).
   */
  const parked = new Set<string>();
  /** Calls the model is waiting on that are not waiting on the person. */
  const working = (): number => toolsRunning - parked.size;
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
  /** Microphone frames captured before the socket opened (at most `PRECONNECT_AUDIO_MS`), sent once it is. */
  const early: Float32Array[] = [];
  const earlyCap = Math.max(1, Math.ceil(PRECONNECT_AUDIO_MS / 40));
  // ---------- the turn order: the person's words before the reply's ----------
  /** Turns the person ended whose transcript has not arrived yet; while any, the chat's side of the reply waits. */
  let awaitingTranscripts = 0;
  /** No transcript ever came in time and none since: the provider does not send them, so nothing waits for them. */
  let transcriptsOff = false;
  let transcriptsSeen = false;
  let transcriptWait: ReturnType<typeof setTimeout> | undefined;
  /** What waits for the transcript, in arrival order: the reply's words, its end, a tool call's card. */
  const outbox: Array<() => void> = [];
  let lastError: { message: string; code: ChatErrorCode } | undefined;
  let allowlist: AllowedPageTool[] | null = null;
  let mic: RealtimeMicrophone | undefined;
  let connection: RealtimeConnection | undefined;
  let bounds: SessionBounds | undefined;
  const held = new Map<string, () => void>();
  /** When the person started each turn (`performance.now()`), by the provider's item id: what a spoken answer needs. */
  const spokenAt = new Map<string, number>();
  /**
   * Tools that answered since the person last spoke. `end_call` after one is the model closing on its own once a
   * task is done ("Your order is placed. Have a great day!"), never the person's goodbye: it is refused.
   */
  let toolsSinceTurn = 0;
  /** The tool list the session has now, as JSON: a change sends `session.update` with the page's tools. */
  let toolsSent = "";
  const abort = new AbortController();
  /** Ceilings on the two holds that wait on the provider's events (R-VOICE-2, R-VOICE-9). */
  let replyWait: ReturnType<typeof setTimeout> | undefined;
  /** A tool's result went to the model and no reply has started since: it still needs its follow-up. */
  let followUpDue = false;
  let followUpTimer: ReturnType<typeof setTimeout> | undefined;
  let speechHold: ReturnType<typeof setTimeout> | undefined;
  /** The model called `end_call`: the session ends once nothing is open or playing (`END_CALL_WAIT_MS` at most). */
  let ending = false;
  let endingTimer: ReturnType<typeof setTimeout> | undefined;
  const clearTimer = (timer: ReturnType<typeof setTimeout> | undefined): undefined => {
    if (timer !== undefined) clearTimeout(timer);
    return undefined;
  };

  const derive = (): VoiceState => {
    if (over) return "ended";
    if (!connected) return "connecting";
    if (playing) return "speaking";
    if (working() > 0 || awaitingReply) return "thinking";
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
    holdIf("working", working() > 0 || awaitingReply || responseOpen);
    holdIf("speech", personSpeaking);
    set({ state: derive() });
  };

  // ---------- 2. the conversation: both sides' words, the person's first ----------
  const turnOpen = (): boolean => over || awaitingTranscripts === 0;
  /** Runs `step` now, or once the person's transcript is in (`TRANSCRIPT_WAIT_MS` at most). */
  const inOrder = (step: () => void): void => {
    if (turnOpen()) step();
    else outbox.push(step);
  };
  const releaseTurn = (): void => {
    awaitingTranscripts = 0;
    transcriptWait = clearTimer(transcriptWait);
    for (const step of outbox.splice(0)) step();
  };
  /** The person ended a turn: the reply's side of the chat waits for its transcript. */
  const expectTranscript = (): void => {
    if (transcriptsOff) return;
    awaitingTranscripts++;
    transcriptWait = clearTimer(transcriptWait);
    transcriptWait = setTimeout(() => {
      transcriptWait = undefined;
      if (!transcriptsSeen) transcriptsOff = true;
      releaseTurn();
    }, TRANSCRIPT_WAIT_MS);
  };
  /** The response whose words the open reply holds last: a second response in the same reply starts a paragraph. */
  let wordsFrom: string | undefined;
  const agentWords = (delta: string, responseId: string): void => {
    if (!delta) return;
    // one reply can span responses while a tool waits (the confirm line, then the words after the click): without a
    // break they ran together ("…your purchase.Your order has been placed")
    const next = reply && wordsFrom !== undefined && wordsFrom !== responseId ? `\n\n${delta}` : delta;
    reply ??= { done: false };
    wordsFrom = responseId;
    inOrder(() => context.transcript.agent(next));
  };
  const endReply = (end?: Parameters<VoiceContext["transcript"]["endReply"]>[0]): void => {
    if (!reply) return;
    reply = undefined;
    wordsFrom = undefined;
    inOrder(() => context.transcript.endReply(end));
  };
  /** A line the model should say now, or after the reply under way. */
  const say = (line: string): void => {
    if (ending) return;
    voiceLog("realtime", "say", { queued: responseOpen || playing });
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
    voiceLog("realtime", "finish", { reason, code, error });
    over = true;
    early.length = 0;
    // what waited for a transcript goes to the chat now, in order, before the reply is closed
    releaseTurn();
    replyWait = clearTimer(replyWait);
    speechHold = clearTimer(speechHold);
    followUpTimer = clearTimer(followUpTimer);
    endingTimer = clearTimer(endingTimer);
    bounds?.stop();
    abort.abort();
    unsubscribeTools();
    unsubscribeToolsChange();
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
  /**
   * A tool's result is in and no reply follows it: ask for one after {@link TOOL_FOLLOW_UP_MS}, unless a reply starts
   * first (the SDK's own request, a new turn), which sees the result already.
   */
  const armFollowUp = (): void => {
    if (over || ending || !followUpDue || responseOpen) return;
    followUpTimer = clearTimer(followUpTimer);
    followUpTimer = setTimeout(() => {
      followUpTimer = undefined;
      if (over || ending || !followUpDue || responseOpen || working() > 0) return;
      followUpDue = false;
      voiceLog("realtime", "send:follow-up");
      connection?.respond?.();
    }, TOOL_FOLLOW_UP_MS);
  };
  /** `end_call`: hang up once the goodbye under way has been said. */
  const endWhenSaid = (): void => {
    if (over || !ending || responseOpen || playing) return;
    finish("agent");
  };
  const unsubscribeTools = context.onToolEvent((event) => {
    if (over || event.type !== "park" || !calls.has(event.id)) return;
    if (!parked.has(event.id)) {
      parked.add(event.id);
      sync();
      // a reply the other calls were held for can go now
      armFollowUp();
    }
    if (!event.confirmable || announced.has(event.id)) return;
    announced.add(event.id);
    say(confirmationLine(event.prompt, spoken));
  });
  /**
   * Give the session the page's tools now when they changed (a navigation, a form that opened): the model then sees
   * the new page's tools with their schemas instead of guessing names and parameters (it called `filter_products`
   * with parameters the tool does not have, which ran unfiltered). Sent before a tool's result, so the reply that
   * follows the result already has them.
   */
  const syncTools = (): void => {
    if (over || !connected || !connection?.updateTools) return;
    const tools = sessionTools(context, allowlist);
    const next = JSON.stringify(tools);
    if (next === toolsSent) return;
    toolsSent = next;
    voiceLog("realtime", "send:tools", { names: tools.map((t) => t.name) });
    connection.updateTools(tools);
  };
  const unsubscribeToolsChange = context.onToolsChange(syncTools);
  const onToolCall = async ({ toolCall }: { toolCall: { toolCallId: string; toolName: string; args: unknown } }): Promise<unknown> => {
    if (over) return undefined;
    if (toolCall.toolName === END_CALL && toolsSinceTurn > 0) {
      // the model hanging up by itself after finishing a task: the call goes on, and the model is told why
      voiceLog("realtime", "end_call:refused", { toolsSinceTurn });
      followUpDue = true;
      armFollowUp();
      return END_CALL_REFUSED;
    }
    if (toolCall.toolName === END_CALL) {
      // no result goes back: a result would ask the model for another reply, and the call is over
      ending = true;
      followUpDue = false;
      followUpTimer = clearTimer(followUpTimer);
      pendingLines.length = 0;
      endingTimer ??= setTimeout(() => finish("agent"), END_CALL_WAIT_MS);
      // let the response that called it close first (its goodbye may still be on its way)
      setTimeout(endWhenSaid, 0);
      return undefined;
    }
    calls.add(toolCall.toolCallId);
    voiceLog("realtime", "tool:start", { id: toolCall.toolCallId, name: toolCall.toolName, args: toolCall.args });
    // the chat opened an assistant message for this call's card: it is this response's, so the response's end closes
    // it, and words said while the tool runs go after it, not into it (R-VOICE-3)
    reply ??= { done: false };
    toolsRunning++;
    sync();
    try {
      // runs at once: a transcript that arrives later goes before this call's card in the chat (the bridge places it),
      // and waiting here left a window where a new turn's response took the slot the tool's follow-up needed, so the
      // agent stopped after one tool instead of going on to the next
      const output = await runBridgeTool(
        context,
        { id: toolCall.toolCallId, name: toolCall.toolName, input: toolCall.args },
        { allowlist },
      );
      // the page_tools listing goes whole: it is JSON, already bounded by the bridge (tool count, description and
      // schema size, `omitted`), and cut at the text cap it would reach the model broken; as ElevenLabs' engine does
      voiceLog("realtime", "tool:done", {
        id: toolCall.toolCallId,
        name: toolCall.toolName,
        isError: output.isError === true,
        text: resultForModel(output).slice(0, 200),
        over,
      });
      if (!over) {
        // the tools the call left on the page (a navigation, a form) go to the session before its result does
        syncTools();
        // a chat question the person answered out loud (`spokenAnswerOutput`, their words as a string): their turn
        // already asked for a reply, a follow-up would say it twice
        const spoken = typeof (output.structuredContent as { spoken?: unknown } | undefined)?.spoken === "string";
        if (!spoken) {
          // the person's spoken answer is their own turn, not a task the model ran
          toolsSinceTurn++;
          followUpDue = true;
          // the reply that called it may have ended already: nothing else will ask for the follow-up
          armFollowUp();
        }
      }
      const listing =
        toolCall.toolName === PAGE_TOOLS && !output.isError && output.content[0]?.type === "text" ? output.content[0].text : undefined;
      return typeof listing === "string" ? listing : resultForModel(output);
    } finally {
      parked.delete(toolCall.toolCallId);
      toolsRunning--;
      if (!over) sync();
    }
  };

  /** A failed reply's error for the chat, from the provider's `status_details`. */
  const failedReply = (event: Experimental_RealtimeServerEvent): { code: ChatErrorCode; message: string } => {
    const raw = (event as { raw?: { response?: { status_details?: { error?: { code?: string; type?: string; message?: string } } } } }).raw;
    const err = raw?.response?.status_details?.error;
    return { code: providerErrorCode(err?.code, err?.type), message: err?.message ?? "The realtime model's reply failed." };
  };

  // ---------- 5. the provider's events ----------
  const onEvent = (event: Experimental_RealtimeServerEvent): void => {
    logEvent(event);
    if (over) return;
    switch (event.type) {
      case "speech-started": {
        personSpeaking = true;
        toolsSinceTurn = 0;
        if (event.itemId) spokenAt.set(event.itemId, now());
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
          voiceLog("realtime", "send:cancel", { responseId: currentResponse, playing });
          connection?.cancel(currentResponse);
          outputLevels.length = 0;
        }
        if (reply && (playing || !reply.done)) endReply({ interrupted: true });
        awaitingReply = false;
        replyWait = clearTimer(replyWait);
        break;
      }
      case "speech-stopped":
        expectTranscript();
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
        transcriptsSeen = true;
        transcriptsOff = false;
        const text = event.transcript.trim();
        const at = event.itemId ? spokenAt.get(event.itemId) : undefined;
        if (event.itemId) spokenAt.delete(event.itemId);
        if (text) {
          spoken = textLanguage(text, language);
          context.transcript.user(text, { final: true, ...(at !== undefined && { spokenAt: at }) });
        }
        if (awaitingTranscripts > 0 && --awaitingTranscripts === 0) releaseTurn();
        bounds?.activity();
        break;
      }
      case "response-created":
        // any reply from now on sees the tool results already in the conversation
        followUpDue = false;
        followUpTimer = clearTimer(followUpTimer);
        currentResponse = event.responseId;
        responseOpen = true;
        awaitingReply = true;
        replyWait = clearTimer(replyWait);
        break;
      case "audio-transcript-delta":
      case "text-delta":
        if (cut.has(event.responseId)) break;
        agentWords(event.delta, event.responseId);
        bounds?.activity();
        break;
      case "response-done": {
        responseOpen = false;
        awaitingReply = false;
        if (cut.delete(event.responseId)) break;
        // a failed reply with nothing said yet still tells the person why (a quota, a rate limit), never silence
        if (!reply && event.status === "failed") context.transcript.endReply({ error: failedReply(event) });
        if (reply) {
          if (event.status === "cancelled") endReply({ interrupted: true });
          else if (event.status === "failed") endReply({ error: failedReply(event) });
          else if (playing) reply.done = true;
          else endReply();
        }
        if (ending) {
          endWhenSaid();
          if (over) return;
          break;
        }
        flushLines();
        // a reply that was open when a tool answered (a noise turn's) has ended: if no reply follows the result soon,
        // ask for it, or the agent stops halfway through the request
        armFollowUp();
        break;
      }
      case "session-closed":
        finish(
          connected ? "disconnected" : "error",
          connected ? undefined : "voice_failed",
          `The provider closed the session: ${event.reason}`,
        );
        return;
      case "error": {
        const code = (event as { code?: unknown }).code;
        lastError = { message: event.message, code: providerErrorCode(code) };
        // part of a normal conversation: nothing to show
        if (typeof code === "string" && BENIGN_ERRORS.has(code)) break;
        context.transcript.endReply({ error: { code: providerErrorCode(code), message: event.message } });
        break;
      }
      case "custom": {
        const raw = (event as { rawType?: string; raw?: { item_id?: string; error?: { message?: string } } }).raw;
        if ((event as { rawType?: string }).rawType !== "conversation.item.input_audio_transcription.failed") return;
        // the provider heard a turn but could not write it down: the chat says so instead of dropping the turn
        if (raw?.item_id) spokenAt.delete(raw.item_id);
        context.transcript.user(context.translate("voice.mode.unheard"), { final: true });
        if (awaitingTranscripts > 0 && --awaitingTranscripts === 0) releaseTurn();
        break;
      }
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

  const send = (frame: Float32Array): void => {
    try {
      connection?.sendAudio(experimental_encodeRealtimeAudio(frame));
    } catch {
      // a send while the socket closes: the status change ends the session
    }
  };
  /** The audio kept while the socket connected, sent in order once it is open. */
  const flushEarly = (): void => {
    for (const frame of early.splice(0)) send(frame);
  };
  const pump = async (m: RealtimeMicrophone): Promise<void> => {
    try {
      for await (const frame of m.frames) {
        if (over) break;
        if (snap.muted) continue;
        if (!connected) {
          // the person talks as they press: keep it (bounded) until the socket is open
          early.push(frame);
          if (early.length > earlyCap) early.shift();
          continue;
        }
        if (early.length) flushEarly();
        send(frame);
      }
    } catch {
      // the capture failed: handled below
    }
    if (!over) finish("error", "microphone_failed", "The microphone stopped.");
  };

  const run = async (): Promise<void> => {
    const info = await readInfo(options.route, abort.signal);
    const endpoint = await options.route.url();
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
    };
    // transcription is the server's (it set the model and the prompt at mint time): an empty object here replaced its
    // prompt with the AI SDK's defaults. Only an app's own setting is sent. The language rides in the URL as a hint.
    if (!ownConfig.inputAudioTranscription) delete sessionConfig.inputAudioTranscription;
    if (!ownConfig.outputAudioTranscription) delete sessionConfig.outputAudioTranscription;
    for (const key of Array.isArray(info.fixed) ? info.fixed : []) if (key !== "tools") delete sessionConfig[key];
    connection = options.createConnection({
      model: options.model,
      // the AI SDK posts `{ sessionConfig }` here; the agent's id and the language ride in the URL
      api: { token: withQuery(endpoint, { agent: context.agent?.id, language }) },
      sessionConfig: sessionConfig as Partial<Experimental_RealtimeSessionConfig>,
      sampleRate: rate,
      onToolCall,
      onEvent,
      onError: (err) => {
        voiceLog("realtime", "sdk:error", { message: err.message });
        const code = codeOf(err);
        // the close that follows a provider error says less than the error did: keep the error's own code
        if (code !== "voice_failed" || !lastError || lastError.code === "voice_failed") lastError = { message: err.message, code };
      },
      onStatus: (status) => {
        voiceLog("realtime", "sdk:status", { status });
        if (over) return;
        if (status === "connected") {
          if (!connected) {
            connected = true;
            // the server set the session's tools from the same list when it minted the credential
            toolsSent = JSON.stringify(sessionTools(context, allowlist));
            bounds?.start();
            if (!snap.muted) flushEarly();
            void connection?.resumePlayback().catch(() => {});
          }
          sync();
        } else if (status === "disconnected" || status === "error") {
          // a drop after the socket was open: `disconnected`; never open: it failed to start
          if (connected) finish("disconnected", undefined, lastError?.message);
          // never open: wait a tick, so the error that says why (a 503 is `voice_not_configured`) lands first,
          // whether the SDK reports it before this status, after it, or as connect()'s rejection
          else
            setTimeout(() =>
              finish("error", lastError?.code ?? "voice_failed", lastError?.message ?? "The realtime session could not start."),
            );
        }
      },
      onAudio: (audio) => {
        if (over) return;
        try {
          for (const level of pcm16Levels(audio, outputRate)) outputLevels.push(level);
        } catch {
          // not base64 PCM16: no meter for it
        }
      },
      onPlaying: (value) => {
        voiceLog("realtime", "sdk:playing", { playing: value });
        if (over) return;
        playing = value;
        if (value) outputStart = now();
        else outputLevels.length = 0;
        if (value) bounds?.activity();
        else {
          if (reply?.done) endReply();
          bounds?.activity();
          if (ending) {
            endWhenSaid();
            if (over) return;
          } else flushLines();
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
    outputLevel: () => {
      if (over || !playing) return 0;
      return outputLevels[Math.floor((now() - outputStart) / OUTPUT_LEVEL_STEP_MS)] ?? 0;
    },
    mute(muted = true) {
      if (over) return;
      set({ muted });
      if (!muted) return;
      early.length = 0;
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
