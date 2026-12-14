/**
 * A stand-in for the transcriber worker: the real engine and message router on a fake transformers.js kit, delivering
 * messages asynchronously as a Worker does. No model is downloaded (D40) and nothing touches the network.
 */
import { TranscriberEngine, type TranscriberKit } from "../../../src/voice/local/transcriber/engine";
import { createMessageHandler } from "../../../src/voice/local/transcriber/handle-message";
import type { ToWorker } from "../../../src/voice/local/transcriber/protocol";
import { createEnergyVad } from "../../../src/voice/vad";

/** What the fake model answers, and whether it counts as cached. */
export interface FakeKitOptions {
  cached?: boolean;
  text?: string;
}

/** A transformers.js kit that loads nothing: every phrase is `text`, the detector is the energy one. */
export function fakeKit({ cached = false, text = "add two mugs" }: FakeKitOptions = {}) {
  const loads: { repo: string; device: string; dtype: string }[] = [];
  const kit: TranscriberKit = {
    async loadAsr(repo, options) {
      loads.push({ repo, device: options.device, dtype: options.dtype });
      options.progress_callback({ status: "progress", file: "model.onnx", loaded: 50, total: 100 });
      options.progress_callback({ status: "progress", file: "model.onnx", loaded: 100, total: 100 });
      return async () => ({ text });
    },
    async loadVoxtral(repo, options) {
      loads.push({ repo, device: options.device, dtype: options.dtype });
      return async ({ audio, onText }) => {
        for await (const _ of audio) onText("word ");
      };
    },
    loadVad: async () => createEnergyVad(),
    isCached: async () => cached,
  };
  return { kit, loads };
}

/** A Worker running the real engine on `kit` in the page's own thread. */
export class FakeWorker extends EventTarget {
  static last: FakeWorker | undefined;
  readonly sent: ToWorker[] = [];
  terminated = false;
  readonly #handle: (msg: ToWorker) => Promise<void>;

  constructor(kit: TranscriberKit) {
    super();
    const engine = new TranscriberEngine(async () => kit);
    this.#handle = createMessageHandler(engine, (data) =>
      queueMicrotask(() => {
        if (!this.terminated) this.dispatchEvent(new MessageEvent("message", { data }));
      }),
    );
    FakeWorker.last = this;
  }
  postMessage(msg: ToWorker): void {
    this.sent.push(msg);
    void this.#handle(msg);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** `createLocalTranscriber({ worker })` for `kit`: a fresh stand-in per spawn, typed as the Worker it stands in for. */
export const fakeWorker = (kit: TranscriberKit) => (): Worker => new FakeWorker(kit) as unknown as Worker;

/** `seconds` of a tone (speech to the energy detector), then one second of silence, in 512-sample frames. */
export async function* speech(seconds = 1): AsyncGenerator<Float32Array> {
  const rate = 16_000;
  for (let at = 0; at < rate * (seconds + 1); at += 512) {
    const frame = new Float32Array(512);
    if (at < rate * seconds) for (let k = 0; k < 512; k++) frame[k] = 0.3 * Math.sin((2 * Math.PI * 220 * (at + k)) / rate);
    yield frame;
  }
}
