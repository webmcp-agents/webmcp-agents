/**
 * Voxtral Realtime through its own model and processor classes (D29): it transcribes while the audio arrives, so the
 * text grows as the person speaks. transformers.js streams from an (async) iterable of feature chunks: the first one
 * centred and left-padded (`is_first_audio_chunk`), each next one a window of raw audio whose first frame follows the
 * previous chunk's last. The window arithmetic here is read from `processing_voxtral_realtime.js` and
 * `feature_extraction_voxtral_realtime.js` in transformers.js 4.3.2.
 */
import { createAsyncQueue } from "../../audio/queue";

/** The windows Voxtral's processor wants, in samples at 16 kHz. */
export interface VoxtralGeometry {
  /** The first window: from the start of the audio (the processor left-pads it). */
  firstSamples: number;
  /** Every next window's length (one token of frames plus `n_fft`, as `center: false` extraction needs). */
  chunkSamples: number;
  /** How far each next window starts after the previous one: one token of audio. */
  stride: number;
  /** Where the second window starts: the first frame after the first window's last (`frames * hop - n_fft / 2`). */
  nextStart: number;
  /** Silence appended when the audio ends, so the model writes the last words (its delay tokens). */
  rightPadSamples: number;
}

/** The slice of `VoxtralRealtimeProcessor` the runner reads, typed loosely (an optional peer's class). */
export interface VoxtralProcessorLike {
  readonly num_samples_first_audio_chunk: number;
  readonly num_samples_per_audio_chunk: number;
  readonly num_mel_frames_first_audio_chunk: number;
  readonly raw_audio_length_per_tok: number;
  readonly num_right_pad_tokens: number;
  readonly feature_extractor: { config: { hop_length: number; n_fft: number } };
  readonly tokenizer: unknown;
  (
    audio: Float32Array,
    options: { is_streaming: boolean; is_first_audio_chunk: boolean },
  ): Promise<{ input_ids?: unknown; input_features: unknown }>;
}

/** The slice of `VoxtralRealtimeForConditionalGeneration` the runner calls. */
export interface VoxtralModelLike {
  generate(options: Record<string, unknown>): Promise<unknown>;
  dispose?(): Promise<unknown> | unknown;
}

/** The window geometry of a loaded processor. */
export function voxtralGeometry(processor: VoxtralProcessorLike): VoxtralGeometry {
  const { hop_length, n_fft } = processor.feature_extractor.config;
  return {
    firstSamples: processor.num_samples_first_audio_chunk,
    chunkSamples: processor.num_samples_per_audio_chunk,
    stride: processor.raw_audio_length_per_tok,
    nextStart: processor.num_mel_frames_first_audio_chunk * hop_length - Math.floor(n_fft / 2),
    rightPadSamples: processor.num_right_pad_tokens * processor.raw_audio_length_per_tok,
  };
}

/** One window of raw audio, ready for the processor. */
export interface VoxtralWindow {
  samples: Float32Array;
  first: boolean;
}

/**
 * Cuts a stream of 16 kHz frames into Voxtral's windows as soon as each is complete. When the audio ends, silence is
 * appended (`rightPadSamples`) so the last words come out, and a dictation shorter than the first window is padded to
 * it. Pure: tested without a model.
 */
export async function* voxtralWindows(audio: AsyncIterable<Float32Array>, geometry: VoxtralGeometry): AsyncGenerator<VoxtralWindow> {
  const { firstSamples, chunkSamples, stride, nextStart, rightPadSamples } = geometry;
  let buffer = new Float32Array(0);
  let offset = 0; // the absolute position of buffer[0]
  let firstDone = false;
  let next = nextStart; // the absolute start of the next window after the first
  const append = (samples: Float32Array) => {
    const joined = new Float32Array(buffer.length + samples.length);
    joined.set(buffer);
    joined.set(samples, buffer.length);
    buffer = joined;
  };
  const ready = function* (): Generator<VoxtralWindow> {
    if (!firstDone && offset + buffer.length >= firstSamples) {
      firstDone = true;
      yield { samples: buffer.slice(0, firstSamples - offset), first: true };
    }
    while (firstDone && offset + buffer.length >= next + chunkSamples) {
      yield { samples: buffer.slice(next - offset, next - offset + chunkSamples), first: false };
      next += stride;
    }
    // keep only what a later window can still need
    const keep = firstDone ? next - offset : 0;
    if (keep > 0) {
      buffer = buffer.slice(keep);
      offset += keep;
    }
  };
  for await (const frame of audio) {
    append(frame);
    yield* ready();
  }
  if (!firstDone) append(new Float32Array(Math.max(0, firstSamples - (offset + buffer.length))));
  append(new Float32Array(rightPadSamples));
  yield* ready();
}

/** What the worker builds Voxtral from (the module's classes, injected so this file imports nothing). */
export interface VoxtralClasses {
  model: VoxtralModelLike;
  processor: VoxtralProcessorLike;
  /** `new TextStreamer(tokenizer, { skip_special_tokens: true, callback_function })`. */
  createStreamer(tokenizer: unknown, onText: (text: string) => void): unknown;
}

/** Transcribes a stream: `onText` gets each piece of text as the model writes it. Resolves when the audio is done. */
export type VoxtralStream = (input: { audio: AsyncIterable<Float32Array>; onText(text: string): void }) => Promise<void>;

/** The most tokens one dictation may produce (a token is 80 ms of audio): about two hours, never the limit in practice. */
const MAX_NEW_TOKENS = 100_000;

/** A Voxtral runner over loaded classes. */
export function createVoxtralStream({ model, processor, createStreamer }: VoxtralClasses): VoxtralStream {
  const geometry = voxtralGeometry(processor);
  return async ({ audio, onText }) => {
    const windows = voxtralWindows(audio, geometry)[Symbol.asyncIterator]();
    const head = await windows.next();
    if (head.done) return;
    const first = await processor(head.value.samples, { is_streaming: true, is_first_audio_chunk: true });
    const features = createAsyncQueue<unknown>();
    features.push(first.input_features);
    // the next windows' features, extracted while the model generates (it pulls them as it needs audio)
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await windows.next();
          if (done) break;
          features.push((await processor(value.samples, { is_streaming: true, is_first_audio_chunk: false })).input_features);
        }
        features.end();
      } catch (err) {
        features.fail(err);
      }
    })();
    await model.generate({
      input_ids: first.input_ids,
      input_features: features,
      max_new_tokens: MAX_NEW_TOKENS,
      streamer: createStreamer(processor.tokenizer, onText),
    });
  };
}
