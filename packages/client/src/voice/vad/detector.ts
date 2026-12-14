import { SPEECH_SAMPLE_RATE } from "../audio/constants";
import { createFramer } from "../audio/resample";
import type { VadModel } from "./model";

/**
 * What the detector reports, in the order it happens. Times are milliseconds of audio since the detector started (or
 * was last reset), on the samples' own clock.
 *
 * - `speech-start`: the first frame that scored as speech. Early, so barge-in can react at once; a phrase that turns
 *   out shorter than `minSpeechMs` is then reported as `misfire` instead of `speech-end`.
 * - `speech-end`: a phrase is over. `audio` holds it with `padMs` of the audio before and after (16 kHz mono);
 *   `reason`: a long enough silence, the phrase reaching `maxPhraseMs` (the next frames start a new phrase), or `flush`.
 * - `misfire`: a sound that started like speech but was too short to be (a cough, a click).
 */
export type VoiceActivity =
  | { type: "speech-start"; time: number }
  | { type: "speech-end"; time: number; audio: Float32Array; duration: number; reason: "silence" | "max-length" | "flush" }
  | { type: "misfire"; time: number };

/** Options for {@link createVoiceDetector}. */
export interface VoiceDetectorOptions {
  /** Scores each frame (Silero through `loadSileroVad`, or `createEnergyVad`). */
  model: VadModel;
  /** The audio's rate. Default 16000. */
  sampleRate?: number;
  /** A frame at or above this score starts a phrase. Default 0.5 (Silero's own default). */
  threshold?: number;
  /** While in a phrase, a frame at or above this score still counts as speech (hysteresis). Default 0.35. */
  exitThreshold?: number;
  /** Silence that ends a phrase, in ms: a pause between sentences. Default 500. */
  minSilenceMs?: number;
  /** Speech shorter than this is a `misfire`, in ms. Default 250. */
  minSpeechMs?: number;
  /** Audio kept before the start and after the end of a phrase, in ms, so no word is clipped. Default 150. */
  padMs?: number;
  /** A phrase is cut at this length, in ms (a model's window, an endpoint's limit). Default 30000. */
  maxPhraseMs?: number;
}

/** Cuts a stream of audio into phrases. */
export interface VoiceDetector {
  /**
   * Feed audio (any length; it is cut into the model's frames) and get what happened in it. Calls must not overlap:
   * await each before the next (frames are scored in order).
   */
  push(audio: Float32Array): Promise<VoiceActivity[]>;
  /** The stream is over: a phrase in progress ends (`reason: "flush"`, or `misfire` if too short). */
  flush(): VoiceActivity[];
  /** Forget everything (the model's state too), and restart the clock. */
  reset(): void;
  /** Whether a phrase is in progress. */
  readonly speaking: boolean;
}

/** Joins chunks into one buffer. */
function concat(chunks: readonly Float32Array[], length: number): Float32Array {
  const out = new Float32Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk.subarray(0, Math.min(chunk.length, length - at)), at);
    at += chunk.length;
    if (at >= length) break;
  }
  return out;
}

/**
 * The phrase detector (D29): Silero (or any `VadModel`) scores each 32 ms frame, and hysteresis, a minimum silence,
 * a minimum length and padding turn the scores into phrases. Pure logic: no audio API, no model loading, so it runs
 * in a worker or on the main thread and is tested with recorded score tracks.
 *
 * @example
 * const detector = createVoiceDetector({ model: await loadSileroVad(kit) });
 * for (const event of await detector.push(frame)) if (event.type === "speech-end") transcribe(event.audio);
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function createVoiceDetector(options: VoiceDetectorOptions): VoiceDetector {
  const { model, sampleRate = SPEECH_SAMPLE_RATE, threshold = 0.5, exitThreshold = 0.35 } = options;
  const ms = (value: number) => Math.round((value * sampleRate) / 1000);
  const minSilence = ms(options.minSilenceMs ?? 500);
  const minSpeech = ms(options.minSpeechMs ?? 250);
  const pad = ms(options.padMs ?? 150);
  const maxPhrase = ms(options.maxPhraseMs ?? 30_000);
  const toMs = (samples: number) => Math.round((samples * 1000) / sampleRate);

  let frame = createFramer(model.frameSize);
  let clock = 0; // samples scored so far
  let speaking = false;
  let preRoll: Float32Array[] = []; // the last frames before a phrase, at least `pad` samples
  let preRollLength = 0;
  let phrase: Float32Array[] = [];
  let phraseLength = 0; // samples in `phrase`, pre-roll included
  let lead = 0; // pre-roll samples at the head of `phrase`
  let speech = 0; // samples that scored as speech
  let silence = 0; // trailing samples since the last speech frame
  let startedAt = 0;

  const close = (reason: "silence" | "max-length" | "flush"): VoiceActivity => {
    const event: VoiceActivity =
      speech < minSpeech
        ? { type: "misfire", time: toMs(clock) }
        : (() => {
            const keep = phraseLength - Math.max(0, silence - pad);
            return {
              type: "speech-end" as const,
              time: toMs(clock),
              audio: concat(phrase, keep),
              duration: toMs(keep - lead),
              reason,
            };
          })();
    speaking = false;
    preRoll = [];
    preRollLength = 0;
    phrase = [];
    phraseLength = lead = speech = silence = 0;
    return event;
  };

  const step = (chunk: Float32Array, score: number, events: VoiceActivity[]) => {
    clock += chunk.length;
    if (!speaking) {
      if (score >= threshold) {
        speaking = true;
        startedAt = clock - chunk.length;
        phrase = [...preRoll, chunk];
        lead = preRollLength;
        phraseLength = preRollLength + chunk.length;
        speech = chunk.length;
        silence = 0;
        events.push({ type: "speech-start", time: toMs(startedAt) });
        return;
      }
      preRoll.push(chunk);
      preRollLength += chunk.length;
      while (preRoll.length > 1 && preRollLength - preRoll[0]!.length >= pad) preRollLength -= preRoll.shift()!.length;
      return;
    }
    phrase.push(chunk);
    phraseLength += chunk.length;
    if (score >= exitThreshold) {
      speech += chunk.length;
      silence = 0;
    } else {
      silence += chunk.length;
    }
    if (silence >= minSilence) events.push(close("silence"));
    else if (phraseLength - lead >= maxPhrase) events.push(close("max-length"));
  };

  return {
    async push(audio) {
      const events: VoiceActivity[] = [];
      for (const chunk of frame(audio)) step(chunk, await model.score(chunk), events);
      return events;
    },
    flush() {
      return speaking ? [close("flush")] : [];
    },
    reset() {
      frame = createFramer(model.frameSize);
      clock = 0;
      speaking = false;
      preRoll = [];
      preRollLength = 0;
      phrase = [];
      phraseLength = lead = speech = silence = 0;
      model.reset();
    },
    get speaking() {
      return speaking;
    },
  };
}

/**
 * Runs `frames` through `detector` and yields what it reports, then the end of a phrase still open when the frames
 * end or `signal` aborts (`flush`). The cloud transcriber and the cascade read phrases this way.
 *
 * @example
 * for await (const event of detectPhrases(mic.frames, detector, signal)) {
 *   if (event.type === "speech-end") await send(event.audio);
 * }
 */
export async function* detectPhrases(
  frames: AsyncIterable<Float32Array>,
  detector: VoiceDetector,
  signal?: AbortSignal,
): AsyncGenerator<VoiceActivity> {
  for await (const audio of frames) {
    if (signal?.aborted) break;
    yield* await detector.push(audio);
    if (signal?.aborted) break;
  }
  yield* detector.flush();
}
