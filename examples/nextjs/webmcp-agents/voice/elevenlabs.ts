/**
 * Voice mode on an ElevenLabs agent: app code on the chat's `VoiceEngine` contract, offered only when the server has
 * ELEVENLABS_AGENT_ID (app/layout.tsx). The person talks with the store's ElevenLabs agent over WebRTC
 * (`@elevenlabs/client`, loaded only when a session starts). The agent, its model and its prompt live on ElevenLabs:
 * the agent server's model, instructions and skills do not apply. The page's tools are reached through the two bridge
 * tools (`page_tools`, `call_page_tool`) that scripts/setup-elevenlabs.ts registered on the agent; their handlers run
 * here, through the same runner as the hosted realtime engine (`runBridgeTool` from `@webmcp-agents/client/voice/realtime`):
 * the cursor, the cards, the allowlist and the confirm gate all apply. Both sides' words become the chat's messages.
 * The conversation token comes from app/api/elevenlabs/route.ts, so the browser never holds the API key.
 *
 * `@elevenlabs/client` facts used here (checked 2026-12-10 against the docs and the installed 1.40 types):
 * - `Conversation.startSession({ conversationToken, connectionType: "webrtc", clientTools, onConnect, onDisconnect,
 *   onError, onMessage, onModeChange, onInterruption, inputDeviceId })`; a public agent takes `agentId` instead of a
 *   token (https://elevenlabs.io/docs/eleven-agents/libraries/java-script).
 * - `clientTools` holds handlers only; each returns the result the agent reads (a non-string is JSON-encoded), and the
 *   tool must also exist on the agent (https://elevenlabs.io/docs/agents-platform/customization/tools/client-tools).
 * - `onMessage` gets `{ message, role: "user" | "agent", event_id }` per finished transcript or reply; `onModeChange` gets
 *   `{ mode: "speaking" | "listening" }`; `onDisconnect` gets `{ reason: "user" | "agent" | "error", … }`.
 * - `setMicMuted`, `getInputVolume` (0–1), `sendContextualUpdate`, `endSession` on the conversation.
 * - The docs ask for the microphone (`getUserMedia`) before `startSession`, in the person's gesture.
 */
import type { ChatErrorCode } from "@webmcp-agents/client/chat";
import type {
  AdapterStatus,
  ToolOutput,
  VoiceContext,
  VoiceEnd,
  VoiceEndReason,
  VoiceEngine,
  VoiceSession,
  VoiceSessionSnapshot,
  VoiceState,
} from "@webmcp-agents/client";
import {
  type AllowedPageTool,
  CALL_PAGE_TOOL,
  capLimits,
  createSessionBounds,
  PAGE_TOOLS,
  resultForModel,
  runBridgeTool,
  type SessionBounds,
  type SessionLimits,
  textResult,
} from "@webmcp-agents/client/voice/realtime";

/** The app's route that answers the conversation token (app/api/elevenlabs/route.ts). */
const DEFAULT_ELEVENLABS_ENDPOINT = "/api/elevenlabs";

/** The package this engine loads when a session starts. */
const ELEVENLABS_CLIENT_PACKAGE = "@elevenlabs/client";

/** How long the engine waits for the agent's reply after the person spoke before it stops showing "thinking", in ms. */
const ELEVENLABS_REPLY_WAIT_MS = 15_000;

// ---------- the slice of @elevenlabs/client this engine uses ----------

/** The callbacks and options of `Conversation.startSession` this engine passes. */
interface ElevenLabsSessionOptions {
  /** A private agent: the token from the app's endpoint. */
  conversationToken?: string;
  /** A public agent: its id (no endpoint). */
  agentId?: string;
  connectionType: "webrtc";
  inputDeviceId?: string;
  clientTools: Record<string, (parameters: unknown) => Promise<string>>;
  onConnect?: (props: { conversationId: string }) => void;
  onDisconnect?: (details: { reason: "user" | "agent" | "error"; message?: string }) => void;
  onError?: (message: string, context?: unknown) => void;
  onMessage?: (props: { message: string; role: "user" | "agent"; event_id?: number }) => void;
  onModeChange?: (props: { mode: "speaking" | "listening" }) => void;
  onInterruption?: (props: { event_id: number }) => void;
}

