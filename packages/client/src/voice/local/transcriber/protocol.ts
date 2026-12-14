/**
 * Messages between the main thread and the transcriber worker, after `@webmcp-agents/client/local`'s: every request
 * carries an id its replies echo.
 */

/** Where the model runs. */
export type Device = "webgpu" | "wasm";

/** What the worker needs to load or check a model: everything comes from the main thread's table. */
export interface ModelSpec {
  repo: string;
  dtype: "q8" | "q4f16";
  runtime: "asr-pipeline" | "voxtral";
  /** Whisper takes the language; Moonshine and Voxtral do not. */
  takesLanguage: boolean;
}

/** Main thread → worker. */
export type ToWorker =
  /** Load the model and the voice detector. `bytes`: the known size, for progress before every file has started. */
  | { id: number; type: "init"; model: ModelSpec; device: Device; bytes?: number }
  /** Are the model's and the detector's files all in the browser cache? */
  | { id: number; type: "cached?"; model: ModelSpec; device: Device }
  /** Start a dictation: its replies (partial, final, ended) carry this id. */
  | { id: number; type: "start"; language: string }
  /** 16 kHz mono samples for the dictation `id` (the buffer is transferred). */
  | { id: number; type: "audio"; samples: Float32Array }
  /** The person stopped: finish the phrase in progress with a final chunk, then end. */
  | { id: number; type: "finish" }
  /** Free the model. */
  | { id: number; type: "dispose" };

/** Worker → main thread. */
export type FromWorker =
  | { id: number; type: "progress"; progress: number }
  | { id: number; type: "ready" }
  | { id: number; type: "cached"; value: boolean }
  | { id: number; type: "partial"; text: string }
  | { id: number; type: "final"; text: string }
  | { id: number; type: "ended" }
  | { id: number; type: "error"; error: string; name?: string };
