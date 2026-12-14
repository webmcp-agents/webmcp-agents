/** The transcriber worker's message router, apart from `self` so it is tested in Node. */
import type { Dictation, TranscriberEngine } from "./engine";
import type { FromWorker, ToWorker } from "./protocol";

/** Routes messages for one engine. Holds the dictations in progress, by id. */
export function createMessageHandler(engine: TranscriberEngine, post: (m: FromWorker) => void): (msg: ToWorker) => Promise<void> {
  const dictations = new Map<number, Dictation>();
  const fail = (id: number, err: unknown): void =>
    post({ id, type: "error", error: err instanceof Error ? err.message : String(err), name: (err as { name?: string })?.name });

  return async (msg) => {
    try {
      switch (msg.type) {
        case "init":
          await engine.init(msg.model, msg.device, (progress) => post({ id: msg.id, type: "progress", progress }), msg.bytes);
          post({ id: msg.id, type: "ready" });
          return;
        case "cached?":
          post({ id: msg.id, type: "cached", value: await engine.isCached(msg.model, msg.device) });
          return;
        case "start":
          dictations.set(
            msg.id,
            engine.start(msg.language, (event) => post({ id: msg.id, ...event })),
          );
          return;
        case "audio":
          dictations.get(msg.id)?.push(msg.samples);
          return;
        case "finish": {
          const dictation = dictations.get(msg.id);
          dictations.delete(msg.id);
          await dictation?.finish();
          post({ id: msg.id, type: "ended" });
          return;
        }
        case "dispose":
          dictations.clear();
          await engine.dispose();
          return;
        default:
          post({
            id: (msg as { id?: number }).id ?? -1,
            type: "error",
            error: `Unknown message type "${(msg as { type?: string }).type}"`,
          });
      }
    } catch (err) {
      dictations.delete(msg.id);
      fail(msg.id, err);
    }
  };
}
