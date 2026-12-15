/**
 * The streaming contract every speaker keeps (R-TTS-4): text in, sentence by sentence; each sentence synthesised and
 * yielded as soon as it is ready, the next one already under way while the first plays; an abort (or the reader
 * stopping) abandons the synthesis in flight and ends the stream without throwing.
 */
import type { SpeakerSpeakInput, SpeechChunk } from "../../../chat/voice-types";
import { createAsyncQueue } from "../../audio/queue";
import { isAbort } from "./codes";
import { type SentenceOptions, sentencesOf, untilAborted } from "./sentences";

/**
 * Synthesises one sentence. `signal` aborts when the person stops or the reader goes away: stop work and settle (an
 * `AbortError` or any value; it is ignored). Return the audio, several pieces of it, or nothing for a sentence with
 * nothing to say.
 */
export type SentenceSynthesizer = (
  sentence: string,
  signal: AbortSignal,
) => Promise<SpeechChunk | readonly SpeechChunk[] | undefined> | SpeechChunk | readonly SpeechChunk[] | undefined;

/** Options for {@link speakSentences}. */
export interface SpeakSentencesOptions extends SentenceOptions {
  /**
   * Sentences synthesised ahead of the one being read, so the next is ready when this one ends. Default 1: a hosted
   * speaker keeps one request in flight ahead, an on-device one keeps its worker busy while the page plays. A slot
   * frees when the reader asks for the sentence after the current one (with `createPlayback`, when it has nearly
   * played), never when its audio was merely received.
   */
  lookahead?: number;
}

/**
 * Speech for `input.text`, in order: sentences from {@link sentencesOf}, each passed to `synthesize`, each chunk
 * carrying the sentence it says (`text`). Ends without throwing when `input.signal` aborts; throws what `synthesize`
 * throws otherwise (after abandoning the rest).
 *
 * @example
 * speak: (input) => speakSentences(input, (sentence, signal) => engine.synthesize(sentence, input.language, signal)),
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export async function* speakSentences(
  input: SpeakerSpeakInput,
  synthesize: SentenceSynthesizer,
  options: SpeakSentencesOptions = {},
): AsyncGenerator<SpeechChunk> {
  const outer = input.signal;
  if (outer.aborted) return;
  // ours to abort as well: the reader returning early (playback stopped) abandons synthesis like the signal does
  const inner = new AbortController();
  const onAbort = () => inner.abort(outer.reason);
  outer.addEventListener("abort", onAbort, { once: true });
  const signal = inner.signal;

  // ---------- 1. the producer: sentences in, synthesis started up to `lookahead` ahead ----------
  const window = Math.max(0, Math.floor(options.lookahead ?? 1)) + 1;
  const queue = createAsyncQueue<{ sentence: string; audio: Promise<readonly SpeechChunk[]> }>();
  let slots = window;
  let wake: (() => void) | undefined;
  const freeSlot = () => {
    slots++;
    const resume = wake;
    wake = undefined;
    resume?.();
  };
  signal.addEventListener("abort", () => {
    queue.end();
    wake?.();
  });

  void (async () => {
    try {
      for await (const sentence of sentencesOf(input.text, signal, options)) {
        while (slots === 0 && !signal.aborted) await new Promise<void>((resolve) => (wake = resolve));
        if (signal.aborted) return;
        slots--;
        const audio = Promise.resolve()
          .then(() => synthesize(sentence, signal))
          .then((result): readonly SpeechChunk[] => (result === undefined ? [] : Array.isArray(result) ? result : [result as SpeechChunk]));
        audio.catch(() => {}); // read (and rethrown) by the consumer in order; never an unhandled rejection
        queue.push({ sentence, audio });
      }
      queue.end();
    } catch (err) {
      if (signal.aborted) queue.end();
      else queue.fail(err);
    }
  })();

  // ---------- 2. the consumer: results in sentence order ----------
  try {
    for await (const { sentence, audio } of queue) {
      let chunks: readonly SpeechChunk[] | undefined;
      try {
        chunks = await untilAborted(audio, signal);
      } catch (err) {
        if (signal.aborted || isAbort(err)) return;
        throw err;
      }
      if (!chunks || signal.aborted) return;
      for (const chunk of chunks) {
        if (signal.aborted) return;
        if (!chunk.samples.length) continue;
        yield chunk.text === undefined ? { ...chunk, text: sentence } : chunk;
      }
      // the reader asked for more: this sentence is handed over (a playback pulls only as fast as it plays, so it is
      // nearly played). Only now may one more sentence start, so `lookahead` counts sentences beyond the one sounding.
      freeSlot();
    }
  } finally {
    outer.removeEventListener("abort", onAbort);
    // whatever way the reader left (done, return, throw): nothing more is synthesised
    if (!inner.signal.aborted) inner.abort();
  }
}
