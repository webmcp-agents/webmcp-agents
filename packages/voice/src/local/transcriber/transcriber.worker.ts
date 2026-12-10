/**
 * The on-device transcriber's worker: the only place `@huggingface/transformers` (and ONNX Runtime's WASM) is loaded
 * for speech to text, so recognising a phrase never blocks the page (nor the agent cursor's animation). Audio comes in
 * as messages and text goes out as messages: nothing here touches the network except the model download the person
 * agreed to (R-STT-6).
 */
import { loadSileroVad, SILERO_VAD_REPO, transformersSileroKit } from "../../vad/silero";
import { TranscriberEngine } from "./engine";
import { createMessageHandler } from "./handle-message";
import type { FromWorker, ToWorker } from "./protocol";
import { createVoxtralStream, type VoxtralModelLike, type VoxtralProcessorLike } from "./voxtral";

const engine = new TranscriberEngine(async () => {
  const transformers = await import("@huggingface/transformers");
  const { env, ModelRegistry, pipeline, TextStreamer, VoxtralRealtimeForConditionalGeneration, VoxtralRealtimeProcessor } = transformers;
  env.useBrowserCache = true; // the Cache API keeps the model across visits
  env.allowLocalModels = false;
  return {
    loadAsr: (repo, options) => pipeline("automatic-speech-recognition", repo, options as never) as never,
    async loadVoxtral(repo, options) {
      const [model, processor] = await Promise.all([
        VoxtralRealtimeForConditionalGeneration.from_pretrained(repo, options as never),
        VoxtralRealtimeProcessor.from_pretrained(repo),
      ]);
      const stream = createVoxtralStream({
        model: model as unknown as VoxtralModelLike,
        processor: processor as unknown as VoxtralProcessorLike,
        createStreamer: (tokenizer, onText) =>
          new TextStreamer(tokenizer as never, { skip_special_tokens: true, callback_function: onText }),
      });
      return Object.assign(stream, { dispose: () => model.dispose() });
    },
    loadVad: ({ onProgress }) => loadSileroVad(transformersSileroKit(transformers as never), { onProgress }),
    // exact per-file checks in transformers' own cache (dtype and device decide which files a load would fetch)
    async isCached(model, device) {
      const options = { dtype: model.dtype, device } as never;
      const [weights, vad] = await Promise.all([
        model.runtime === "voxtral"
          ? ModelRegistry.is_cached(model.repo, options)
          : ModelRegistry.is_pipeline_cached("automatic-speech-recognition", model.repo, options),
        ModelRegistry.is_cached(SILERO_VAD_REPO, { dtype: "fp32" } as never),
      ]);
      return weights && vad;
    },
  };
});

/** The worker's global scope, typed locally: the WebWorker lib would clash with the DOM lib in this program. */
const scope = self as unknown as {
  addEventListener(type: "message", listener: (e: MessageEvent<ToWorker>) => void): void;
  postMessage(message: FromWorker): void;
};
const handle = createMessageHandler(engine, (m) => scope.postMessage(m));
scope.addEventListener("message", (e) => {
  void handle(e.data);
});
