import { describe, expect, test } from "vitest";
import { type AssetStore, createAssetStore, SUPERTONIC_CACHE } from "../../src/voice/local/speaker/assets";
import { createSpeakerMessageHandler } from "../../src/voice/local/speaker/handle-message";
import { LOCAL_SPEECH_MODELS, SUPERTONIC_FILES, SUPERTONIC_VOICES, supertonicFiles } from "../../src/voice/local/speaker/models";
import type { FromSpeakerWorker } from "../../src/voice/local/speaker/protocol";
import {
  chunkForSupertonic,
  normalizeForSupertonic,
  type SupertonicKit,
  type SupertonicSession,
  type SupertonicTensor,
  SupertonicEngine,
} from "../../src/voice/local/speaker/supertonic";

// No model is downloaded (D40): the four sessions are fakes that record their inputs and answer tensors of the right
// shape, and the files come from memory.

const CONFIG = { ae: { sample_rate: 1000, base_chunk_size: 10 }, ttl: { chunk_compress_factor: 2, latent_dim: 3 } };
const CHUNK = CONFIG.ae.base_chunk_size * CONFIG.ttl.chunk_compress_factor; // 20 samples per latent frame
const DIMS = CONFIG.ttl.latent_dim * CONFIG.ttl.chunk_compress_factor; // 6 latent rows
// the character table maps every code point to itself (so ids are readable in the test)
const INDEXER = Array.from({ length: 0x700 }, (_, i) => i);

type FakeTensor = SupertonicTensor & { type: string };
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).buffer;

/** The model's files in memory; `requests` records every path read. */
function memoryAssets(extra: Record<string, ArrayBuffer> = {}) {
  const files: Record<string, ArrayBuffer> = {
    "onnx/tts.json": encode(CONFIG),
    "onnx/unicode_indexer.json": encode(INDEXER),
    "onnx/duration_predictor.onnx": new Uint8Array([1]).buffer,
    "onnx/text_encoder.onnx": new Uint8Array([2]).buffer,
    "onnx/vector_estimator.onnx": new Uint8Array([3]).buffer,
    "onnx/vocoder.onnx": new Uint8Array([4]).buffer,
    ...Object.fromEntries(
      SUPERTONIC_VOICES.map((v, i) => [
        `voice_styles/${v}.json`,
        encode({
          style_ttl: {
            dims: [1, 2, 2],
            data: [
              [
                [i, i],
                [i, i],
              ],
            ],
          },
          style_dp: { dims: [1, 2], data: [[i, i + 0.5]] },
        }),
      ]),
    ),
    ...extra,
  };
  const requests: string[] = [];
  const store: AssetStore = {
    async bytes(path, onProgress) {
      requests.push(path);
      const file = files[path];
      if (!file) throw new Error(`Missing ${path}`);
      onProgress?.(SUPERTONIC_FILES[path as keyof typeof SUPERTONIC_FILES] ?? file.byteLength);
      return file.slice(0);
    },
    async json(path) {
      return JSON.parse(new TextDecoder().decode(await store.bytes(path)));
    },
    async has(paths) {
      return paths.every((p) => p in files);
    },
  };
  return { store, requests };
}

/** A kit whose sessions answer by the model's first byte; `runs` records every run's inputs. */
function fakeKit(options: { gpu?: boolean; failOn?: "webgpu" | "wasm"; duration?: number } = {}) {
  const runs: { model: string; feeds: Record<string, FakeTensor> }[] = [];
  const created: { model: number; device: string }[] = [];
  const name = ["", "duration_predictor", "text_encoder", "vector_estimator", "vocoder"];
  const kit: SupertonicKit = {
    hasWebGpu: () => options.gpu ?? false,
    tensor: (type, data, dims) => ({ type, data, dims: [...dims] }) as FakeTensor,
    async createSession(model, device) {
      created.push({ model: model[0]!, device });
      if (device === options.failOn) throw new Error(`${device} cannot run this model`);
      const which = name[model[0]!]!;
      const session: SupertonicSession = {
        async run(feeds): Promise<Record<string, SupertonicTensor>> {
          runs.push({ model: which, feeds: feeds as Record<string, FakeTensor> });
          switch (which) {
            case "duration_predictor":
              return { duration: { data: new Float32Array([options.duration ?? 0.5]), dims: [1] } };
            case "text_encoder":
              return { text_emb: { data: new Float32Array(8), dims: [1, 2, 4] } };
            case "vector_estimator": {
              const latent = feeds.noisy_latent!;
              return { denoised_latent: { data: Float32Array.from(latent.data as Float32Array, (x) => x * 0.5), dims: latent.dims } };
            }
            default: {
              const frames = feeds.latent!.dims[2]!;
              return { wav_tts: { data: new Float32Array(frames * CHUNK).fill(0.25), dims: [1, frames * CHUNK] } };
            }
          }
        },
      };
      return session;
    },
  };
  return { kit, runs, created };
}

