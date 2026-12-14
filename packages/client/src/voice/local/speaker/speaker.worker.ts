/**
 * The on-device speaker's worker: the only place onnxruntime-web is loaded, so synthesis never blocks the page's main
 * thread (and with it the agent cursor's animation). Weights come from Hugging Face through the Cache API store, only
 * after the person agreed (the main thread sends `load` from their click). The text never leaves this worker.
 */
import { createAssetStore } from "./assets";
import { createSpeakerMessageHandler } from "./handle-message";
import { SUPERTONIC_BASE_URL } from "./models";
import type { FromSpeakerWorker, ToSpeakerWorker } from "./protocol";
import { type OnnxRuntimeLike, onnxRuntimeKit, SupertonicEngine } from "./supertonic";

const handle = createSpeakerMessageHandler(async () => {
  const ort = (await import("onnxruntime-web")) as unknown as OnnxRuntimeLike;
  return new SupertonicEngine(onnxRuntimeKit(ort), createAssetStore({ base: SUPERTONIC_BASE_URL }));
});

/** The worker's global scope, typed locally: the WebWorker lib would clash with the DOM lib in this program. */
const scope = self as unknown as {
  addEventListener(type: "message", listener: (e: MessageEvent<ToSpeakerWorker>) => void): void;
  postMessage(message: FromSpeakerWorker, transfer?: Transferable[]): void;
};
scope.addEventListener("message", (e) => {
  handle(e.data, (reply, transfer) => scope.postMessage(reply, transfer ?? []));
});