/** The conversation `startSession` resolves with (the methods this engine calls). */
interface ElevenLabsConversation {
  endSession(): Promise<void>;
  setMicMuted(muted: boolean): void;
  getInputVolume(): number;
  sendContextualUpdate(text: string): void;
}

/** `@elevenlabs/client`, as far as this engine reads it. */
interface ElevenLabsClientModule {
  Conversation: { startSession(options: ElevenLabsSessionOptions): Promise<ElevenLabsConversation> };
}

/** Options for {@link createElevenLabsVoice}. */
interface ElevenLabsVoiceOptions {
  /**
   * The ElevenLabs agent to talk with, e.g. `"agent_01…"`. With an endpoint it is sent to it (which must list it);
   * absent, the endpoint picks its first agent. Without an endpoint (`endpoint: false`) it is required: the agent must
   * then be public.
   */
  agentId?: string;
  /**
   * The app's ElevenLabs route (app/api/elevenlabs/route.ts): GET reads whether it
   * is set up, its bounds and its allowlist; POST answers a conversation token, so the browser never holds the API key.
   * `false` connects to a public agent by `agentId` with no endpoint (no allowlist, the engine's own bounds). Default
   * `"/api/elevenlabs"`.
   */
  endpoint?: string | false;
  /** The longest session, in ms, capped by the endpoint's own limit. Default 600000 (10 minutes). */
  maxDurationMs?: number;
  /** Silence from both sides that ends the session, in ms, capped by the endpoint's own limit. Default 60000. */
  idleMs?: number;
  /** The engine's id. Default `"elevenlabs"`. */
  id?: string;
  /** Shown when the chat names the engine. Default: the chat's own words. */
  label?: string;
  /** The `fetch` the endpoint's requests go through. Default `fetch`. */
  fetch?: typeof fetch;
  /** Test seam: loads `@elevenlabs/client`. Default: a literal `import("@elevenlabs/client")`. */
  loadClient?: () => Promise<ElevenLabsClientModule>;
  /** Test seam: asks for the microphone in the person's press. Default `navigator.mediaDevices.getUserMedia`. */
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
}

/** What the route's GET answers (`ElevenLabsInfo` in app/api/elevenlabs/route.ts); every field optional here. */
interface EndpointInfo {
  enabled?: boolean;
  limits?: Partial<SessionLimits>;
  allowlist?: AllowedPageTool[] | null;
}

const READY: AdapterStatus = { state: "ready" };
const NOT_CONFIGURED: AdapterStatus = {
  state: "unavailable",
  reason: "Voice mode isn't set up on this site.",
  code: "voice_not_configured",
};
const MISSING_PACKAGE = `ElevenLabs voice mode needs the "${ELEVENLABS_CLIENT_PACKAGE}" package: install it with \`pnpm add ${ELEVENLABS_CLIENT_PACKAGE}\`.`;
const NO_PACKAGE: AdapterStatus = { state: "unavailable", reason: MISSING_PACKAGE, code: "voice_unavailable" };

/** A failure with a catalog code. */
class ElevenLabsVoiceError extends Error {
  constructor(
    message: string,
    readonly code: ChatErrorCode,
  ) {
    super(message);
    this.name = "ElevenLabsVoiceError";
  }
}

/** The catalog code for an HTTP status from the endpoint. */
function codeForStatus(status: number): ChatErrorCode {
  if (status === 503) return "voice_not_configured";
  if (status === 429) return "rate_limited";
  return "voice_failed";
}

