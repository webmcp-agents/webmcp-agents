import { CAPTURE_CONSTRAINTS, SPEECH_FRAME_SIZE, SPEECH_SAMPLE_RATE } from "./constants";
import { createAsyncQueue } from "./queue";
import { levelOf } from "./resample";
import { CAPTURE_PROCESSOR, loadCaptureWorklet } from "./worklet";

/**
 * Why the microphone could not be opened. `microphone_blocked`: the person or the browser refused. `microphone_missing`:
 * no audio input (or not the one asked for). `microphone_insecure`: the page is not a secure context, where browsers
 * offer no microphone. `microphone_failed`: anything else (the device is busy, the audio graph failed).
 */
export type MicrophoneErrorCode = "microphone_blocked" | "microphone_missing" | "microphone_insecure" | "microphone_failed";

/** The microphone could not be opened; `code` says why, so the chat can explain it in the page's language. */
export class MicrophoneError extends Error {
  override name = "MicrophoneError";
  constructor(
    message: string,
    readonly code: MicrophoneErrorCode,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** Options for {@link openMicrophone}. */
export interface OpenMicrophoneOptions {
  /** The input to open (`MediaDeviceInfo.deviceId`). Default: the system's default microphone. */
  deviceId?: string;
  /** Aborting it stops the capture, like `stop()`. */
  signal?: AbortSignal;
  /**
   * Capture this stream instead of asking for the microphone (an app's own stream, a test's synthetic one). Its tracks
   * are still stopped when the capture stops, unless `keepTracks` is set.
   */
  stream?: MediaStream;
  /** With `stream`: leave its tracks running when the capture stops (the app owns them). Default false. */
  keepTracks?: boolean;
  /**
   * The context to run the capture graph in. Default: a new `AudioContext`, closed when the capture stops. Pass the
   * playback's context to keep one context for a whole voice session.
   */
  context?: AudioContext;
  /** The output rate. Default 16000 (`SPEECH_SAMPLE_RATE`). */
  sampleRate?: number;
  /** Samples per frame. Default 512 (`SPEECH_FRAME_SIZE`, 32 ms at 16 kHz). */
  frameSize?: number;
}

/**
 * The microphone, open (`MicrophoneCapture` in `@webmcp-agents/client/chat`): frames at the output rate, the input level, and
 * one way out that always releases the device.
 */
export interface Microphone {
  /** Mono frames of `frameSize` samples in -1…1, at `sampleRate`. Ends when the capture stops. One reader. */
  readonly frames: AsyncIterable<Float32Array>;
  /** The output rate (16000 by default). */
  readonly sampleRate: number;
  /** The stream being captured. */
  readonly stream: MediaStream;
  /** The input level now, 0–1 (0 once stopped). */
  level(): number;
  /** Stop: tracks stopped, graph disconnected, context closed (if the capture made it), `frames` ended. Idempotent. */
  stop(): void;
  /** Whether the capture has stopped, for any reason. */
  readonly stopped: boolean;
  /** Called once when the capture stops, for any reason (`stop`, the signal, the track ending, a failure). */
  onStop(listener: () => void): () => void;
}

/** Stops every track of `stream`: the browser's recording indicator goes off. */
export function releaseStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/** A `getUserMedia` failure, worded and coded. */
function microphoneError(err: unknown): MicrophoneError {
  const name = (err as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError")
    return new MicrophoneError("Microphone access was refused.", "microphone_blocked", { cause: err });
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError")
    return new MicrophoneError("No microphone was found.", "microphone_missing", { cause: err });
  return new MicrophoneError(`The microphone could not be opened: ${String((err as Error)?.message ?? err)}`, "microphone_failed", {
    cause: err,
  });
}

/** Asks for the microphone with the capture constraints. Called first thing, inside the person's press. */
function requestStream(deviceId: string | undefined): Promise<MediaStream> {
  if (typeof window !== "undefined" && window.isSecureContext === false)
    return Promise.reject(new MicrophoneError("Browsers offer the microphone only to secure (https) pages.", "microphone_insecure"));
  const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (!media?.getUserMedia) return Promise.reject(new MicrophoneError("This browser offers no microphone.", "microphone_missing"));
  const audio: MediaTrackConstraints = { ...CAPTURE_CONSTRAINTS, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) };
  return media.getUserMedia({ audio, video: false }).catch((err: unknown) => Promise.reject(microphoneError(err)));
}

/** How long a suspended audio context gets to resume before the capture fails, in ms. */
const RESUME_WAIT_MS = 2000;

/**
 * Opens the microphone and captures it as 16 kHz mono frames (D28): the browser's echo cancellation, noise
 * suppression and gain control, resampled in an `AudioWorklet`, with an `AnalyserNode` for the level meter.
 *
 * Call it from the person's press: it asks for the microphone (the permission prompt) and creates its audio context
 * before its first `await`, so both count as that gesture. Every way out stops the tracks: `stop()`, the `signal`, the
 * track ending (unplugged, revoked), and a failure while setting up (rejects with a `MicrophoneError`).
 *
 * @example
 * const mic = await openMicrophone({ signal });
 * for await (const frame of mic.frames) detector.push(frame);
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export async function openMicrophone(options: OpenMicrophoneOptions = {}): Promise<Microphone> {
  const { signal, keepTracks = false, sampleRate = SPEECH_SAMPLE_RATE, frameSize = SPEECH_FRAME_SIZE } = options;
  if (signal?.aborted) throw new MicrophoneError("The capture was cancelled before it started.", "microphone_failed");
  // ---------- 1. inside the gesture: the stream request and the context ----------
  const ownsContext = !options.context;
  let context: AudioContext;
  try {
    context = options.context ?? new AudioContext();
  } catch (err) {
    throw new MicrophoneError("This browser cannot capture audio here.", "microphone_failed", { cause: err });
  }
  const pending = options.stream ? Promise.resolve(options.stream) : requestStream(options.deviceId);
  const resumed = context.state === "suspended" ? context.resume().catch(() => {}) : Promise.resolve();
  let stream: MediaStream | undefined;
  const releaseAll = () => {
    if (stream && !(options.stream && keepTracks)) releaseStream(stream);
    if (ownsContext) void context.close().catch(() => {});
  };
  try {
    stream = await pending;
    if (signal?.aborted) throw new MicrophoneError("The capture was cancelled.", "microphone_failed");
    if (!stream.getAudioTracks().length) throw new MicrophoneError("The stream has no audio track.", "microphone_missing");
    // ---------- 2. the graph: source → analyser, source → worklet (→ silent sink, so it is pulled) ----------
    // a context the browser keeps suspended (no gesture left, autoplay policy) never pulls a frame: dictation would
    // listen to nothing. Its resume() may never settle, so it gets a moment, then the state decides.
    await Promise.all([loadCaptureWorklet(context), Promise.race([resumed, new Promise((r) => setTimeout(r, RESUME_WAIT_MS))])]);
    if (signal?.aborted) throw new MicrophoneError("The capture was cancelled.", "microphone_failed");
    if (context.state !== "running")
      throw new MicrophoneError("The browser kept audio paused. Press the microphone again.", "microphone_failed");
  } catch (err) {
    releaseAll();
    throw err instanceof MicrophoneError
      ? err
      : new MicrophoneError("The microphone could not be captured.", "microphone_failed", { cause: err });
  }
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const node = new AudioWorkletNode(context, CAPTURE_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    channelCount: 1,
    channelCountMode: "explicit",
    processorOptions: { outputRate: sampleRate, frameSize },
  });
  const sink = context.createGain();
  sink.gain.value = 0;
  source.connect(analyser);
  source.connect(node);
  node.connect(sink);
  sink.connect(context.destination);

  // ---------- 3. frames out, one way to stop ----------
  const queue = createAsyncQueue<Float32Array>();
  node.port.onmessage = (e: MessageEvent<Float32Array>) => queue.push(e.data);
  const listeners = new Set<() => void>();
  const levelBuffer = new Float32Array(analyser.fftSize);
  let stopped = false;
  const captured = stream;
  // the track ending on its own (unplugged, permission revoked, another app took the device) is a failure the reader
  // sees, not a quiet end that looks like the person stopped
  const lost = () => {
    if (stopped) return;
    queue.fail(new MicrophoneError("The microphone stopped working.", "microphone_failed"));
    stop();
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    signal?.removeEventListener("abort", stop);
    for (const track of captured.getAudioTracks()) track.removeEventListener("ended", lost);
    node.port.postMessage("stop");
    node.port.onmessage = null;
    for (const n of [source, analyser, node, sink]) n.disconnect();
    releaseAll();
    queue.end();
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (err) {
        console.error(err);
      }
    }
    listeners.clear();
  };
  signal?.addEventListener("abort", stop, { once: true });
  for (const track of captured.getAudioTracks()) track.addEventListener("ended", lost, { once: true });

  return {
    frames: queue,
    sampleRate,
    stream: captured,
    level() {
      if (stopped) return 0;
      analyser.getFloatTimeDomainData(levelBuffer);
      return levelOf(levelBuffer);
    },
    stop,
    get stopped() {
      return stopped;
    },
    onStop(listener) {
      if (stopped) {
        listener();
        return () => {};
      }
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
