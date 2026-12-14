import type { MicrophoneCapture, Transcriber, TranscriptChunk, VoiceError } from "../chat/voice-types";
import type { VoiceLanguages } from "@webmcp-agents/core/internal";
import { aborted, extend, type MockVoiceResourceControls, type MockVoiceResourceOptions, mockResource, pause } from "./voice-shared";

/**
 * One phrase the person "says": a string (heard word by word, each partial chunk one more word, then the final text),
 * or the exact chunks to report.
 */
export type MockPhrase = string | { partials?: readonly string[]; final: string };

/** Options for {@link mockTranscriber}. */
export interface MockTranscriberOptions extends MockVoiceResourceOptions {
  /** The languages it recognises. Default `"any"`. */
  languages?: VoiceLanguages;
  /** For a string phrase: report partial text word by word before the final text. Default true. */
  partials?: boolean;
  /** Report the browser-recognition shape (it records the microphone itself). Default false. */
  listensItself?: boolean;
  /** Thrown by `listen` after the script is played (a limit reached, an endpoint not set up). Default: none. */
  error?: VoiceError;
  /**
   * End `listen` once the script is played instead of waiting for the chat to stop it (the signal). Default false: a
   * dictation keeps listening until the person stops it, as a real one does.
   */
  endAfterScript?: boolean;
}

/** One `listen` call, as the mock received it. */
export interface MockListen {
  language: string;
  signal: AbortSignal;
  /** Frames the chat fed it (the mock microphone gives none). */
  frames: number;
  /** The chunks it reported, in order. */
  chunks: TranscriptChunk[];
}

/** A scripted `Transcriber`, with what a test needs to drive and read it. */
export type MockTranscriber = Transcriber &
  MockVoiceResourceControls & {
    /** Queue more phrases: the next `listen` (or the one running, if it is still playing its script) says them. */
    say(...phrases: MockPhrase[]): void;
    /** Every `listen` call, in order. */
    readonly listens: readonly MockListen[];
    /** How many times the chat opened the (silent) mock microphone: no real permission is ever asked. */
    readonly microphoneOpens: number;
    /** Whether the mock microphone is open now. */
    readonly microphoneOpen: boolean;
  };

/** The chunks one phrase reports. */
function chunksOf(phrase: MockPhrase, partials: boolean): TranscriptChunk[] {
  if (typeof phrase !== "string")
    return [...(phrase.partials ?? []).map((text) => ({ text, final: false })), { text: phrase.final, final: true }];
  const words = phrase.split(/\s+/).filter(Boolean);
  const steps = partials ? words.slice(0, -1).map((_, i) => ({ text: words.slice(0, i + 1).join(" "), final: false })) : [];
  return [...steps, { text: phrase, final: true }];
}

/**
 * A transcriber that hears what the test scripts: no microphone, no model, no network (R-TEST-8). Its
 * `openMicrophone` gives a silent capture, so pressing the chat's microphone asks the browser for nothing.
 *
 * @example
 * const transcriber = mockTranscriber(["add two mugs"]);
 * renderChat({ transcriber });  // press the microphone: the box holds "add two mugs"
 * @example
 * const transcriber = mockTranscriber([], { status: { state: "needs-download", bytes: 77e6 } });  // the download offer
 */
export function mockTranscriber(script: readonly MockPhrase[] = [], options: MockTranscriberOptions = {}): MockTranscriber {
  const { resource, stepMs } = mockResource({ id: "mock-transcriber" }, options);
  const pending: MockPhrase[] = [...script];
  const listens: MockListen[] = [];
  let microphoneOpens = 0;
  let microphoneOpen = false;
  let wake: (() => void) | undefined;

  const transcriber = extend(resource, {
    languages: options.languages ?? ("any" as const),
    ...(options.listensItself ? { listensItself: true } : {}),
    say(...phrases: MockPhrase[]) {
      pending.push(...phrases);
      wake?.();
    },
    async openMicrophone(request?: { signal?: AbortSignal }): Promise<MicrophoneCapture> {
      microphoneOpens++;
      microphoneOpen = true;
      const stop = new AbortController();
      const close = () => {
        microphoneOpen = false;
        stop.abort();
      };
      request?.signal?.addEventListener("abort", close, { once: true });
      return {
        frames: (async function* () {
          await aborted(stop.signal);
          yield* []; // no frames: the mock only holds the microphone open until it is stopped
        })(),
        level: () => (microphoneOpen ? 0.5 : 0),
        stop: close,
      };
    },
    listen({ audio, language, signal }: { audio: AsyncIterable<Float32Array>; language: string; signal: AbortSignal }) {
      const call: MockListen = { language, signal, frames: 0, chunks: [] };
      listens.push(call);
      // count what the chat feeds it, without making the script wait for it
      void (async () => {
        for await (const _ of audio) {
          call.frames++;
          if (signal.aborted) break;
        }
      })().catch(() => {});
      return (async function* (): AsyncGenerator<TranscriptChunk> {
        while (!signal.aborted) {
          const phrase = pending.shift();
          if (phrase === undefined) {
            if (options.endAfterScript) break;
            await new Promise<void>((resolve) => {
              wake = resolve;
              signal.addEventListener("abort", () => resolve(), { once: true });
            });
            wake = undefined;
            continue;
          }
          for (const chunk of chunksOf(phrase, options.partials ?? true)) {
            await pause(stepMs, signal);
            if (signal.aborted && !chunk.final) continue; // stopping still settles the phrase
            call.chunks.push(chunk);
            yield chunk;
          }
        }
        if (options.error) throw options.error;
      })();
    },
    get listens() {
      return listens;
    },
    get microphoneOpens() {
      return microphoneOpens;
    },
    get microphoneOpen() {
      return microphoneOpen;
    },
  });
  return transcriber as MockTranscriber;
}
