/**
 * The connection to the provider: the AI SDK's realtime session class (D4), subclassed with its own small state
 * store as the AI SDK's React hook does. The engine talks to it through {@link RealtimeConnection} only, so tests
 * hand the engine a scripted connection instead (D40): no socket, no audio context.
 *
 * The SDK session owns the WebSocket, the credential request, the tool-call loop and the playback of the model's
 * audio (its playback measures what was heard, so a barge-in truncates the model's reply to what the person heard).
 * The microphone is the voice package's own capture: the engine sends its frames with `sendAudio`.
 */
import {
  Experimental_AbstractRealtimeSession,
  type Experimental_RealtimeSessionOptions,
  type Experimental_RealtimeState,
  type Experimental_RealtimeStatus,
} from "ai";

/** What the engine gives a connection: the SDK session's options plus where its state changes go. */
export interface RealtimeConnectionOptions extends Experimental_RealtimeSessionOptions {
  /** The connection's status: `connecting`, `connected`, `closing`, `disconnected` or `error`. */
  onStatus(status: Experimental_RealtimeStatus): void;
  /** Whether the model's audio is playing now. */
  onPlaying(playing: boolean): void;
  /** Each chunk of the model's audio the SDK will play (base64 PCM16), never a cut response's: for the output level. */
  onAudio?(audio: string): void;
}

/** The part of the SDK session the engine uses. */
export interface RealtimeConnection {
  /** Fetch the credential from `api.token`, open the socket, send the session configuration. Failures go to `onError`. */
  connect(options?: { capture?: boolean }): Promise<void>;
  /** Append base64 PCM16 audio (the microphone) to the provider's input buffer. */
  sendAudio(audio: string): void;
  /**
   * Ask the model for a reply now, with `instructions` for this reply only (what to say about a parked tool). Ignored
   * when the connection is not open.
   */
  say(instructions: string): void;
  /**
   * Ask the model for a reply now, on the session's own instructions (the follow-up to a tool result the provider
   * refused because another reply was open). Ignored when the connection is not open.
   */
  respond?(): void;
  /**
   * Replace the session's tool list (`session.update` with only `tools`): the page's tools changed. Ignored when the
   * connection is not open.
   */
  updateTools?(tools: Array<{ type: "function"; name: string; description?: string; parameters: Record<string, unknown> }>): void;
  /**
   * The person talked over response `responseId`: cancel it at the provider and play none of its audio still to come
   * (the SDK already stopped what was playing and truncated the reply to what was heard).
   */
  cancel(responseId: string): void;
  /** Unlock playback (an `AudioContext` created after the press may start suspended). */
  resumePlayback(): Promise<void>;
  /** Close the socket, stop playback and release the session's audio. Idempotent. */
  disconnect(): void;
}

/** Makes the connection a session uses. Default: {@link createSdkConnection}. Tests pass a scripted one. */
export type CreateRealtimeConnection = (options: RealtimeConnectionOptions) => RealtimeConnection;

/** The AI SDK's realtime session with the engine's state callbacks. */
class SdkRealtimeSession extends Experimental_AbstractRealtimeSession {
  // assigned after super(): the base never calls setState from its constructor, and the guard keeps that safe anyway
  private listener: Pick<RealtimeConnectionOptions, "onStatus" | "onPlaying"> | undefined;

  constructor(options: RealtimeConnectionOptions) {
    const { onStatus, onPlaying, onAudio: _onAudio, ...sdk } = options;
    super(sdk);
    this.listener = { onStatus, onPlaying };
  }

  protected setState<K extends keyof Experimental_RealtimeState>(key: K, value: Experimental_RealtimeState[K]): void {
    if (key === "status") this.listener?.onStatus(value as Experimental_RealtimeStatus);
    else if (key === "isPlaying") this.listener?.onPlaying(value as boolean);
  }
}

/** The SDK session's private event handler, wrapped to drop a cut response's late audio (see `cancel`). */
export type ServerEventHandler = (event: { type: string; responseId?: string }, attempt: unknown) => Promise<void>;

/**
 * `handle` (the SDK session's server-event entry) that never sees an audio delta of a response in `dropped`: the
 * person talked over it, so none of its audio still arriving is played. A dropped response is forgotten when it ends.
 * Exported for the SDK test.
 */
export function dropCutAudio(handle: ServerEventHandler, dropped: Set<string>, onAudio?: (audio: string) => void): ServerEventHandler {
  return (event, attempt) => {
    if (event.type === "audio-delta" && event.responseId && dropped.has(event.responseId)) return Promise.resolve();
    if (event.type === "audio-delta") {
      const delta = (event as { delta?: unknown }).delta;
      if (typeof delta === "string") {
        try {
          onAudio?.(delta);
        } catch {
          // a meter never breaks playback
        }
      }
    }
    if (event.type === "response-done" && event.responseId) dropped.delete(event.responseId);
    return handle(event, attempt);
  };
}

/** A {@link RealtimeConnection} on the AI SDK's `Experimental_AbstractRealtimeSession`. */
export function createSdkConnection(options: RealtimeConnectionOptions): RealtimeConnection {
  const session = new SdkRealtimeSession(options);
  // responses the person talked over: their audio deltas still arriving are dropped before the SDK plays them. The
  // SDK has no hook for this; `handleServerEvent` is its one entry for server events (pinned by realtime-sdk.test.ts).
  const dropped = new Set<string>();
  const internals = session as unknown as { handleServerEvent?: ServerEventHandler };
  const handle = internals.handleServerEvent?.bind(session);
  if (handle) internals.handleServerEvent = dropCutAudio(handle, dropped, options.onAudio);
  return {
    connect: (connectOptions) => session.connect(connectOptions ?? {}),
    sendAudio: (audio) => session.sendAudio(audio),
    say: (instructions) => {
      try {
        void session.sendEvent({ type: "response-create", options: { instructions } }).catch(() => {});
      } catch {
        // not open (closing, failed): nothing to say
      }
    },
    updateTools: (tools) => {
      try {
        void session.sendEvent({ type: "session-update", config: { tools } }).catch(() => {});
      } catch {
        // not open: the next session starts with the page's tools anyway
      }
    },
    respond: () => {
      try {
        void session.sendEvent({ type: "response-create" }).catch(() => {});
      } catch {
        // not open: nothing to ask
      }
    },
    cancel: (responseId) => {
      dropped.add(responseId);
      try {
        void session.sendEvent({ type: "response-cancel" }).catch(() => {});
      } catch {
        // not open: nothing to cancel
      }
    },
    resumePlayback: () => session.resumePlayback(),
    disconnect: () => session.disconnect(),
  };
}
