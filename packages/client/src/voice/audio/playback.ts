/** One piece of audio to play: mono samples in -1…1 at their own rate (`SpeechChunk` in `@webmcp-agents/client/chat`). */
export interface PlaybackChunk {
  samples: Float32Array;
  sampleRate: number;
}

/** Options for {@link createPlayback}. */
export interface PlaybackOptions {
  /** The context to play in. Default: a new `AudioContext`, closed by `close()`. */
  context?: AudioContext;
  /**
   * Seconds of lead before the first chunk of a burst starts, so it is scheduled ahead of the audio clock rather than
   * late. Default 0.02.
   */
  lead?: number;
  /**
   * Seconds of audio `play` keeps scheduled ahead of the clock before it asks its source for the next chunk. The
   * source is pulled only as fast as it plays, so a speaker's `lookahead` counts sentences beyond the one sounding,
   * and a hosted voice sends no request for a sentence long before it is reached. Default 0.5.
   */
  ahead?: number;
}

/**
 * A playback queue on one `AudioContext` (`SpeechPlayback` in `@webmcp-agents/client/chat`): chunks scheduled back to back,
 * so sentences synthesised one by one play without gaps, and `stop()` that silences it at once and drops the rest.
 */
export interface Playback {
  /** Schedule one chunk after the ones already queued. Ignored once closed. */
  enqueue(chunk: PlaybackChunk): void;
  /**
   * Queue `chunks` as they arrive (the next one is pulled once less than `ahead` seconds are left scheduled) and resolve when the last has played, or at once when `signal` aborts or `stop()` is
   * called; the source iterator is then closed, so synthesis still under way is abandoned. Never rejects for a stop;
   * rejects if `chunks` throws (after stopping what it queued).
   */
  play(chunks: AsyncIterable<PlaybackChunk>, signal?: AbortSignal): Promise<void>;
  /** Silence now: every scheduled chunk is stopped and dropped; `play` calls in flight resolve. Stays usable. */
  stop(): void;
  /** Whether a chunk is sounding or scheduled. */
  playing(): boolean;
  /** Resolves when nothing is sounding or scheduled (at once if idle). */
  idle(): Promise<void>;
  /** Called when `playing()` changes. */
  subscribe(listener: () => void): () => void;
  /** Stop and release the context (when the playback made it). Unusable after. Idempotent. */
  close(): void;
  /** The context it plays in. */
  readonly context: AudioContext;
}

/**
 * Creates the playback queue (D28). Call it from the person's press (read-aloud, voice mode): the context is created
 * and resumed in that gesture, which is what the browser's autoplay rules ask for (R-TTS-9).
 *
 * @example
 * const playback = createPlayback();               // in the click handler
 * await playback.play(speaker.speak({ text, language: "en", signal }), signal);
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function createPlayback(options: PlaybackOptions = {}): Playback {
  const ownsContext = !options.context;
  const context = options.context ?? new AudioContext();
  if (context.state === "suspended") void context.resume().catch(() => {});
  const lead = options.lead ?? 0.02;
  const ahead = Math.max(0, options.ahead ?? 0.5);
  const output = context.createGain();
  output.connect(context.destination);

  const sources = new Set<AudioBufferSourceNode>();
  const listeners = new Set<() => void>();
  let idleWaiters: (() => void)[] = [];
  let nextTime = 0;
  let closed = false;
  // every stop() resolves the current `stopped` promise and starts a new one, so a play() in flight sees it
  let stopNow!: () => void;
  let stopped = new Promise<void>((resolve) => {
    stopNow = resolve;
  });

  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (err) {
        console.error(err);
      }
    }
  };
  const settleIdle = () => {
    if (sources.size) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  };

  const enqueue = (chunk: PlaybackChunk) => {
    if (closed || !chunk.samples.length) return;
    const buffer = context.createBuffer(1, chunk.samples.length, chunk.sampleRate);
    buffer.copyToChannel(chunk.samples as Float32Array<ArrayBuffer>, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    const start = Math.max(context.currentTime + lead, nextTime);
    nextTime = start + buffer.duration;
    const wasPlaying = sources.size > 0;
    sources.add(source);
    source.onended = () => {
      source.disconnect();
      if (!sources.delete(source)) return;
      if (!sources.size) {
        nextTime = 0;
        notify();
        settleIdle();
      }
    };
    source.start(start);
    if (!wasPlaying) notify();
  };

  const stop = () => {
    const wasPlaying = sources.size > 0;
    const playingNow = [...sources];
    sources.clear();
    for (const source of playingNow) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // never started: nothing to stop
      }
      source.disconnect();
    }
    nextTime = 0;
    stopNow();
    stopped = new Promise<void>((resolve) => {
      stopNow = resolve;
    });
    if (wasPlaying) notify();
    settleIdle();
  };

  const idle = () => (sources.size ? new Promise<void>((resolve) => idleWaiters.push(resolve)) : Promise.resolve());

  /** Resolves once at most `ahead` seconds are left scheduled (at once when idle), or when `halted` settles. */
  const drained = async (halted: Promise<void>): Promise<void> => {
    let stop = false;
    void halted.then(() => (stop = true));
    while (!stop && sources.size) {
      const left = nextTime - context.currentTime - ahead;
      if (left <= 0) return;
      await Promise.race([new Promise<void>((resolve) => setTimeout(resolve, Math.ceil(left * 1000))), halted, idle()]);
    }
  };

  const play = async (chunks: AsyncIterable<PlaybackChunk>, signal?: AbortSignal): Promise<void> => {
    // a reused playback's context may have been suspended since (the OS, a long idle): resume it in this press, or
    // every chunk is scheduled on a clock that never moves and the reply "plays" in silence
    if (context.state === "suspended") void context.resume().catch(() => {});
    if (closed || signal?.aborted) return;
    const halted = stopped;
    let aborted = false;
    const abort = () => {
      aborted = true;
      stop();
    };
    signal?.addEventListener("abort", abort, { once: true });
    const iterator = chunks[Symbol.asyncIterator]();
    try {
      while (true) {
        // pull only as fast as it plays: the source's next request waits for the audio ahead to run low
        await drained(halted);
        if (aborted) {
          void iterator.return?.();
          return;
        }
        const next = await Promise.race([iterator.next(), halted.then(() => undefined)]);
        if (next === undefined || aborted) {
          void iterator.return?.();
          return;
        }
        if (next.done) break;
        enqueue(next.value);
      }
      await Promise.race([idle(), halted]);
    } catch (err) {
      stop();
      throw err;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  };

  return {
    enqueue,
    play,
    stop,
    playing: () => sources.size > 0,
    idle,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      if (closed) return;
      stop();
      closed = true;
      output.disconnect();
      listeners.clear();
      if (ownsContext) void context.close().catch(() => {});
    },
    context,
  };
}
