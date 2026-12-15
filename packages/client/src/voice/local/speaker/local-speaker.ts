/**
 * `createLocalSpeaker`: read-aloud with a model on the person's device (D32). The text never leaves the device
 * (R-TTS-7): it goes to the speaker's worker, and the only requests made are for the model's files, after the person
 * agreed (R-TTS-6). The voice is chosen by language (R-TTS-5); a language no on-device model speaks is `unavailable`,
 * never spoken with the wrong voice.
 */
import type { AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { Speaker, SpeakerSpeakInput, SpeechChunk, SpeechPlayback } from "../../../chat/voice-types";
import { createPlayback } from "../../audio/playback";
import { createWorkerBackend, type LocalSpeechBackend, type WorkerLike } from "./backend";
import { isAbort, SPEECH_FAILED, SPEECH_LANGUAGE, voiceError } from "./codes";
import {
  DEFAULT_SUPERTONIC_VOICE,
  LOCAL_SPEECH_MODELS,
  type LocalSpeechModelId,
  localSpeechModelFor,
  primaryLanguage,
  speechModelChoice,
  SUPERTONIC_VOICES,
  type SupertonicVoice,
} from "./models";
import { speakSentences } from "./stream";

/** Options for {@link createLocalSpeaker}. */
export interface LocalSpeakerOptions {
  /**
   * `"auto"` (default): the model that speaks the language (Supertonic 3 for each of its 31 languages). A model id uses
   * that model whatever the language, and is `unavailable` for a language it does not speak.
   */
  model?: "auto" | LocalSpeechModelId;
  /** One of the model's voices (Supertonic 3: `F1`–`F5`, `M1`–`M5`). Default `"F2"`. */
  voice?: SupertonicVoice;
  /**
   * The language to speak, whatever the chat's locale. Default: the chat's (it calls `setLanguage`), else the one
   * `speak` is given.
   */
  language?: string;
  /** Denoising steps per sentence: more is cleaner and slower. Default 5. */
  steps?: number;
  /** Speaking rate. Default 1.05. */
  speed?: number;
  /** Sentences synthesised ahead of the one playing. Default 1. */
  lookahead?: number;
  /** The speaker's worker, when your bundler cannot follow the package's own (see `createWorkerBackend`). */
  worker?: WorkerLike | (() => WorkerLike);
  /** Where the model runs. Default: the package's worker. Tests pass their own, so no model is downloaded. */
  backend?: LocalSpeechBackend;
  /** The id the chat knows it by. Default `"local-speaker"`. */
  id?: string;
  /** Shown when the chat names it. Default: the chat's own words for an on-device voice. */
  label?: string;
}

/** An on-device speaker: a `Speaker` with the model it would use now and a way to release it. */
export interface LocalSpeaker extends Speaker {
  /** The model for the current language, or `undefined` when none speaks it. */
  readonly model: LocalSpeechModelId | undefined;
  /** The voice it speaks with. */
  readonly voice: SupertonicVoice;
  /** Stop the worker and release the model (it loads again on the next use). */
  dispose(): void;
}

/**
 * Creates the on-device speaker. Nothing is fetched until the person agrees: `status()` is `needs-download` (with the
 * size) until the model is in the browser's cache, then `ready`; the model is read from the cache on the first
 * `speak` (`loading`, with progress).
 *
 * @example
 * import { createLocalSpeaker } from "@webmcp-agents/client/voice/local";
 * <AgentChat speaker={createLocalSpeaker()} />                                  // the chat's language, Supertonic 3
 * <AgentChat speaker={createLocalSpeaker({ voice: "M2", language: "ar" })} />   // always Arabic, a male voice
 */
export function createLocalSpeaker(options: LocalSpeakerOptions = {}): LocalSpeaker {
  const voice = options.voice ?? DEFAULT_SUPERTONIC_VOICE;
  if (!SUPERTONIC_VOICES.includes(voice)) {
    throw new TypeError(`Unknown voice "${voice}". Supertonic 3's voices: ${SUPERTONIC_VOICES.join(", ")}.`);
  }
  let forced: LocalSpeechModelId | undefined = options.model && options.model !== "auto" ? options.model : undefined;
  if (forced && !LOCAL_SPEECH_MODELS[forced]) {
    throw new TypeError(`Unknown on-device speech model "${forced}". Models: ${Object.keys(LOCAL_SPEECH_MODELS).join(", ")}.`);
  }
  let backend: LocalSpeechBackend | undefined = options.backend;
  const getBackend = (): LocalSpeechBackend => (backend ??= createWorkerBackend({ worker: options.worker }));

  // ---------- state ----------
  let chatLanguage: string | undefined;
  const cached = new Map<LocalSpeechModelId, boolean>();
  const checking = new Map<LocalSpeechModelId, Promise<boolean>>();
  const loaded = new Set<LocalSpeechModelId>();
  let phase: { state: "idle" } | { state: "downloading" | "loading"; progress?: number } | { state: "error"; error: string } = {
    state: "idle",
  };
  let preparing: Promise<void> | undefined;
  let speaking = 0;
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

  const language = (given?: string): string | undefined => options.language ?? chatLanguage ?? given;

  /** The model for `lang`: the app's when it named one (if it speaks `lang`), else the one that speaks it. */
  const modelFor = (lang: string | undefined): LocalSpeechModelId | undefined => {
    if (forced) {
      if (lang === undefined) return forced;
      return LOCAL_SPEECH_MODELS[forced].languages.includes(primaryLanguage(lang)) ? forced : undefined;
    }
    // no language yet: the default model, so the download card can say what read-aloud would fetch
    return lang === undefined ? "supertonic-3" : localSpeechModelFor(lang);
  };

  /** Ask the backend once per model whether it is on the device; the status follows the answer. */
  const check = (model: LocalSpeechModelId): Promise<boolean> => {
    const known = cached.get(model);
    if (known !== undefined) return Promise.resolve(known);
    let pending = checking.get(model);
    if (!pending) {
      pending = Promise.resolve()
        .then(() => getBackend().cached(model, voice))
        .catch(() => false)
        .then((value) => {
          checking.delete(model);
          // a load finished meanwhile wins: the model is there
          if (!cached.has(model)) cached.set(model, value);
          notify();
          return cached.get(model)!;
        });
      checking.set(model, pending);
    }
    return pending;
  };

  const status = (): AdapterStatus => {
    const lang = language();
    const model = modelFor(lang);
    let key: string;
    let next: AdapterStatus;
    if (!model) {
      key = `unavailable:${lang}`;
      next = {
        state: "unavailable",
        reason: forced ? `${LOCAL_SPEECH_MODELS[forced].label} does not speak "${lang}".` : `No on-device voice speaks "${lang}".`,
        code: SPEECH_LANGUAGE,
      };
    } else if (phase.state === "downloading" || phase.state === "loading") {
      key = `${phase.state}:${phase.progress ?? ""}`;
      next =
        phase.state === "downloading"
          ? { state: "downloading", progress: phase.progress ?? 0 }
          : { state: "loading", ...(phase.progress !== undefined && { progress: phase.progress }) };
    } else if (phase.state === "error") {
      key = `error:${phase.error}`;
      next = { state: "error", error: phase.error };
    } else if (loaded.has(model) || cached.get(model) === true) {
      key = "ready";
      next = { state: "ready" };
    } else {
      // not known yet, or not on the device: the person is asked before anything is fetched
      if (!cached.has(model)) void check(model);
      key = `needs-download:${model}`;
      next = { state: "needs-download", bytes: LOCAL_SPEECH_MODELS[model].bytes };
    }
    if (snapshot?.key !== key) snapshot = { key, status: next };
    return snapshot.status;
  };

  /** Load `model` (download when it is not on the device): the person's click, or the first `speak` of a cached one. */
  const load = (model: LocalSpeechModelId, signal?: AbortSignal): Promise<void> => {
    if (loaded.has(model)) return Promise.resolve();
    if (preparing) return preparing;
    const download = cached.get(model) !== true;
    phase = { state: download ? "downloading" : "loading", ...(download && { progress: 0 }) };
    notify();
    const run = getBackend()
      .load(
        model,
        voice,
        (progress) => {
          if (phase.state !== "downloading" && phase.state !== "loading") return;
          phase = { state: phase.state, progress };
          notify();
        },
        signal,
      )
      .then(
        () => {
          loaded.add(model);
          cached.set(model, true);
          phase = { state: "idle" };
        },
        (err: unknown) => {
          if (isAbort(err)) {
            // cancelled: back to where it was, nothing half kept
            phase = { state: "idle" };
            throw err;
          }
          const message = err instanceof Error ? err.message : String(err);
          phase = { state: "error", error: message };
          throw voiceError(`The voice could not load: ${message}`, SPEECH_FAILED, err);
        },
      )
      .finally(() => {
        preparing = undefined;
        notify();
      });
    preparing = run;
    return run;
  };

  const speaker: LocalSpeaker = {
    id: options.id ?? "local-speaker",
    ...(options.label !== undefined && { label: options.label }),
    get languages() {
      return forced ? LOCAL_SPEECH_MODELS[forced].languages : [...new Set(Object.values(LOCAL_SPEECH_MODELS).flatMap((m) => m.languages))];
    },
    get model() {
      return modelFor(language());
    },
    voice,
    status,
    subscribe(listener) {
      listeners.add(listener);
      const model = modelFor(language());
      if (model) void check(model);
      return () => listeners.delete(listener);
    },
    setLanguage(next) {
      if (chatLanguage === next) return;
      chatLanguage = next;
      const model = modelFor(language());
      if (model) void check(model);
      notify();
    },
    models(): readonly ModelChoice[] {
      const model = modelFor(language());
      return model ? [speechModelChoice(model, { cached: loaded.has(model) || cached.get(model) === true, selected: true })] : [];
    },
    async selectModel(id) {
      if (!(id in LOCAL_SPEECH_MODELS)) throw new TypeError(`Unknown on-device speech model "${id}".`);
      if (speaking) throw voiceError("Wait for the voice to finish before switching models.", "busy");
      forced = id as LocalSpeechModelId;
      notify();
    },
    async prepare(signal) {
      const lang = language();
      const model = modelFor(lang);
      if (!model) throw voiceError(`No on-device voice speaks "${lang}".`, SPEECH_LANGUAGE);
      await load(model, signal);
    },
    speak(input: SpeakerSpeakInput): AsyncIterable<SpeechChunk> {
      return (async function* () {
        const lang = options.language ?? input.language;
        const model = modelFor(lang);
        if (!model) throw voiceError(`No on-device voice speaks "${lang}".`, SPEECH_LANGUAGE);
        speaking++;
        try {
          if (!loaded.has(model)) {
            // only a voice already on the device loads here; a download waits for the person's click (prepare)
            if (!(await check(model))) {
              throw voiceError(`The voice for "${lang}" is not downloaded yet: call prepare() from the person's click.`, SPEECH_FAILED);
            }
            try {
              await load(model, input.signal);
            } catch (err) {
              if (input.signal.aborted || isAbort(err)) return;
              throw err;
            }
          }
          if (input.signal.aborted) return;
          try {
            yield* speakSentences(
              input,
              (sentence, signal) =>
                getBackend().synthesize(
                  {
                    model,
                    text: sentence,
                    language: lang,
                    voice,
                    ...(options.steps !== undefined && { steps: options.steps }),
                    ...(options.speed !== undefined && { speed: options.speed }),
                  },
                  signal,
                ),
              { ...(options.lookahead !== undefined && { lookahead: options.lookahead }) },
            );
          } catch (err) {
            // a failed synthesis may have taken the worker with it (a fresh one has nothing loaded): the next press
            // loads the model again, from the cache
            if (!isAbort(err)) loaded.delete(model);
            throw err;
          }
        } finally {
          speaking--;
        }
      })();
    },
    createPlayback: (): SpeechPlayback => createPlayback(),
    dispose() {
      backend?.dispose();
      if (!options.backend) backend = undefined;
      loaded.clear();
      phase = { state: "idle" };
      notify();
    },
  };
  return speaker;
}