/** The catalog code a failure carries, else `voice_failed`. */
function codeOf(err: unknown): ChatErrorCode {
  const own = (err as { code?: unknown } | null)?.code;
  if (typeof own === "string" && (own.startsWith("microphone_") || own.startsWith("voice_") || own === "rate_limited"))
    return own as ChatErrorCode;
  return "voice_failed";
}

/** A `getUserMedia` failure as the chat's microphone codes (the same mapping as this package's capture). */
function microphoneFailure(err: unknown): ElevenLabsVoiceError {
  const name = (err as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError")
    return new ElevenLabsVoiceError("Microphone access was refused.", "microphone_blocked");
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError")
    return new ElevenLabsVoiceError("No microphone was found.", "microphone_missing");
  return new ElevenLabsVoiceError(`The microphone could not be opened: ${String((err as Error)?.message ?? err)}`, "microphone_failed");
}

/** Page-supplied text for a line the agent reads: control characters out, capped. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching control characters is the point
const clean = (text: string): string => text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 300);

/** The context the agent is given when a tool parks on the person's click (R-VOICE-5): speech never confirms. */
function elevenLabsConfirmationNote(prompt: string): string {
  return `Waiting for the person's confirmation: ${JSON.stringify(clean(prompt))}. Tell them in one short sentence what needs confirming and that they must click Confirm on the page or in the chat; saying yes does not confirm it. The tool's real result arrives later as a context update once they decide: do not call the tool again meanwhile, and do not say it is done before then.`;
}

/** The silent context update that delivers a confirmed (or refused) call's real result once its gate resolves. */
const outcomeNote = (result: string): string =>
  `The tool that was waiting for the person's confirmation has finished. Its result: ${result}`;

/**
 * A bridge tool's answer for the agent. The `page_tools` listing is JSON already bounded by `BRIDGE_LIMITS` (48 tools,
 * cut descriptions, no oversized schema): passed whole, since cutting it at the text limit would break the JSON. Every
 * other result goes through `resultForModel`.
 */
function forModel(name: string, output: ToolOutput): string {
  const listing = name === PAGE_TOOLS && !output.isError && output.content[0]?.type === "text" ? output.content[0].text : undefined;
  return typeof listing === "string" ? listing : resultForModel(output);
}

/** Stops every track: the browser's recording indicator goes off. */
const release = (stream: MediaStream | undefined): void => {
  for (const track of stream?.getTracks() ?? []) track.stop();
};

/**
 * `call_page_tool`'s input as the bridge takes it. ElevenLabs' schema cannot hold a free-form object, so
 * scripts/setup-elevenlabs.ts declares `arguments` as JSON text: parsed here. Answers an error line for text that is not a
 * JSON object.
 */
function bridgeInput(name: string, parameters: unknown): { input: unknown } | { error: string } {
  if (name !== CALL_PAGE_TOOL || typeof parameters !== "object" || parameters === null) return { input: parameters ?? {} };
  const p = parameters as { name?: unknown; arguments?: unknown };
  if (typeof p.arguments !== "string") return { input: p };
  const text = p.arguments.trim();
  if (!text) return { input: { ...p, arguments: {} } };
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return { input: { ...p, arguments: parsed } };
  } catch {
    // answered below
  }
  return { error: 'Error [invalid_input]: call_page_tool\'s "arguments" must be a JSON object as text, e.g. "{\\"qty\\": 2}".' };
}

