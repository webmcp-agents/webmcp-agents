import { afterEach, describe, expect, test, vi } from "vitest";
import { createAssetStore } from "../../src/voice/local/speaker/assets";
import { createWorkerBackend, type WorkerLike } from "../../src/voice/local/speaker/backend";
import { createSpeakerMessageHandler } from "../../src/voice/local/speaker/handle-message";
import { createLocalSpeaker } from "../../src/voice/local/speaker/local-speaker";
import { SUPERTONIC_BASE_URL, SUPERTONIC_VOICES } from "../../src/voice/local/speaker/models";
import type { FromSpeakerWorker, ToSpeakerWorker } from "../../src/voice/local/speaker/protocol";
import { type SupertonicKit, SupertonicEngine, type SupertonicTensor } from "../../src/voice/local/speaker/supertonic";

// R-TTS-7: with the on-device speaker, the text being spoken never leaves the device. Everything real runs here (the
// speaker, the worker protocol and router, the engine, the Cache API store's downloads) except onnxruntime-web, whose
// sessions are fakes, and the network, which is a stubbed fetch that records every request.

const SECRET = "Your order 4242 ships to Rue de la Paix tomorrow.";

/** The files the engine downloads, served from memory by the stubbed fetch. */
const FILES: Record<string, () => BodyInit> = {
  "onnx/tts.json": () =>
    JSON.stringify({ ae: { sample_rate: 1000, base_chunk_size: 10 }, ttl: { chunk_compress_factor: 2, latent_dim: 3 } }),
  "onnx/unicode_indexer.json": () => JSON.stringify(Array.from({ length: 0x700 }, (_, i) => i)),
  "onnx/duration_predictor.onnx": () => new Uint8Array([1]),
  "onnx/text_encoder.onnx": () => new Uint8Array([2]),
  "onnx/vector_estimator.onnx": () => new Uint8Array([3]),
  "onnx/vocoder.onnx": () => new Uint8Array([4]),
  ...Object.fromEntries(
    SUPERTONIC_VOICES.map((v) => [
      `voice_styles/${v}.json`,
      () => JSON.stringify({ style_ttl: { dims: [1, 1], data: [[0]] }, style_dp: { dims: [1, 1], data: [[0]] } }),
    ]),
  ),
};

const kit: SupertonicKit = {
  hasWebGpu: () => false,
  tensor: (_type, data, dims) => ({ data, dims }),
  async createSession(model) {
    const kind = model[0];
    return {
      async run(feeds): Promise<Record<string, SupertonicTensor>> {
        if (kind === 1) return { duration: { data: new Float32Array([0.2]), dims: [1] } };
        if (kind === 2) return { text_emb: { data: new Float32Array(1), dims: [1, 1, 1] } };
        if (kind === 3) return { denoised_latent: feeds.noisy_latent! };
        return { wav_tts: { data: new Float32Array(200), dims: [1, 200] } };
      },
    };
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the on-device speaker sends no text anywhere (R-TTS-7)", () => {
  test("downloading the voice and reading a message aloud: no request carries the message's text", async () => {
    const requests: { url: string; body: string }[] = [];
    const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const body = init?.body === undefined || init.body === null ? "" : typeof init.body === "string" ? init.body : "[binary]";
      requests.push({ url, body });
      const path = url.startsWith(`${SUPERTONIC_BASE_URL}/`) ? url.slice(SUPERTONIC_BASE_URL.length + 1) : "";
      const file = FILES[path];
      return file ? new Response(file()) : new Response("not found", { status: 404 });
    });
    // every fetch on the page, not only the store's, goes through the stub
    vi.stubGlobal("fetch", fetchStub);

    // the worker, in process: messages go through the real router, replies come back as message events
    const listeners: ((event: MessageEvent<FromSpeakerWorker>) => void)[] = [];
    const handle = createSpeakerMessageHandler(
      () => new SupertonicEngine(kit, createAssetStore({ base: SUPERTONIC_BASE_URL, caches: null })),
    );
    const worker: WorkerLike = {
      postMessage(message: ToSpeakerWorker) {
        handle(structuredClone(message), (reply) => {
          for (const listener of listeners) listener({ data: reply } as MessageEvent<FromSpeakerWorker>);
        });
      },
      addEventListener(type: string, listener: (event: never) => void) {
        if (type === "message") listeners.push(listener as (event: MessageEvent<FromSpeakerWorker>) => void);
      },
      terminate() {},
    };

    const speaker = createLocalSpeaker({
      backend: createWorkerBackend({ worker, assets: createAssetStore({ base: SUPERTONIC_BASE_URL, caches: null }) }),
    });
    speaker.setLanguage!("en");
    await speaker.prepare!();
    expect(speaker.status!()).toEqual({ state: "ready" });

    const chunks = [];
    for await (const chunk of speaker.speak({ text: SECRET, language: "en", signal: new AbortController().signal })) chunks.push(chunk);
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.map((c) => c.text).join(" ")).toBe(SECRET);

    // the only requests were the model's files, and none carries any of the text
    expect(requests.length).toBeGreaterThan(0);
    for (const { url, body } of requests) {
      expect(url.startsWith(SUPERTONIC_BASE_URL)).toBe(true);
      expect(body).toBe("");
      for (const word of ["4242", "Rue", "Paix", "order", "tomorrow"]) {
        expect(decodeURIComponent(url)).not.toContain(word);
      }
    }
  });
});
