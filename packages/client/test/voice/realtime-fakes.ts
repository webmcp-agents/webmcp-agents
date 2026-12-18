/**
 * A scripted realtime connection, microphone and endpoint for the hosted engine's tests (D40): no socket, no audio
 * context, no network. The test plays the provider's side by hand.
 */
import type { Experimental_RealtimeModel, Experimental_RealtimeServerEvent } from "ai";
import { createAsyncQueue } from "../../src/voice/audio";
import type { RealtimeMicrophone } from "../../src/voice/realtime";
import type { RealtimeConnection, RealtimeConnectionOptions } from "../../src/voice/realtime/session";

/** A turn-based model that connects with a credential, as `openai.experimental_realtime(…)` is. */
export const fakeModel = (overrides: Partial<Experimental_RealtimeModel> = {}): Experimental_RealtimeModel =>
  ({
    specificationVersion: "v4",
    provider: "openai",
    modelId: "gpt-realtime",
    capabilities: { conversation: "turn-based", transports: ["websocket"], connections: ["client-secret-websocket"] },
    getWebSocketConfig: ({ token, url }: { token: string; url: string }) => ({ url, protocols: [token] }),
    parseServerEvent: (raw: unknown) => raw as Experimental_RealtimeServerEvent,
    serializeClientEvent: (event: unknown) => event,
    buildSessionConfig: (config: unknown) => config,
    ...overrides,
  }) as Experimental_RealtimeModel;

export interface ScriptedConnection extends RealtimeConnection {
  readonly options: RealtimeConnectionOptions;
  readonly audio: string[];
  readonly said: string[];
  /** Plain replies the engine asked for (a tool's follow-up). */
  readonly responds: number;
  /** Responses the engine cancelled (a barge-in). */
  readonly cancelled: string[];
  readonly disconnects: number;
  /** Every tool list the engine sent mid-session (`session.update`), by name. */
  readonly toolUpdates: string[][];
  /** The provider sends an event. */
  emit(event: Experimental_RealtimeServerEvent): void;
  /** The SDK reports a status. */
  status(status: Parameters<RealtimeConnectionOptions["onStatus"]>[0]): void;
  /** The SDK's playback starts or stops. */
  playing(value: boolean): void;
  /** The SDK reports an error (a socket that closed with a reason). */
  fail(message: string): void;
  /** The model calls a tool; resolves with what the engine answered. */
  toolCall(toolName: string, args: unknown, toolCallId?: string): Promise<unknown>;
}

/** Records every connection the engine makes. `autoConnect` (default true): `connect()` reports `connected`. */
export function scriptedConnections(autoConnect = true) {
  const made: ScriptedConnection[] = [];
  const create = (options: RealtimeConnectionOptions): RealtimeConnection => {
    let disconnects = 0;
    let responds = 0;
    let open = false;
    const conn: ScriptedConnection = {
      options,
      audio: [],
      said: [],
      cancelled: [],
      toolUpdates: [],
      updateTools(tools) {
        conn.toolUpdates.push(tools.map((t) => t.name));
      },
      get disconnects() {
        return disconnects;
      },
      get responds() {
        return responds;
      },
      respond() {
        responds++;
      },
      async connect() {
        options.onStatus("connecting");
        if (autoConnect) {
          open = true;
          options.onStatus("connected");
        }
      },
      sendAudio(audio) {
        conn.audio.push(audio);
      },
      say(line) {
        conn.said.push(line);
      },
      cancel(responseId) {
        conn.cancelled.push(responseId);
      },
      async resumePlayback() {},
      disconnect() {
        disconnects++;
        if (open) {
          open = false;
          options.onStatus("disconnected");
        }
      },
      emit: (event) => options.onEvent?.(event),
      status(status) {
        if (status === "connected") open = true;
        options.onStatus(status);
      },
      playing: (value) => options.onPlaying(value),
      fail: (message) => options.onError?.(new Error(message)),
      toolCall: async (toolName, args, toolCallId = `call_${toolName}`) =>
        options.onToolCall?.({ toolCall: { toolCallId, toolName, args } }),
    };
    made.push(conn);
    return conn;
  };
  return {
    create,
    made,
    get last() {
      return made.at(-1);
    },
  };
}

export interface ScriptedMicrophone extends RealtimeMicrophone {
  push(frame: Float32Array): void;
  readonly stopped: boolean;
}

/** A microphone whose frames the test pushes. `stop()` ends them, as the real capture does. */
export function scriptedMicrophones(fail?: Error) {
  const opened: ScriptedMicrophone[] = [];
  const requests: unknown[] = [];
  const open = async (request: unknown): Promise<RealtimeMicrophone> => {
    requests.push(request);
    if (fail) throw fail;
    const frames = createAsyncQueue<Float32Array>();
    let stopped = false;
    const mic: ScriptedMicrophone = {
      frames,
      level: () => 0.4,
      stop() {
        stopped = true;
        frames.end();
      },
      push: (frame) => frames.push(frame),
      get stopped() {
        return stopped;
      },
    };
    opened.push(mic);
    return mic;
  };
  return { open, opened, requests };
}

/** A manifest whose realtime entry is `realtime`. */
const manifestWith = (realtime: unknown) => ({
  version: 1,
  agents: [],
  chat: { enabled: false },
  transcription: { enabled: false },
  speech: { enabled: false },
  realtime,
  telemetry: { enabled: false },
  session: { required: false },
});

/** The agent server, stubbed: its manifest's realtime entry is `info`, and every other request answers `info` too. */
export function endpointInfo(
  info: unknown = { enabled: true, limits: { maxDurationMs: 600_000, idleMs: 60_000 }, allowlist: null },
  status = 200,
) {
  const urls: string[] = [];
  const fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    // the agent server's manifest at the default path, the route's entry being `info`
    const body = String(input) === "/api/agents" ? manifestWith(info) : info;
    // a plain stand-in: a real Response's body stream may wait on timers the bounds tests fake
    return { ok: status < 400, status, json: async () => body } as Response;
  }) as typeof globalThis.fetch;
  return { fetch, urls };
}

/** Let queued work run (a few macrotasks: the GET's body is read asynchronously). Real timers only. */
export const settle = async (times = 3): Promise<void> => {
  for (let i = 0; i < times; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
