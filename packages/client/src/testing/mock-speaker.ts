import type { Speaker, SpeechChunk, SpeechPlayback, VoiceError } from "../chat/voice-types";
import type { VoiceLanguages } from "@webmcp-agents/core/internal";
import { extend, type MockVoiceResourceControls, type MockVoiceResourceOptions, mockResource, pause } from "./voice-shared";

/** Options for {@link mockSpeaker}. */
export interface MockSpeakerOptions extends MockVoiceResourceOptions {
  /** The languages it speaks. Default `"any"`. */
  languages?: VoiceLanguages;
  /** The rate of its (silent) chunks. Default 24000. */
  sampleRate?: number;
  /** How long each sentence "plays" in the mock playback, in ms. Default 0. */
  sentenceMs?: number;
  /** Thrown by `speak` before any audio (text over a limit, no voice for the language). Default: none. */
  error?: VoiceError;
}

/** One `speak` call, as the mock received it. */
export interface MockSpeech {
  /** Everything it was asked to say, joined (sentences as they arrived, separated by a space). */
  text: string;
  /** The sentences it synthesised, in order. */
  sentences: string[];
  language: string;
  /** The signal aborted before it had said everything it was given. */
  interrupted: boolean;
}

/** A playback that plays nothing: it records what it was given. */
export type MockPlayback = SpeechPlayback & {
  /** The chunks it "played", in order (stopped ones excluded). */
  readonly played: readonly SpeechChunk[];
  /** How many times `stop()` was called. */
  readonly stops: number;
  /** Whether `close()` was called. */
  readonly closed: boolean;
};

/** A scripted `Speaker`, with what a test needs to read it. */
export type MockSpeaker = Speaker &
  MockVoiceResourceControls & {
    /** Every `speak` call, in order. */
    readonly speeches: readonly MockSpeech[];
    /** The text of every `speak` call, in order: what was read aloud. */
    readonly spoken: readonly string[];
    /** Every playback the chat created (`createPlayback`), in order. */
    readonly playbacks: readonly MockPlayback[];
  };

/** Splits text into sentences the way a speaker synthesises them: after `.`, `!`, `?` (and their Arabic forms). */
const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?؟。])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** A playback with no audio context: chunks "play" for `sentenceMs` each, in order. */
function mockPlayback(sentenceMs: number): MockPlayback {
  const played: SpeechChunk[] = [];
  const listeners = new Set<() => void>();
  let playing = false;
  let stops = 0;
  let closed = false;
  let generation = 0;
  const set = (next: boolean) => {
    if (playing === next) return;
    playing = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    async play(chunks, signal) {
      if (closed || signal?.aborted) return;
      const mine = ++generation;
      const live = () => mine === generation && !closed && !signal?.aborted;
      const iterator = chunks[Symbol.asyncIterator]();
      try {
        while (live()) {
          const next = await iterator.next();
          if (next.done || !live()) break;
          set(true);
          played.push(next.value);
          await pause(sentenceMs, signal);
        }
      } finally {
        // awaited: the speech's own `finally` (which marks it interrupted) has run once play() resolves
        if (!live()) await iterator.return?.();
        if (mine === generation) set(false);
      }
    },
    stop() {
      stops++;
      generation++;
      set(false);
    },
    playing: () => playing,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      closed = true;
      generation++;
      set(false);
    },
    get played() {
      return played;
    },
    get stops() {
      return stops;
    },
    get closed() {
      return closed;
    },
  };
}

/**
 * A speaker that synthesises silence and remembers every word it was asked to say: no audio device, no model, no
 * network (R-TEST-8). Its `createPlayback` needs no audio context or gesture.
 *
 * @example
 * const speaker = mockSpeaker();
 * renderChat({ speaker });             // press read-aloud on a reply
 * expect(speaker.spoken).toEqual(["Your order is placed."]);
 */
export function mockSpeaker(options: MockSpeakerOptions = {}): MockSpeaker {
  const { resource, stepMs } = mockResource({ id: "mock-speaker" }, options);
  const sampleRate = options.sampleRate ?? 24_000;
  const speeches: MockSpeech[] = [];
  const playbacks: MockPlayback[] = [];

  const speaker = extend(resource, {
    languages: options.languages ?? ("any" as const),
    speak({ text, language, signal }: { text: string | AsyncIterable<string>; language: string; signal: AbortSignal }) {
      const speech: MockSpeech = { text: "", sentences: [], language, interrupted: false };
      speeches.push(speech);
      return (async function* (): AsyncGenerator<SpeechChunk> {
        if (options.error) throw options.error;
        const pieces: AsyncIterable<string> | string[] = typeof text === "string" ? [text] : text;
        let finished = false;
        try {
          for await (const piece of pieces) {
            speech.text = speech.text ? `${speech.text} ${piece}` : piece;
            for (const sentence of sentencesOf(piece)) {
              if (signal.aborted) return;
              await pause(stepMs, signal);
              if (signal.aborted) return;
              speech.sentences.push(sentence);
              // 10 ms of silence per character: long enough to tell sentences apart, short enough to be free
              yield {
                samples: new Float32Array(Math.max(1, Math.round((sampleRate / 100) * sentence.length))),
                sampleRate,
                text: sentence,
              };
            }
          }
          finished = true;
        } finally {
          // stopped before the end: the signal aborted, or the reader (a playback) let go of it mid-reply
          if (!finished) speech.interrupted = true;
        }
      })();
    },
    createPlayback(): SpeechPlayback {
      const playback = mockPlayback(options.sentenceMs ?? 0);
      playbacks.push(playback);
      return playback;
    },
    get speeches() {
      return speeches;
    },
    get spoken() {
      return speeches.map((s) => s.text);
    },
    get playbacks() {
      return playbacks;
    },
  });
  return speaker as MockSpeaker;
}