describe("SupertonicEngine (8.5)", () => {
  test("load reads every file once, reports progress across them, and opens four sessions on WASM without a GPU", async () => {
    const { store, requests } = memoryAssets();
    const { kit, created } = fakeKit();
    const engine = new SupertonicEngine(kit, store);
    const progress: number[] = [];
    await engine.load({ onProgress: (p) => progress.push(p) });
    expect(engine.loaded).toBe(true);
    expect(engine.device).toBe("wasm");
    expect(engine.sampleRate).toBe(1000);
    expect(requests.sort()).toEqual(Object.keys(SUPERTONIC_FILES).sort());
    expect(created).toEqual([1, 2, 3, 4].map((model) => ({ model, device: "wasm" })));
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((p, i) => i === 0 || p >= progress[i - 1]!)).toBe(true);
  });

  test("WebGPU first, then WASM when a WebGPU session cannot be created", async () => {
    const { store } = memoryAssets();
    const gpu = fakeKit({ gpu: true });
    const onGpu = new SupertonicEngine(gpu.kit, store);
    await onGpu.load();
    expect(onGpu.device).toBe("webgpu");

    const failing = fakeKit({ gpu: true, failOn: "webgpu" });
    const fallback = new SupertonicEngine(failing.kit, store);
    await fallback.load();
    expect(fallback.device).toBe("wasm");
    expect(failing.created.map((c) => c.device)).toEqual(["webgpu", "wasm", "wasm", "wasm", "wasm"]);
  });

  test("voice loading: the style JSON becomes two float tensors with its dims, read once per voice", async () => {
    const { store, requests } = memoryAssets();
    const { kit, runs } = fakeKit();
    const engine = new SupertonicEngine(kit, store);
    await engine.load();
    await engine.loadVoice("M2");
    await engine.loadVoice("M2");
    expect(requests.filter((r) => r.startsWith("voice_styles/"))).toEqual(["voice_styles/M2.json"]);
    await engine.synthesize("Hello.", "en", { voice: "M2", steps: 1, random: () => 0.5 });
    const dp = runs.find((r) => r.model === "duration_predictor")!.feeds;
    expect(dp.style_dp).toMatchObject({ type: "float32", dims: [1, 2] });
    expect([...(dp.style_dp!.data as Float32Array)]).toEqual([6, 6.5]); // M2 is the 7th voice
    const enc = runs.find((r) => r.model === "text_encoder")!.feeds;
    expect(enc.style_ttl).toMatchObject({ type: "float32", dims: [1, 2, 2] });
    await expect(engine.loadVoice("X9" as never)).rejects.toThrow(/Unknown Supertonic 3 voice/);
  });

  test("synthesis: ids from the normalised text, the latent shaped by the duration, steps, trimmed audio and a pause", async () => {
    const { store } = memoryAssets();
    const { kit, runs } = fakeKit({ duration: 0.49 });
    const engine = new SupertonicEngine(kit, store);
    await engine.load();
    const audio = await engine.synthesize("Hi", "en-US", { steps: 3, speed: 1, pause: 0.1, random: () => 0.5 });

    const dp = runs.find((r) => r.model === "duration_predictor")!.feeds;
    const text = "<en>Hi.</en>"; // a final full stop added, wrapped in the language's tags
    expect(dp.text_ids).toMatchObject({ type: "int64", dims: [1, text.length] });
    expect([...(dp.text_ids!.data as BigInt64Array)].map(Number)).toEqual([...text].map((c) => c.codePointAt(0)));
    expect(dp.text_mask).toMatchObject({ dims: [1, 1, text.length] });

    // 0.49 s = 490 samples → 25 frames of 20 (the vocoder answers 500 samples)
    const steps = runs.filter((r) => r.model === "vector_estimator");
    expect(steps).toHaveLength(3);
    expect(steps.map((s) => (s.feeds.current_step!.data as Float32Array)[0])).toEqual([0, 1, 2]);
    expect(steps[0]!.feeds.noisy_latent!.dims).toEqual([1, DIMS, 25]);
    expect(steps[0]!.feeds.latent_mask!.dims).toEqual([1, 1, 25]);
    expect((steps[0]!.feeds.total_step!.data as Float32Array)[0]).toBe(3);

    expect(audio.sampleRate).toBe(1000);
    expect(audio.samples.length).toBe(490 + 100); // trimmed to the duration, then 0.1 s of silence
    expect(audio.samples[489]).toBe(0.25);
    expect(audio.samples[490]).toBe(0);
  });

  test("chunking: long text is synthesised in pieces of at most 300 characters (120 in Korean and Japanese)", async () => {
    const sentence = "This sentence is here to be long enough. ";
    const long = sentence.repeat(20).trim(); // ~820 characters
    const chunks = chunkForSupertonic(long, "en");
    expect(chunks.length).toBe(3);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(300);
    expect(chunks.join(" ")).toBe(long);
    for (const chunk of chunkForSupertonic("가나다라 ".repeat(60), "ko")) expect(chunk.length).toBeLessThanOrEqual(120);
    // one word longer than the limit is cut rather than sent whole
    expect(chunkForSupertonic("x".repeat(650), "en").map((c) => c.length)).toEqual([300, 300, 50]);

    const { store } = memoryAssets();
    const { kit, runs } = fakeKit();
    const engine = new SupertonicEngine(kit, store);
    await engine.load();
    const audio = await engine.synthesize(long, "en", { steps: 1, speed: 1, pause: 0, random: () => 0.5 });
    expect(runs.filter((r) => r.model === "vocoder")).toHaveLength(3);
    // three chunks of 500 samples with 0.3 s (300 samples) of silence between them
    expect(audio.samples.length).toBe(3 * 500 + 2 * 300);
  });

  test("a language Supertonic 3 does not speak is refused before any model runs", async () => {
    const { store } = memoryAssets();
    const { kit, runs } = fakeKit();
    const engine = new SupertonicEngine(kit, store);
    await engine.load();
    await expect(engine.synthesize("Habari.", "sw")).rejects.toMatchObject({ code: "speech_language" });
    expect(runs).toEqual([]);
  });

  test("an abort stops between model runs", async () => {
    const { store } = memoryAssets();
    const { kit, runs } = fakeKit();
    const engine = new SupertonicEngine(kit, store);
    await engine.load();
    const controller = new AbortController();
    const original = kit.tensor;
    let count = 0;
    kit.tensor = (type, data, dims) => {
      // abort once the second denoising step is being built
      if (dims.length === 1 && type === "float32" && ++count === 3) controller.abort();
      return original(type, data, dims);
    };
    await expect(engine.synthesize("Hello there.", "en", { steps: 5, signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(runs.filter((r) => r.model === "vector_estimator").length).toBeLessThan(5);
    expect(runs.filter((r) => r.model === "vocoder")).toEqual([]);
  });

  test("normalizeForSupertonic", () => {
    expect(normalizeForSupertonic("“Hi” — it’s 5 pm 😀", "en")).toBe(`<en>"Hi" - it's 5 pm.</en>`);
    expect(normalizeForSupertonic("مرحبا؟", "ar")).toBe("<ar>مرحبا؟</ar>");
    expect(normalizeForSupertonic("Mail me @ home , ok", "en")).toBe("<en>Mail me at home, ok.</en>");
  });
});

describe("the Cache API store", () => {
  /** A Cache API stand-in in memory. */
  function memoryCaches() {
    const stores = new Map<string, Map<string, Response>>();
    const caches = {
      async open(name: string) {
        const entries = stores.get(name) ?? new Map<string, Response>();
        stores.set(name, entries);
        return {
          async match(url: string) {
            return entries.get(url)?.clone();
          },
          async put(url: string, response: Response) {
            entries.set(url, response);
          },
        } as unknown as Cache;
      },
    } as unknown as CacheStorage;
    return { caches, stores };
  }

  test("downloads once, stores the whole file, then reads it from the cache", async () => {
    const { caches, stores } = memoryCaches();
    const fetched: string[] = [];
    const fetch = (async (url: string) => {
      fetched.push(url);
      return new Response(new Uint8Array([1, 2, 3, 4]));
    }) as unknown as typeof globalThis.fetch;
    const store = createAssetStore({ base: "https://hf.example/repo/resolve/main/", fetch, caches });
    expect(await store.has(["onnx/vocoder.onnx"])).toBe(false);
    const progress: number[] = [];
    expect(new Uint8Array(await store.bytes("onnx/vocoder.onnx", (n) => progress.push(n)))).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(progress.at(-1)).toBe(4);
    expect(await store.has(["onnx/vocoder.onnx"])).toBe(true);
    await store.bytes("onnx/vocoder.onnx");
    expect(fetched).toEqual(["https://hf.example/repo/resolve/main/onnx/vocoder.onnx"]);
    expect([...stores.keys()]).toEqual([SUPERTONIC_CACHE]);
  });

  test("a cancelled download stores nothing", async () => {
    const { caches } = memoryCaches();
    const controller = new AbortController();
    const fetch = (async () =>
      new Response(
        new ReadableStream({
          pull(c) {
            c.enqueue(new Uint8Array(10));
            controller.abort();
          },
        }),
      )) as unknown as typeof globalThis.fetch;
    const store = createAssetStore({ base: "https://hf.example", fetch, caches });
    await expect(store.bytes("onnx/vocoder.onnx", undefined, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(await store.has(["onnx/vocoder.onnx"])).toBe(false);
  });

  test("the files a cache check looks for, and the size the download card shows", () => {
    expect(supertonicFiles("F2")).toEqual([...Object.keys(SUPERTONIC_FILES), "voice_styles/F2.json"]);
    expect(LOCAL_SPEECH_MODELS["supertonic-3"].bytes).toBeGreaterThan(398_000_000);
    expect(LOCAL_SPEECH_MODELS["supertonic-3"].bytes).toBeLessThan(400_000_000);
  });
});

describe("the worker's message router", () => {
  test("load → progress and ready; speak → audio; an abort fails the request it names", async () => {
    const { store } = memoryAssets();
    const { kit } = fakeKit();
    const handle = createSpeakerMessageHandler(() => new SupertonicEngine(kit, store));
    const replies: FromSpeakerWorker[] = [];
    const transfers: unknown[] = [];
    const post = (reply: FromSpeakerWorker, transfer?: Transferable[]) => {
      replies.push(reply);
      if (transfer) transfers.push(...transfer);
    };
    const until = async (predicate: () => boolean) => {
      for (let i = 0; i < 100 && !predicate(); i++) await new Promise((r) => setTimeout(r, 0));
    };

    handle({ id: 1, type: "load", model: "supertonic-3", voice: "F2", device: "auto" }, post);
    await until(() => replies.some((r) => r.type === "ready"));
    expect(replies.some((r) => r.id === 1 && r.type === "progress")).toBe(true);
    expect(replies.find((r) => r.type === "ready")).toEqual({ id: 1, type: "ready", device: "wasm" });

    handle({ id: 2, type: "speak", model: "supertonic-3", text: "Hello.", language: "en", voice: "F2", steps: 1 }, post);
    await until(() => replies.some((r) => r.id === 2));
    const audio = replies.find((r) => r.id === 2)!;
    expect(audio.type).toBe("audio");
    expect(transfers).toHaveLength(1);

    // two requests queue; aborting the second before it runs fails it with AbortError, the first still answers
    handle({ id: 3, type: "speak", model: "supertonic-3", text: "One.", language: "en", voice: "F2", steps: 1 }, post);
    handle({ id: 4, type: "speak", model: "supertonic-3", text: "Two.", language: "en", voice: "F2", steps: 1 }, post);
    handle({ id: 5, type: "abort", target: 4 }, post);
    await until(() => replies.some((r) => r.id === 4));
    expect(replies.find((r) => r.id === 3)?.type).toBe("audio");
    expect(replies.find((r) => r.id === 4)).toMatchObject({ type: "error", name: "AbortError" });

    handle({ id: 6, type: "speak", model: "supertonic-3", text: "Habari.", language: "sw", voice: "F2" }, post);
    await until(() => replies.some((r) => r.id === 6));
    expect(replies.find((r) => r.id === 6)).toMatchObject({ type: "error", code: "speech_language" });
  });
});
