/**
 * `createServerSpeaker`: read-aloud with a hosted voice, through the app's own speech endpoint (D30, R-TTS-8). One
 * sentence per request, the next requested while the first plays; the provider's key stays on the server
 * (the agent server's `voice.speech`, `createWebMCPAgentServer` in `@webmcp-agents/server`).
 */
import type { AdapterStatus, ChatErrorCode, VoiceLanguages } from "@webmcp-agents/core/internal";
import type { Speaker, SpeakerSpeakInput, SpeechChunk, SpeechPlayback } from "../../../chat/voice-types";
import { createPlayback } from "../../audio/playback";
import {
  abortError,
  isAbort,
  SPEECH_FAILED,
  SPEECH_LANGUAGE,
  SPEECH_TOO_LONG,
  VOICE_NOT_CONFIGURED,
  voiceError,
} from "../../local/speaker/codes";
import { primaryLanguage } from "../../local/speaker/models";
import { speakSentences } from "../../local/speaker/stream";
import { type AudioDecoder, decodeSpeechAudio } from "./decode";
import { voiceRoute } from "../agent-server";

/** The longest one sentence's speech request may take, in ms, before read-aloud fails as `network`. */
export const SPEECH_TIMEOUT_MS = 15_000;

/** Options for {@link createServerSpeaker}. */
export interface ServerSpeakerOptions {
  /**
   * The languages the endpoint's voice speaks (primary subtags), or `"any"`. A language outside the list makes the
   * speaker `unavailable` rather than read with the wrong voice. Default `"any"`: most hosted voices are multilingual.
   */
  languages?: VoiceLanguages;
  /** Headers for every request (a session token, a bot check). A function is called per request. */
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  /** The fetch to use without a provider (a test's server at `/api/agents`). Default the global `fetch`. */
  fetch?: typeof fetch;
  /** Turns the endpoint's audio into samples. Default: WAV read directly, other formats by the browser's decoder. */
  decode?: AudioDecoder;
  /** Sentences requested ahead of the one playing. Default 1. */
  lookahead?: number;
  /**
   * The longest text sent in one request, in characters: a longer sentence is cut at a clause break. Default 300 (the
   * endpoint's own limit is 1,000).
   */
  maxChars?: number;
  /** The id the chat knows it by. Default `"server-speaker"`. */
  id?: string;
  /** Shown when the chat names it. Default: the chat's own words for a hosted voice. */
  label?: string;
}

/** What the endpoint's GET says. */
interface EndpointInfo {
  enabled?: boolean;
}

/** The endpoint's refusal body. */
interface EndpointError {
  error?: unknown;
  message?: unknown;
}

/**
 * Creates the hosted speaker. Its status is `ready` unless the endpoint says it is not set up (its GET answers
 * `enabled: false`, or a request is refused with `voice_not_configured`): then `unavailable`, and the chat says
 * read-aloud is not set up.
 *
 * @example
 * import { createServerSpeaker } from "@webmcp-agents/client/voice";
 * <AgentChat speaker={createServerSpeaker({ languages: ["en", "es"] })} />   // POSTs to the provider's {endpoint}/speech
 */
