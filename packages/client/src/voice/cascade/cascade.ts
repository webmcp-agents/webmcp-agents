/**
 * Voice mode as a cascade (D33, R-VOICE-6, R-VOICE-7): the person's phrase, transcribed, is sent as their message
 * through the chat's own run (`context.send`, the same call typing makes), and the reply is spoken sentence by
 * sentence while it streams. There is no model loop here: the adapter, the agent's instructions, its tool selection,
 * skills, the catalog and the confirm gate all behave as in a typed conversation. With an on-device transcriber,
 * speaker and adapter, nothing leaves the device.
 */
import type { ChatErrorCode, ModelChoice } from "@webmcp-agents/core/internal";
import type {
  MicrophoneCapture,
  Speaker,
  SpeechPlayback,
  Transcriber,
  VoiceContext,
  VoiceEnd,
  VoiceEngine,
  VoiceReply,
  VoiceReplyEnd,
  VoiceSession,
  VoiceSessionSnapshot,
} from "../../chat/voice-types";
import { SPEECH_SAMPLE_RATE } from "../audio/constants";
import { type AsyncQueue, createAsyncQueue } from "../audio/queue";
import { sentencesOf } from "../local/speaker/sentences";
import { createVoiceDetector, type VoiceActivity } from "../vad/detector";
import { createEnergyVad } from "../vad/energy";
import type { VadModel } from "../vad/model";
import { cascadeStatus, downloadOf, loadsFromDevice, stableStatus, statusOf } from "./resource";

/** Options for {@link createCascadeVoice}. */
export interface CascadeVoiceOptions {
  /**
   * The ears: any `Transcriber` that can open the microphone (`openMicrophone`; the voice package's factories set it).
   * Its final text per phrase starts a turn; its partial text while the agent speaks is a barge-in.
   */
  transcriber: Transcriber;
  /** The mouth: any `Speaker` that can play (`createPlayback`; the voice package's factories set it). */
  speaker: Speaker;
  /**
   * Scores the microphone's frames for barge-in (the person starting to talk while the agent speaks). Default:
   * `createEnergyVad()`, which downloads nothing. Pass Silero (`loadSileroVad`) for noisy rooms; a function is called
   * once per session, when it starts.
   */
  vad?: VadModel | (() => VadModel | Promise<VadModel>);
  /**
   * Whether the person can talk over the agent: speech heard while it speaks stops the audio at once and ends the
   * run at its next step boundary. Without headphones the agent's own voice can reach the microphone; echo
   * cancellation removes most of it. Default true.
   */
  bargeIn?: boolean;
  /**
   * How long the person must speak over the agent before it stops, in ms: a cough or a click is not a barge-in. A
   * partial transcript while the agent speaks stops it at once. Default 250.
   */
  bargeInMs?: number;
  /** The session ends (`reason: "idle"`) after this long with nobody speaking and nothing running, in ms. Default 60000. */
  idleMs?: number;
  /** The session ends (`reason: "max-duration"`, after the reply under way) after this long, in ms. Default 600000 (10 minutes). */
  maxDurationMs?: number;
  /** Its id. Default "cascade". */
  id?: string;
  /** Its name, when the chat names it. Default: the chat's own words for voice mode. */
  label?: string;
}

/** The cascade engine, with its two pieces. */
export interface CascadeVoice extends VoiceEngine {
  /** The transcriber it listens with. */
  readonly transcriber: Transcriber;
  /** The speaker it replies with. */
  readonly speaker: Speaker;
  /** What `prepare()` would download, for the one consent offer: the transcriber's model and the speaker's voice. */
  downloads(): readonly ModelChoice[];
}

/** The defaults, exported for the docs and the tests. */
export const CASCADE_DEFAULTS = { bargeInMs: 250, idleMs: 60_000, maxDurationMs: 600_000 } as const;

/** A failure's catalog code (a `VoiceError`'s or a `MicrophoneError`'s), or `fallback`. */
const codeOf = (err: unknown, fallback: ChatErrorCode): ChatErrorCode => {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" ? (code as ChatErrorCode) : fallback;
};
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const isAbort = (err: unknown): boolean => (err as { name?: string } | null)?.name === "AbortError";