/**
 * Voice mode on an ElevenLabs agent (D36, R-VOICE-4, R-VOICE-10). Pass it to `<AgentChat voice={…} />`.
 *
 * Run scripts/setup-elevenlabs.ts once first: it registers the bridge tools on the agent. The agent's model and prompt
 * are the ones set on ElevenLabs; the agent server's model, instructions and skills do not apply.
 *
 * A session: the microphone is asked for in the person's press, `@elevenlabs/client` is loaded, the endpoint's GET
 * gives the bounds and the allowlist and its POST a conversation token, then the conversation starts over WebRTC.
 * `page_tools` lists the page's tools now and `call_page_tool` runs one under the cursor (only the tools the page's
 * agent and the server's allowlist allow); a confirm-gated tool waits for the person's click, and the agent is told so.
 * Both sides' words go to `context.transcript`.
 *
 * Ends with `user` / `closed` (the chat), `idle` / `max-duration` (the bounds), `disconnected` (the conversation
 * dropped or the agent ended it) or `error` (it could not start: `code` says why, `voice_unavailable` when
 * `@elevenlabs/client` is not installed). Every way out ends the conversation, which releases the microphone.
 *
 * @example
 * const voice = createElevenLabsVoice();   // the agent app/api/elevenlabs names, its token from there
 */
export function createElevenLabsVoice(options: ElevenLabsVoiceOptions = {}): VoiceEngine {
  const endpoint = options.endpoint === false ? false : (options.endpoint ?? DEFAULT_ELEVENLABS_ENDPOINT);
  if (endpoint === false && !options.agentId)
    throw new TypeError("[web-agents/voice] createElevenLabsVoice without an endpoint needs agentId (a public ElevenLabs agent).");
  const fetchImpl = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const loadClient = options.loadClient ?? (() => import("@elevenlabs/client") as unknown as Promise<ElevenLabsClientModule>);
  const getUserMedia =
    options.getUserMedia ??
    ((constraints: MediaStreamConstraints) => {
      const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
      if (!media?.getUserMedia) return Promise.reject(new ElevenLabsVoiceError("This browser offers no microphone.", "microphone_missing"));
      return media.getUserMedia(constraints);
    });

  // ---------- availability: one GET on the first subscriber; a missing package once a session found it ----------
  let status = READY;
  let checked = false;
  const statusListeners = new Set<() => void>();
  const setStatus = (next: AdapterStatus): void => {
    if (status === next) return;
    status = next;
    for (const l of [...statusListeners]) l();
  };
  const check = (): void => {
    if (checked || endpoint === false) return;
    checked = true;
    void readInfo(fetchImpl, endpoint)
      .then((info) => {
        if (info.enabled === false && status === READY) setStatus(NOT_CONFIGURED);
      })
      .catch(() => {
        // the session reports it when it starts
      });
  };

  return {
    id: options.id ?? "elevenlabs",
    ...(options.label !== undefined && { label: options.label }),
    status: () => status,
    subscribe(listener) {
      statusListeners.add(listener);
      check();
      return () => statusListeners.delete(listener);
    },
    start: (context) => startSession(context, { ...options, endpoint, fetchImpl, loadClient, getUserMedia, setStatus }),
  };
}

/** The endpoint's GET. Throws with a catalog code when it answers an error. */
async function readInfo(fetchImpl: typeof fetch, endpoint: string, signal?: AbortSignal): Promise<EndpointInfo> {
  const res = await fetchImpl(endpoint, { method: "GET", headers: { accept: "application/json" }, ...(signal && { signal }) });
  if (!res.ok) throw new ElevenLabsVoiceError(`The ElevenLabs endpoint answered ${res.status}.`, codeForStatus(res.status));
  return ((await res.json().catch(() => ({}))) ?? {}) as EndpointInfo;
}

/** The endpoint's POST: a conversation token. */
async function readToken(fetchImpl: typeof fetch, endpoint: string, agentId: string | undefined, signal: AbortSignal): Promise<string> {
  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(agentId ? { agentId } : {}),
    signal,
  });
  if (!res.ok) throw new ElevenLabsVoiceError(`The ElevenLabs endpoint answered ${res.status}.`, codeForStatus(res.status));
  const body = (await res.json().catch(() => ({}))) as { token?: unknown };
  if (typeof body.token !== "string" || !body.token)
    throw new ElevenLabsVoiceError("The ElevenLabs endpoint answered no token.", "voice_failed");
  return body.token;
}

