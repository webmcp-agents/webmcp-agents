/** Messages between the main thread and the speaker's worker. Every request carries an id its replies echo. */
import type { LocalSpeechModelId, SupertonicVoice } from "./models";
import type { SupertonicDevice } from "./supertonic";

/** Main thread → worker. */
export type ToSpeakerWorker =
  /** Download (or read from the cache) and open the model, and read the voice. Replies `progress`…, then `ready`. */
  | { id: number; type: "load"; model: LocalSpeechModelId; voice: SupertonicVoice; device: SupertonicDevice | "auto" }
  /** One sentence. Replies `audio`. Only the words go in; nothing leaves the worker but the samples (R-TTS-7). */
  | {
      id: number;
      type: "speak";
      model: LocalSpeechModelId;
      text: string;
      language: string;
      voice: SupertonicVoice;
      steps?: number;
      speed?: number;
    }
  /** Abandon request `target` (a load or a speak): it replies `error` with `name: "AbortError"`. */
  | { id: number; type: "abort"; target: number }
  /** Release the model's sessions. */
  | { id: number; type: "dispose" };

/** Worker → main thread. */
export type FromSpeakerWorker =
  | { id: number; type: "progress"; progress: number }
  | { id: number; type: "ready"; device: SupertonicDevice }
  | { id: number; type: "audio"; samples: Float32Array; sampleRate: number }
  /** `code`: the catalog code of a `VoiceError` (a language the model does not speak). */
  | { id: number; type: "error"; error: string; name?: string; code?: string };