/** A tool's id read as words: `place_order` → "place order". */
const toolWords = (name: string): string => name.replace(/[_.-]+/g, " ").trim();

/** English, for a catalog that blanks the key: the line said once when a gated tool waits for a click (R-VOICE-5). */
const NEEDS_CLICK_EN = (tool: string): string =>
  `${tool} is waiting for you. Click Confirm on the page or in the chat; I can't confirm it by voice.`;

/** An iterable that yields nothing and ends when `signal` aborts (for a transcriber that records by itself). */
async function* silence(signal: AbortSignal): AsyncGenerator<Float32Array> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}

/** Words as the echo check compares them: lower case, letters and digits only, single spaces. */
const normalize = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** How long a sentence the agent said can still come back through the microphone as an echo, in ms. */
const ECHO_MS = 4000;

/** How a reply ended when its last words must not be flushed or kept playing: stopped, failed, cut. */
const cutShort = (end: VoiceReplyEnd): boolean => end.reason === "aborted" || end.reason === "error" || end.reason === "interrupted";

/** A reply being spoken. */
interface Active {
  reply: VoiceReply | undefined;
  /** Aborted to stop speaking it (barge-in, a newer phrase, the end). */
  speak: AbortController;
  /** The sentences to speak, in order: the reply's, and a needs-a-click line when a tool parks. */
  sentences: AsyncQueue<string>;
  /** Stops the sentence splitter without flushing its last, unfinished words (a stopped or failed reply). */
  pump: AbortController;
  played: boolean;
  result: VoiceReplyEnd | undefined;
}

/**
 * Voice mode built from a transcriber and a speaker (D33). Pass it to `<AgentChat voice>`; the chat asks for the
 * microphone and for every download both pieces need in one offer, then calls `start` in the person's press.
 *
 * A turn: the transcriber's final text for a phrase → `context.send(text)` (an ordinary typed turn: the adapter, the
 * agent, its tools, the confirm gate) → the reply's words split into sentences as they stream → `speaker.speak` →
 * playback. Silence sends nothing. Speech over the reply stops it (barge-in, R-VOICE-6). A tool waiting for a click
 * makes it say so once; nothing it hears confirms (R-VOICE-5).
 *
 * @example
 * import { createCascadeVoice, createServerSpeaker } from "@webmcp-agents/client/voice";
 * import { createLocalTranscriber } from "@webmcp-agents/client/voice/local";
 * const voice = createCascadeVoice({ transcriber: createLocalTranscriber(), speaker: createServerSpeaker() });
 * <AgentChat voice={voice} />
 */