export function createServerSpeaker(options: ServerSpeakerOptions = {}): Speaker {
  const languages: VoiceLanguages = options.languages ?? "any";
  // the provider's `{endpoint}/speech`
  const route = voiceRoute("speech", options.fetch);
  const decode = options.decode ?? decodeSpeechAudio;
  const maxChars = Math.max(20, options.maxChars ?? 300);

  let chatLanguage: string | undefined;
  let configured: boolean | undefined;
  let probing: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  let snapshot: { key: string; status: AdapterStatus } | undefined;

  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch (err) {
        console.error(err);
      }
    }
  };

  const speaks = (language: string): boolean => languages === "any" || languages.includes(primaryLanguage(language));

  const headers = async (): Promise<Headers> => {
    const given = typeof options.headers === "function" ? await options.headers() : options.headers;
    return new Headers(given);
  };

  /** Ask the endpoint once whether it is set up. A network failure leaves it `ready`: the first press says why. */
  const probe = (): Promise<void> =>
    (probing ??= (async () => {
      try {
        const res = await route.info({ headers: await headers(), credentials: "same-origin" });
        if (!res.ok) return;
        const info = (await res.json().catch(() => null)) as EndpointInfo | null;
        if (typeof info?.enabled === "boolean" && configured === undefined) {
          configured = info.enabled;
          notify();
        }
      } catch {
        // offline, or an endpoint without a GET: decided by the first request
      }
    })());

  const status = (): AdapterStatus => {
    const lang = chatLanguage;
    let key: string;
    let next: AdapterStatus;
    if (configured === false) {
      key = "not-configured";
      next = { state: "unavailable", reason: "The speech endpoint is not set up on the server.", code: VOICE_NOT_CONFIGURED };
    } else if (lang !== undefined && !speaks(lang)) {
      key = `language:${lang}`;
      next = { state: "unavailable", reason: `The hosted voice does not speak "${lang}".`, code: SPEECH_LANGUAGE };
    } else {
      key = "ready";
      next = { state: "ready" };
    }
    if (snapshot?.key !== key) snapshot = { key, status: next };
    return snapshot.status;
  };

  /** One request: the sentence in, its audio out. */
  const synthesize = async (text: string, language: string, outer: AbortSignal): Promise<SpeechChunk> => {
    // a stalled request must not leave the reply "playing" in silence for ever
    const timeout = AbortSignal.timeout(SPEECH_TIMEOUT_MS);
    const signal = AbortSignal.any([outer, timeout]);
    let res: Response;
    try {
      const head = await headers();
      head.set("content-type", "application/json");
      res = await route.send({
        method: "POST",
        headers: head,
        body: JSON.stringify({ text, language }),
        credentials: "same-origin",
        signal,
      });
    } catch (err) {
      if (timeout.aborted && !outer.aborted) throw voiceError("The speech endpoint took too long to answer.", "network", err);
      if (signal.aborted || isAbort(err)) throw abortError(outer);
      throw voiceError(`The speech endpoint could not be reached: ${err instanceof Error ? err.message : String(err)}`, "network", err);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as EndpointError | null;
      const code = typeof body?.error === "string" ? body.error : undefined;
      if (code === VOICE_NOT_CONFIGURED) {
        configured = false;
        notify();
      }
      const message = typeof body?.message === "string" ? body.message : `The speech endpoint answered HTTP ${res.status}.`;
      const catalog = res.status === 413 ? SPEECH_TOO_LONG : ((code as ChatErrorCode | undefined) ?? SPEECH_FAILED);
      throw voiceError(message, catalog);
    }
    if (configured === undefined) configured = true;
    let bytes: ArrayBuffer;
    try {
      bytes = await res.arrayBuffer();
    } catch (err) {
      if (timeout.aborted && !outer.aborted) throw voiceError("The speech endpoint took too long to answer.", "network", err);
      throw abortError(outer);
    }
    if (!bytes.byteLength) throw voiceError("The speech endpoint answered without audio.", SPEECH_FAILED);
    try {
      const audio = await decode(bytes, res.headers.get("content-type") ?? "");
      return { ...audio, text };
    } catch (err) {
      throw voiceError(`The speech audio could not be decoded: ${err instanceof Error ? err.message : String(err)}`, SPEECH_FAILED, err);
    }
  };

  return {
    id: options.id ?? "server-speaker",
    ...(options.label !== undefined && { label: options.label }),
    languages,
    status,
    subscribe(listener) {
      listeners.add(listener);
      void probe();
      return () => listeners.delete(listener);
    },
    setLanguage(next) {
      if (chatLanguage === next) return;
      chatLanguage = next;
      notify();
    },
    speak(input: SpeakerSpeakInput): AsyncIterable<SpeechChunk> {
      const language = input.language;
      if (!speaks(language)) {
        return (async function* () {
          yield* []; // a generator with nothing to yield: the first next() rejects, as before
          throw voiceError(`The hosted voice does not speak "${language}".`, SPEECH_LANGUAGE);
        })();
      }
      return speakSentences(input, (sentence, signal) => synthesize(sentence, language, signal), {
        maxChars,
        ...(options.lookahead !== undefined && { lookahead: options.lookahead }),
      });
    },
    createPlayback: (): SpeechPlayback => createPlayback(),
  };
}