interface Resolved extends ElevenLabsVoiceOptions {
  endpoint: string | false;
  fetchImpl: typeof fetch;
  loadClient: () => Promise<ElevenLabsClientModule>;
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  setStatus: (status: AdapterStatus) => void;
}

let sessions = 0;

/** One session. Called in the person's press: the microphone is asked for before anything is awaited. */
function startSession(context: VoiceContext, options: Resolved): VoiceSession {
  const sessionKey = `elevenlabs-${(++sessions).toString(36)}-${Date.now().toString(36)}`;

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
  let awaitingReply = false;
  let toolsRunning = 0;
  let replyOpen = false;
  /** The open reply already holds the agent's words (the next message of the same turn is joined with a space). */
  let replyWords = false;
  let calls = 0;
  let lastError: string | undefined;
  /** The last interrupted response's event id: an agent message at or before it arrived late (the SDK drops its audio). */
  let cutAt = Number.NEGATIVE_INFINITY;
  let allowlist: AllowedPageTool[] | null = null;
  let stream: MediaStream | undefined;
  let conversation: ElevenLabsConversation | undefined;
  let bounds: SessionBounds | undefined;
  let replyWait: ReturnType<typeof setTimeout> | undefined;
  const held = new Map<string, () => void>();
  const ours = new Set<string>();
  const announced = new Set<string>();
  const abort = new AbortController();

  const derive = (): VoiceState => {
    if (over) return "ended";
    if (!connected) return "connecting";
    if (playing) return "speaking";
    if (toolsRunning > 0 || awaitingReply) return "thinking";
    return "listening";
  };
  const holdIf = (key: string, on: boolean): void => {
    if (!bounds) return;
    const releaseHold = held.get(key);
    if (on && !releaseHold) held.set(key, bounds.hold());
    else if (!on && releaseHold) {
      held.delete(key);
      releaseHold();
    }
  };
  /** Recompute the state, and what holds the idle clock: the agent speaking, a tool or the agent working. */
  const sync = (): void => {
    holdIf("playing", playing);
    holdIf("working", toolsRunning > 0 || awaitingReply);
    set({ state: derive() });
  };
  const stopWaiting = (): void => {
    if (replyWait !== undefined) clearTimeout(replyWait);
    replyWait = undefined;
    awaitingReply = false;
  };

  // ---------- 2. the conversation: both sides' words ----------
  const endReply = (end?: Parameters<VoiceContext["transcript"]["endReply"]>[0]): void => {
    if (!replyOpen) return;
    replyOpen = false;
    replyWords = false;
    context.transcript.endReply(end);
  };

  // ---------- 3. ending: every way out ends the conversation and releases the microphone ----------
  const finish = (reason: VoiceEndReason, code?: ChatErrorCode, error?: string): void => {
    if (over) return;
    over = true;
    stopWaiting();
    bounds?.stop();
    abort.abort();
    unsubscribeTools();
    release(stream);
    stream = undefined;
    void conversation?.endSession().catch(() => {});
    // a reply cut by the end is kept as far as it was said, marked so
    endReply({ interrupted: true });
    const end: VoiceEnd = { reason, ...(code && { code }), ...(error && { error }) };
    set({ state: "ended", end });
    resolveEnded(end);
  };

  // ---------- 4. tools: the bridge's runner (the allowlist, then context.callTool under the cursor) ----------
  /** A call of ours waiting for the person's click: resolving it answers ElevenLabs at once (see the handler). */
  const parkedCalls = new Map<string, (prompt: string) => void>();
  const unsubscribeTools = context.onToolEvent((event) => {
    if (over || event.type !== "park" || !event.confirmable || !ours.has(event.id) || announced.has(event.id)) return;
    announced.add(event.id);
    parkedCalls.get(event.id)?.(event.prompt);
  });
  /**
   * A parked call keeps running on the page after ElevenLabs had its answer: its real result reaches the agent as a
   * silent context update. The idle clock waits for it, since the person is deciding.
   */
  const detach = (id: string, run: Promise<ToolOutput>): void => {
    const key = `detached-${id}`;
    holdIf(key, true);
    void run
      .then(resultForModel, (err: unknown) => `Error [failed]: ${String((err as Error)?.message ?? err)}`)
      .then((text) => {
        holdIf(key, false);
        if (over) return;
        bounds?.activity();
        try {
          conversation?.sendContextualUpdate(outcomeNote(text));
        } catch {
          // the conversation is closing: the page shows the result
        }
      });
  };
  const handler =
    (name: string) =>
    async (parameters: unknown): Promise<string> => {
      if (over) return "Error [unavailable]: The voice session has ended.";
      const id = `${sessionKey}-${++calls}`;
      ours.add(id);
      // a page call opens an assistant message for its card in the chat: this reply's, closed when the agent is done
      // speaking (listing the tools shows nothing)
      if (name === CALL_PAGE_TOOL) replyOpen = true;
      toolsRunning++;
      sync();
      try {
        const parsed = bridgeInput(name, parameters);
        if ("error" in parsed) return resultForModel(textResult(parsed.error, true, { error: { code: "invalid_input", retryable: true } }));
        const run = runBridgeTool(context, { id, name, input: parsed.input }, { allowlist });
        // a confirmation gate: an ElevenLabs agent says nothing while a client tool is open and hears no silent
        // context meanwhile, so the waiting is its answer now (it tells the person to click) and the page call goes on
        const parked = new Promise<string>((resolve) => parkedCalls.set(id, resolve));
        const first = await Promise.race([run.then((output) => ({ output })), parked.then((prompt) => ({ prompt }))]);
        if ("output" in first) return forModel(name, first.output);
        detach(id, run);
        return elevenLabsConfirmationNote(first.prompt);
      } finally {
        parkedCalls.delete(id);
        toolsRunning--;
        bounds?.activity();
        if (!over) {
          // a reply that was only this tool call closes now, unless the agent is speaking (onModeChange closes it)
          if (toolsRunning === 0 && !playing) endReply();
          sync();
        }
      }
    };

  // ---------- 5. start: the microphone in the press, then the package, the endpoint, the conversation ----------
  const constraints: MediaStreamConstraints = {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(context.deviceId && { deviceId: { exact: context.deviceId } }),
    },
    video: false,
  };
  const micReady = (
    typeof window !== "undefined" && window.isSecureContext === false
      ? Promise.reject(new ElevenLabsVoiceError("Browsers offer the microphone only to secure (https) pages.", "microphone_insecure"))
      : options
          .getUserMedia(constraints)
          .catch((err: unknown) => Promise.reject(err instanceof ElevenLabsVoiceError ? err : microphoneFailure(err)))
  ).then((s) => {
    if (over) release(s);
    else stream = s;
  });
  const clientReady = options.loadClient().catch(() => {
    options.setStatus(NO_PACKAGE);
    throw new ElevenLabsVoiceError(MISSING_PACKAGE, "voice_unavailable");
  });

  const run = async (): Promise<void> => {
    const endpoint = options.endpoint;
    let token: string | undefined;
    let limits: Partial<SessionLimits> | undefined;
    if (endpoint !== false) {
      const info = await readInfo(options.fetchImpl, endpoint, abort.signal);
      if (over) return;
      if (info.enabled === false) {
        options.setStatus(NOT_CONFIGURED);
        return finish("error", "voice_not_configured", "The ElevenLabs endpoint is not configured.");
      }
      allowlist = Array.isArray(info.allowlist) ? info.allowlist : null;
      limits = info.limits;
    }
    const client = await clientReady;
    await micReady;
    if (over) return;
    if (endpoint !== false) token = await readToken(options.fetchImpl, endpoint, options.agentId, abort.signal);
    if (over) return;
    bounds = createSessionBounds(capLimits({ maxDurationMs: options.maxDurationMs, idleMs: options.idleMs }, limits), (reason) =>
      finish(reason),
    );
    const started = await client.Conversation.startSession({
      ...(token ? { conversationToken: token } : { agentId: options.agentId! }),
      connectionType: "webrtc",
      ...(context.deviceId && { inputDeviceId: context.deviceId }),
      clientTools: { [PAGE_TOOLS]: handler(PAGE_TOOLS), [CALL_PAGE_TOOL]: handler(CALL_PAGE_TOOL) },
      onConnect: () => {
        if (over) return;
        connected = true;
        // the SDK holds its own capture now: the press's stream only had to carry the permission prompt
        release(stream);
        stream = undefined;
        bounds?.start();
        sync();
      },
      onMessage: ({ message, role, event_id }) => {
        if (over) return;
        const text = message.trim();
        if (!text) return;
        // words of a response the person already cut off are not the conversation's (R-VOICE-6)
        if (role === "agent" && typeof event_id === "number" && event_id <= cutAt) return;
        bounds?.activity();
        if (role === "user") {
          // a reply that was only a tool call, with no words after it, closes before the person's next words, so the
          // chat keeps the turns in order (R-VOICE-3)
          if (toolsRunning === 0) endReply();
          context.transcript.user(text, { final: true });
          stopWaiting();
          awaitingReply = true;
          // an answer the agent never gives must not hold the idle clock and "thinking" forever
          replyWait = setTimeout(() => {
            replyWait = undefined;
            if (over || !awaitingReply) return;
            awaitingReply = false;
            sync();
          }, ELEVENLABS_REPLY_WAIT_MS);
        } else {
          stopWaiting();
          context.transcript.agent(replyWords ? ` ${text}` : text);
          replyOpen = true;
          replyWords = true;
        }
        sync();
      },
      onModeChange: ({ mode }) => {
        if (over) return;
        playing = mode === "speaking";
        bounds?.activity();
        if (playing) stopWaiting();
        // the agent stopped speaking: its reply is over, unless a tool of this turn is still running
        else if (toolsRunning === 0) endReply();
        sync();
      },
      onInterruption: ({ event_id }) => {
        if (over) return;
        if (typeof event_id === "number") cutAt = Math.max(cutAt, event_id);
        // barge-in: the SDK stops the audio; the chat keeps what was said, marked cut (R-VOICE-6)
        playing = false;
        endReply({ interrupted: true });
        sync();
      },
      onError: (message) => {
        lastError = message;
      },
      onDisconnect: (details) => {
        if (over) return;
        const message = details.message ?? lastError;
        if (connected || details.reason === "agent") finish("disconnected", undefined, message);
        else finish("error", "voice_failed", message ?? "The ElevenLabs conversation could not start.");
      },
    });
    conversation = started;
    // the chat ended it while it was connecting: end the conversation that just opened
    if (over) {
      void started.endSession().catch(() => {});
      return;
    }
    if (snap.muted) started.setMicMuted(true);
  };

  // a microphone or package failure ends the session at once, even while the endpoint is still answering
  micReady.catch((err) => finish("error", codeOf(err), String((err as Error)?.message ?? err)));
  clientReady.catch((err) => finish("error", codeOf(err), String((err as Error)?.message ?? err)));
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
    level: () => {
      if (over || snap.state !== "listening" || snap.muted || !conversation) return 0;
      try {
        return Math.max(0, Math.min(1, conversation.getInputVolume()));
      } catch {
        return 0;
      }
    },
    mute(muted = true) {
      if (over) return;
      set({ muted });
      // muted: whatever was awaited from the person's last words no longer holds the clock or the "thinking" state
      if (muted && awaitingReply) {
        stopWaiting();
        sync();
      }
      try {
        conversation?.setMicMuted(muted);
      } catch {
        // closing
      }
    },
    end(reason = "user") {
      finish(reason);
    },
    ended,
  };
}