export function createCascadeVoice(options: CascadeVoiceOptions): CascadeVoice {
  const { transcriber, speaker } = options;
  if (!transcriber || !speaker)
    throw new TypeError("createCascadeVoice needs a transcriber and a speaker, e.g. createCascadeVoice({ transcriber, speaker }).");
  const pieces = [transcriber, speaker] as const;
  const bargeIn = options.bargeIn ?? true;
  const bargeInMs = options.bargeInMs ?? CASCADE_DEFAULTS.bargeInMs;
  const idleMs = options.idleMs ?? CASCADE_DEFAULTS.idleMs;
  const maxDurationMs = options.maxDurationMs ?? CASCADE_DEFAULTS.maxDurationMs;

  const status = stableStatus(() => cascadeStatus(pieces));
  /**
   * One entry for the chat's consent flow: `cached` when nothing needs a real download (a model already on the
   * device just loads, without asking), and the size of what does.
   */
  const label = options.label ?? "Voice mode";
  const models = (): ModelChoice[] => {
    const needed = pieces.filter((p) => statusOf(p).state === "needs-download" && !loadsFromDevice(p));
    const bytes = needed.reduce((sum, p) => {
      const s = statusOf(p);
      return sum + (s.state === "needs-download" ? (s.bytes ?? 0) : 0);
    }, 0);
    return [{ id: options.id ?? "cascade", label, brief: "", selected: true, cached: needed.length === 0, ...(bytes > 0 && { bytes }) }];
  };

  const start = (context: VoiceContext): VoiceSession => {
    const stop = new AbortController();
    const listeners = new Set<() => void>();
    let snapshot: VoiceSessionSnapshot = { state: "connecting", muted: false };
    let finish!: (end: VoiceEnd) => void;
    const ended = new Promise<VoiceEnd>((resolve) => {
      finish = resolve;
    });
    let connected = false;
    let mic: MicrophoneCapture | undefined;
    let playback: SpeechPlayback | undefined;
    let active: Active | undefined;
    /** A line said outside a reply (a park after the reply's words ended). */
    let aside: AbortController | undefined;
    let endAfterReply = false;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let maxTimer: ReturnType<typeof setTimeout> | undefined;
    let bargeTimer: ReturnType<typeof setTimeout> | undefined;
    let detecting: { readonly speaking: boolean } | undefined;
    /** When the detector last heard speech start, and how long the last stretch of speech lasted (ms). */
    let speechStartedAt: number | undefined;
    /**
     * Milliseconds of frames that scored as speech since the detector's last `speech-start`: the detector stays
     * "speaking" through 500 ms of trailing silence, so a click would otherwise pass for `bargeInMs` of talk.
     */
    let voicedMs = 0;
    let lastSpeech: { endedAt: number; ms: number } | undefined;
    /** What the agent said lately: a phrase heard that is only these words is its own voice coming back. */
    const spoken: { words: string; at: number; owner?: Active }[] = [];
    /** The VAD model this session built (`options.vad` as a function): released when the session ends. */
    let ownModel: VadModel | undefined;
    const spokenParks = new Set<string>();

    const set = (next: Partial<VoiceSessionSnapshot>): void => {
      if (snapshot.state === "ended") return;
      const merged = { ...snapshot, ...next };
      if (merged.state === snapshot.state && merged.muted === snapshot.muted && merged.end === snapshot.end) return;
      snapshot = merged;
      for (const listener of [...listeners]) listener();
    };

    // ---------- the end: every way out releases the microphone and stops playback ----------
    const end = (result: VoiceEnd): void => {
      if (snapshot.state === "ended") return;
      stop.abort();
      clearTimeout(idleTimer);
      clearTimeout(maxTimer);
      clearTimeout(bargeTimer);
      offToolEvents();
      mic?.stop();
      // a model this session built is released; one the app passed is the app's (its state is reset)
      if (ownModel) void Promise.resolve(ownModel.dispose?.()).catch(() => {});
      else if (typeof options.vad === "object") options.vad.reset();
      if (active) quiet(active);
      aside?.abort();
      playback?.stop();
      playback?.close();
      set({ state: "ended", end: result });
      finish(result);
    };

    /** Stop speaking `entry` now and end its run at the next step boundary (a page tool in flight finishes). */
    const quiet = (entry: Active): void => {
      entry.speak.abort();
      entry.pump.abort();
      entry.sentences.end();
      entry.reply?.interrupt();
    };

    // ---------- the state: speaking while audio plays, thinking while a reply runs, listening otherwise ----------
    const refresh = (): void => {
      if (!connected || snapshot.state === "ended") return;
      const playing = playback?.playing() ?? false;
      // a reply whose run has ended and whose last sentence is out has nothing left to think about (its playback's
      // own end can be heard a moment before `settle`)
      const thinking = !!active && !(active.result && active.sentences.ended);
      set({ state: playing ? "speaking" : thinking ? "thinking" : "listening" });
      if (!playing && !thinking && endAfterReply) {
        end({ reason: "max-duration" });
        return;
      }
      armIdle();
    };
    const armIdle = (): void => {
      clearTimeout(idleTimer);
      if (snapshot.state !== "listening") return;
      idleTimer = setTimeout(() => {
        if (detecting?.speaking) return armIdle(); // mid-phrase: not idle
        if (snapshot.state === "listening") end({ reason: "idle" });
      }, idleMs);
    };
    const activity = (): void => armIdle();

    // ---------- barge-in (R-VOICE-6): the audio stops at once, the unspoken part never plays ----------
    const interruptNow = (): void => {
      clearTimeout(bargeTimer);
      if (snapshot.state !== "speaking") return;
      if (active) quiet(active);
      // listening again at once: the cut reply settles in the background (a tool in flight finishes, its card shows it)
      active = undefined;
      aside?.abort();
      playback?.stop();
      refresh();
    };
    const onActivity = (event: VoiceActivity): void => {
      activity();
      if (event.type === "speech-start") {
        speechStartedAt = Date.now();
      } else if (speechStartedAt !== undefined) {
        lastSpeech = { endedAt: Date.now(), ms: voicedMs };
        speechStartedAt = undefined;
      }
      if (event.type === "speech-start") {
        if (!bargeIn || snapshot.muted || snapshot.state !== "speaking") return;
        clearTimeout(bargeTimer);
        // the person has talked over it once `bargeInMs` of their frames scored as speech, not merely that long ago
        const check = (): void => {
          if (!detecting?.speaking || snapshot.state !== "speaking") return;
          if (voicedMs >= bargeInMs) interruptNow();
          else bargeTimer = setTimeout(check, 30);
        };
        bargeTimer = setTimeout(check, bargeInMs);
      } else clearTimeout(bargeTimer);
    };

    /** The agent's own words coming back through the microphone (echo cancellation let them through). */
    const isEcho = (words: string): boolean => {
      const heard = normalize(words);
      if (!heard) return true;
      const now = Date.now();
      // the reply still playing is kept whole (a fast model writes it long before it is said); older lines for ECHO_MS
      for (let i = spoken.length - 1; i >= 0; i--) {
        const line = spoken[i]!;
        if (now - line.at > ECHO_MS && (!line.owner || line.owner !== active)) spoken.splice(i, 1);
      }
      return spoken.some((s) => ` ${s.words} `.includes(` ${heard} `));
    };
    /**
     * Whether words heard while the agent speaks are the person talking over it: barge-in is on, they are not the
     * agent's own voice, and (with a detector) the person spoke for at least `bargeInMs` (a cough heard as "Thank you."
     * is not). A partial transcript passes on the words alone: it is heard while they are still talking.
     */
    const talksOver = (words: string, final: boolean): boolean => {
      if (!bargeIn || isEcho(words)) return false;
      if (!final || !detecting) return true;
      const now = Date.now();
      if (speechStartedAt !== undefined && voicedMs >= bargeInMs) return true;
      return lastSpeech !== undefined && lastSpeech.ms >= bargeInMs && now - lastSpeech.endedAt < ECHO_MS;
    };

    // ---------- speaking: a reply's sentences, and the needs-a-click line ----------
    const speak = (entry: Active): void => {
      const audio = speaker.speak({ text: entry.sentences, language: context.language, signal: entry.speak.signal });
      void playback!
        .play(audio, entry.speak.signal)
        .catch((err: unknown) => {
          if (!isAbort(err) && !entry.speak.signal.aborted)
            end({ reason: "error", code: codeOf(err, "speech_failed" as ChatErrorCode), error: messageOf(err) });
        })
        .finally(() => {
          entry.played = true;
          settle(entry);
        });
    };
    const settle = (entry: Active): void => {
      if (!entry.played || !entry.result) return;
      if (active === entry) active = undefined;
      refresh();
    };
    const say = (line: string): void => {
      spoken.push({ words: normalize(line), at: Date.now() });
      if (active && !active.sentences.ended) {
        active.sentences.push(line);
        return;
      }
      aside?.abort();
      const own = new AbortController();
      aside = own;
      void playback!
        .play(speaker.speak({ text: line, language: context.language, signal: own.signal }), own.signal)
        .catch(() => {})
        .finally(() => {
          if (aside === own) aside = undefined;
          refresh();
        });
    };

    /** A phrase the person finished: their message, the reply spoken as it streams. */
    const turn = (text: string): void => {
      // a newer phrase while a reply runs: that reply stops (its run ends at the next step boundary) and this one goes
      if (active) quiet(active);
      aside?.abort();
      playback?.stop();
      const entry: Active = {
        reply: undefined,
        speak: new AbortController(),
        sentences: createAsyncQueue<string>(),
        pump: new AbortController(),
        played: false,
        result: undefined,
      };
      active = entry;
      refresh();
      const reply = context.send(text);
      entry.reply = reply;
      if (entry.speak.signal.aborted) reply.interrupt();
      // the reply's words, then, once they end, how the reply ended: a stopped or failed one flushes nothing (the
      // splitter's unfinished last words are dropped, never spoken as a fragment)
      const words = (async function* (): AsyncGenerator<string> {
        yield* reply.text;
        if (cutShort(await reply.done)) entry.pump.abort();
      })();
      void (async () => {
        try {
          for await (const sentence of sentencesOf(words, AbortSignal.any([entry.speak.signal, entry.pump.signal]))) {
            spoken.push({ words: normalize(sentence), at: Date.now(), owner: entry });
            entry.sentences.push(sentence);
          }
        } finally {
          entry.sentences.end();
        }
      })().catch(() => {});
      void reply.done.then((result) => {
        entry.result = result;
        // Stop, a new conversation or a restore aborted the run: its voice stops now, as its text did
        if (result.reason === "aborted" && !entry.speak.signal.aborted) {
          entry.speak.abort();
          entry.pump.abort();
          entry.sentences.end();
          if (active === entry) playback?.stop();
        }
        settle(entry);
      });
      speak(entry);
    };

    // ---------- a gated tool waits for a click: say so once; nothing heard confirms it (R-VOICE-5, R-HITL-2) ----------
    const offToolEvents = context.onToolEvent((event) => {
      if (event.type !== "park" || !event.confirmable || spokenParks.has(event.id) || snapshot.state === "ended") return;
      spokenParks.add(event.id);
      const words = toolWords(event.name);
      // the chat's catalog words it in the page's language; an override that blanks it gives "" (then English)
      const translated = context.translate("voice.mode.needsClick", { tool: words, prompt: event.prompt });
      say(translated || NEEDS_CLICK_EN(words));
    });

    const session: VoiceSession = {
      snapshot: () => snapshot,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      level: () => (connected && snapshot.state === "listening" && !snapshot.muted ? (mic?.level() ?? 0) : 0),
      mute(muted = true) {
        set({ muted });
        activity();
      },
      end: (reason = "user") => end({ reason }),
      ended,
    };

    // ---------- 1. in the person's press: the microphone and the audio context ----------
    if (!transcriber.openMicrophone || !speaker.createPlayback) {
      const missing = !transcriber.openMicrophone ? "transcriber has no openMicrophone" : "speaker has no createPlayback";
      queueMicrotask(() =>
        end({ reason: "error", code: "voice_unavailable" as ChatErrorCode, error: `createCascadeVoice: the ${missing}.` }),
      );
      return session;
    }
    let opening: Promise<MicrophoneCapture>;
    try {
      opening = transcriber.openMicrophone({ ...(context.deviceId && { deviceId: context.deviceId }), signal: stop.signal });
    } catch (err) {
      opening = Promise.reject(err);
    }
    try {
      playback = speaker.createPlayback();
    } catch (err) {
      opening.then(
        (m) => m.stop(),
        () => {},
      );
      queueMicrotask(() => end({ reason: "error", code: codeOf(err, "speech_failed" as ChatErrorCode), error: messageOf(err) }));
      return session;
    }
    const offPlayback = playback.subscribe(refresh);
    void ended.then(offPlayback);

    // ---------- 2. after it: models on the device load, the microphone opens, listening starts ----------
    void (async () => {
      for (const piece of pieces) {
        const now = statusOf(piece);
        if (now.state === "ready") continue;
        if (now.state === "unavailable") throw Object.assign(new Error(now.reason), { code: now.code ?? "voice_unavailable" });
        if (now.state === "needs-download" && piece.models?.().find((m) => m.selected)?.cached !== true)
          throw Object.assign(new Error(`${piece.id} needs its download first: the chat offers it before voice mode starts.`), {
            code: "voice_unavailable",
          });
        await piece.prepare?.(stop.signal);
      }
      mic = await opening;
      if (stop.signal.aborted) return mic.stop();

      // one capture, two readers: the transcriber and the barge-in detector; muted, both hear silence
      const toTranscriber = createAsyncQueue<Float32Array>();
      const toDetector = createAsyncQueue<Float32Array>();
      /** False once barge-in detection failed: nothing reads `toDetector` any more, so nothing is pushed. */
      let feedDetector = true;
      const frames = mic.frames;
      void (async () => {
        try {
          for await (const frame of frames) {
            if (stop.signal.aborted) break;
            const heard = snapshot.muted ? new Float32Array(frame.length) : frame;
            if (!transcriber.listensItself) toTranscriber.push(heard);
            if (feedDetector) toDetector.push(heard);
          }
        } finally {
          toTranscriber.end();
          toDetector.end();
        }
      })().catch(() => {});
      void (async () => {
        let model: VadModel;
        if (typeof options.vad === "function") {
          model = await options.vad();
          ownModel = model;
          // built after the session ended: released at once
          if (stop.signal.aborted) return void Promise.resolve(model.dispose?.()).catch(() => {});
        } else model = options.vad ?? createEnergyVad();
        const frameMs = (model.frameSize / SPEECH_SAMPLE_RATE) * 1000;
        const counted: VadModel = {
          frameSize: model.frameSize,
          reset: () => model.reset(),
          async score(frame) {
            const score = await model.score(frame);
            if (!detector.speaking) voicedMs = 0; // a new phrase (this frame may start it)
            if (score >= 0.5) voicedMs += frameMs; // the detector's own threshold
            return score;
          },
        };
        const detector = createVoiceDetector({ model: counted });
        detecting = detector;
        for await (const frame of toDetector) {
          if (stop.signal.aborted) break;
          for (const event of await detector.push(frame)) onActivity(event);
        }
      })().catch((err: unknown) => {
        // no detector: stop feeding it (the frames would pile up unread) and barge-in goes by the words alone
        feedDetector = false;
        toDetector.end();
        detecting = undefined;
        console.warn("[web-agents/voice] barge-in detection stopped:", messageOf(err));
      });

      connected = true;
      refresh();
      maxTimer = setTimeout(() => {
        if (snapshot.state === "listening" && !active) end({ reason: "max-duration" });
        else endAfterReply = true;
      }, maxDurationMs);

      // ---------- 3. listen: a final phrase is a turn; words while the agent speaks are a barge-in ----------
      const audio = transcriber.listensItself ? silence(stop.signal) : toTranscriber;
      for await (const chunk of transcriber.listen({ audio, language: context.language, signal: stop.signal })) {
        if (stop.signal.aborted) break;
        if (snapshot.muted) continue; // nothing said while muted is heard
        const words = chunk.text.trim();
        if (!words) continue; // silence starts nothing
        activity();
        // words while the agent speaks: the person talking over it (barge-in), else not theirs to send (the agent's own
        // voice coming back, a cough, or barge-in off)
        if (snapshot.state === "speaking") {
          if (!talksOver(words, chunk.final)) continue;
          if (!chunk.final) {
            interruptNow();
            continue;
          }
        } else if (!chunk.final) continue;
        turn(words);
      }
      // the transcriber ended on its own: the microphone went away
      if (!stop.signal.aborted) end({ reason: "error", code: "microphone_failed" as ChatErrorCode, error: "The microphone stopped." });
    })().catch((err: unknown) => {
      if (stop.signal.aborted) return;
      end({ reason: "error", code: codeOf(err, "voice_failed" as ChatErrorCode), error: messageOf(err) });
    });

    return session;
  };

  return {
    id: options.id ?? "cascade",
    ...(options.label && { label: options.label }),
    transcriber,
    speaker,
    status,
    subscribe(listener) {
      const offs = pieces.map((p) => p.subscribe?.(listener));
      return () => {
        for (const off of offs) off?.();
      };
    },
    async prepare(signal) {
      // one consent, both downloads, one after the other
      for (const piece of pieces) {
        const now = statusOf(piece).state;
        if (now === "ready" || now === "unavailable") continue;
        await piece.prepare?.(signal);
      }
    },
    setLanguage(language) {
      for (const piece of pieces) piece.setLanguage?.(language);
    },
    models,
    downloads: () =>
      [downloadOf(transcriber, "Speech recognition"), downloadOf(speaker, "Voice")].filter((m): m is ModelChoice => m !== undefined),
    start,
  };
}
