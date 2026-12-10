/**
 * The speaker worker's message router, apart from `self` so it runs in Node tests with an injected engine. Requests
 * run one at a time (the engine's sessions are not safe for overlapping runs); an `abort` reaches the one running or
 * one still waiting at once.
 */
import type { LocalSpeechModelId } from "./models";
import type { FromSpeakerWorker, ToSpeakerWorker } from "./protocol";
import type { SupertonicEngine } from "./supertonic";

/** Handles one message; replies go through `post` (with the samples' buffer to transfer, for `audio`). */
export type SpeakerMessageHandler = (message: ToSpeakerWorker, post: (reply: FromSpeakerWorker, transfer?: Transferable[]) => void) => void;

/**
 * Creates the router. `engineFor` builds a model's engine the first time it is asked for (in the worker: onnxruntime-web
 * loaded by dynamic import, the Cache API store); later requests reuse it.
 */
export function createSpeakerMessageHandler(
  engineFor: (model: LocalSpeechModelId) => SupertonicEngine | Promise<SupertonicEngine>,
): SpeakerMessageHandler {
  const engines = new Map<LocalSpeechModelId, Promise<SupertonicEngine>>();
  const controllers = new Map<number, AbortController>();
  let chain: Promise<void> = Promise.resolve();

  const engine = (model: LocalSpeechModelId): Promise<SupertonicEngine> => {
    let pending = engines.get(model);
    if (!pending) {
      pending = Promise.resolve().then(() => engineFor(model));
      pending.catch(() => engines.delete(model));
      engines.set(model, pending);
    }
    return pending;
  };

  return (message, post) => {
    const fail = (err: unknown) =>
      post({
        id: message.id,
        type: "error",
        error: err instanceof Error ? err.message : String(err),
        name: (err as { name?: string } | null)?.name,
        ...(typeof (err as { code?: unknown } | null)?.code === "string" && { code: (err as { code: string }).code }),
      });

    if (message.type === "abort") {
      controllers.get(message.target)?.abort();
      return;
    }

    const controller = new AbortController();
    controllers.set(message.id, controller);
    const { signal } = controller;
    const run = async (): Promise<void> => {
      try {
        if (signal.aborted) {
          const err = new Error("The operation was aborted.");
          err.name = "AbortError";
          throw err;
        }
        switch (message.type) {
          case "load": {
            const e = await engine(message.model);
            await e.load({
              device: message.device,
              signal,
              onProgress: (progress) => post({ id: message.id, type: "progress", progress }),
            });
            await e.loadVoice(message.voice, signal);
            post({ id: message.id, type: "ready", device: e.device ?? "wasm" });
            return;
          }
          case "speak": {
            const e = await engine(message.model);
            const audio = await e.synthesize(message.text, message.language, {
              voice: message.voice,
              steps: message.steps,
              speed: message.speed,
              signal,
            });
            post({ id: message.id, type: "audio", samples: audio.samples, sampleRate: audio.sampleRate }, [audio.samples.buffer]);
            return;
          }
          case "dispose": {
            for (const pending of engines.values()) await (await pending).dispose();
            engines.clear();
            post({ id: message.id, type: "ready", device: "wasm" });
            return;
          }
          default:
            throw new Error(`Unknown message type "${(message as { type?: string }).type}"`);
        }
      } catch (err) {
        fail(err);
      } finally {
        controllers.delete(message.id);
      }
    };
    chain = chain.then(run, run);
  };
}
