import type { AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { VoiceResource } from "../chat/voice-types";

/** What every voice mock shares: a status a test can set, a scripted download, a model list, the language it was given. */
export interface MockVoiceResourceOptions {
  /** Its id. */
  id?: string;
  /** Its label. Default: none (the chat words its kind). */
  label?: string;
  /** Where it starts. Default `{ state: "ready" }`. */
  status?: AdapterStatus;
  /** The model list for a picker. Default: none. */
  models?: readonly ModelChoice[];
  /**
   * What `prepare()` reports on its way to `ready`: one `downloading` status per progress value, `{ state: "loading" }`
   * after them. Default `[0.5]`. Each step waits `stepMs`.
   */
  download?: readonly number[];
  /** Milliseconds between scripted steps (download progress, chunks, voice turns). Default 0 (one macrotask). */
  stepMs?: number;
}

/** The test-facing side every voice mock has. */
export interface MockVoiceResourceControls {
  /** Set the status (`needs-download`, `downloading`, `loading`, `ready`, `unavailable`, `error`) and tell subscribers. */
  setStatus(status: AdapterStatus): void;
  /** Every status it has reported, in order (the initial one first). */
  readonly statuses: readonly AdapterStatus[];
  /** How many times `prepare()` was called. */
  readonly prepares: number;
  /** The language the chat gave it last (`setLanguage`), if any. */
  readonly language: string | undefined;
  /** The model `selectModel` picked last, if any. */
  readonly selectedModel: string | undefined;
}

/** A pause of `ms` (0: one macrotask), cut short by `signal`. */
export const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Resolves when `signal` aborts (at once if it already has). */
export const aborted = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    signal.addEventListener("abort", () => resolve(), { once: true });
  });

const abortError = () => Object.assign(new Error("The download was cancelled."), { name: "AbortError" });

/**
 * The shared resource part of a voice mock: a status store with subscribers, a scripted `prepare` (needs-download →
 * downloading… → loading → ready; aborting returns to where it was and rejects with an `AbortError`), `models`,
 * `selectModel`, `setLanguage`.
 */
export function mockResource(defaults: { id: string }, options: MockVoiceResourceOptions) {
  let status: AdapterStatus = options.status ?? { state: "ready" };
  const statuses: AdapterStatus[] = [status];
  const listeners = new Set<() => void>();
  let prepares = 0;
  let language: string | undefined;
  let selectedModel: string | undefined;
  let models = options.models;
  const stepMs = options.stepMs ?? 0;

  const setStatus = (next: AdapterStatus) => {
    status = next;
    statuses.push(next);
    for (const listener of [...listeners]) listener();
  };

  const resource: VoiceResource & MockVoiceResourceControls = {
    id: options.id ?? defaults.id,
    ...(options.label ? { label: options.label } : {}),
    status: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async prepare(signal) {
      prepares++;
      if (status.state === "ready") return;
      const before = status;
      for (const progress of options.download ?? [0.5]) {
        if (signal?.aborted) break;
        setStatus({ state: "downloading", progress });
        await pause(stepMs, signal);
      }
      if (signal?.aborted) {
        setStatus(before);
        throw abortError();
      }
      setStatus({ state: "loading" });
      await pause(stepMs);
      setStatus({ state: "ready" });
    },
    ...(models
      ? {
          models: () => models!,
          async selectModel(id: string) {
            selectedModel = id;
            models = models!.map((m) => ({ ...m, selected: m.id === id }));
            setStatus(status);
          },
        }
      : {}),
    setLanguage(next) {
      language = next;
    },
    setStatus,
    get statuses() {
      return statuses;
    },
    get prepares() {
      return prepares;
    },
    get language() {
      return language;
    },
    get selectedModel() {
      return selectedModel;
    },
  };
  return { resource, stepMs };
}

/** Adds `extra`'s properties to `target`, getters kept as getters (`Object.assign` would read them once). */
export function extend<T extends object, U extends object>(target: T, extra: U): T & U {
  return Object.defineProperties(target, Object.getOwnPropertyDescriptors(extra)) as T & U;
}
