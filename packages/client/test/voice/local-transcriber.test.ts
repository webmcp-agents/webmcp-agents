import type { AdapterStatus, Transcriber, TranscriptChunk } from "../../src";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TRANSCRIBER_MODEL, LOCAL_TRANSCRIBER_MODELS } from "../../src/voice/local/transcriber/models";
import { createLocalTranscriber } from "../../src/voice/local/transcriber/transcriber";
import { type VoxtralGeometry, voxtralWindows } from "../../src/voice/local/transcriber/voxtral";
import { FakeWorker, fakeKit, fakeWorker, speech } from "./fixtures/fake-transcriber";

// No model is downloaded (D40): the real engine runs behind a Worker stand-in (fixtures/fake-transcriber.ts).

/** The status once it stops changing (the device and cache checks run on the first subscribe). */
async function settled(t: Transcriber): Promise<AdapterStatus> {
  const stop = t.subscribe!(() => {});
  await vi.waitFor(async () => {
    const before = t.status!();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.status!()).toBe(before);
  });
  stop();
  return t.status!();
}

async function collect(chunks: AsyncIterable<TranscriptChunk>): Promise<TranscriptChunk[]> {
  const out: TranscriptChunk[] = [];
  for await (const chunk of chunks) out.push(chunk);
  return out;
}

beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
  // Node's own localStorage needs a flag: a Map stands in (only the person's model pick is kept there)
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.last = undefined;
});

describe("createLocalTranscriber", () => {
  it("starts on Whisper base and offers its download with its size (R-STT-4)", async () => {
    const { kit } = fakeKit();
    const t = createLocalTranscriber({ worker: fakeWorker(kit) });
    expect(t.model).toBe(DEFAULT_TRANSCRIBER_MODEL);
    expect(DEFAULT_TRANSCRIBER_MODEL).toBe("whisper-base");
    expect(await settled(t)).toMatchObject({ state: "needs-download", bytes: LOCAL_TRANSCRIBER_MODELS["whisper-base"].bytes });
  });

  it("downloads on prepare and is ready, reporting progress", async () => {
    const { kit, loads } = fakeKit();
    const t = createLocalTranscriber({ worker: fakeWorker(kit) });
    await settled(t);
    const states: string[] = [];
    t.subscribe!(() => states.push(t.status!().state));
    await t.prepare!();
    expect(states).toContain("downloading");
    expect(t.status!()).toEqual({ state: "ready" });
    expect(loads[0]).toMatchObject({ repo: LOCAL_TRANSCRIBER_MODELS["whisper-base"].repo, device: "wasm" });
  });

  it("loads a cached model as loading, not downloading", async () => {
    const { kit } = fakeKit({ cached: true });
    const t = createLocalTranscriber({ worker: fakeWorker(kit) });
    await settled(t);
    const states: string[] = [];
    t.subscribe!(() => states.push(t.status!().state));
    await t.prepare!();
    expect(states).toContain("loading");
    expect(states).not.toContain("downloading");
  });

  it("cancels a download when its signal aborts and stops the worker", async () => {
    const { kit } = fakeKit();
    kit.loadAsr = () => new Promise(() => {}); // still downloading when the person cancels
    const t = createLocalTranscriber({ worker: fakeWorker(kit) });
    await settled(t);
    const abort = new AbortController();
    const prepared = t.prepare!(abort.signal);
    await vi.waitFor(() => expect(t.status!().state).toBe("downloading"));
    abort.abort();
    await expect(prepared).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeWorker.last?.terminated).toBe(true);
    expect(t.status!().state).toBe("needs-download");
  });

  it("transcribes a dictation phrase by phrase in the dictation's language", async () => {
    const { kit } = fakeKit({ text: "add two mugs" });
    const t = createLocalTranscriber({ worker: fakeWorker(kit) });
    await t.prepare!();
    const chunks = await collect(t.listen({ audio: speech(), language: "en-US", signal: new AbortController().signal }));
    expect(chunks).toEqual([{ text: "add two mugs", final: true }]);
    const start = FakeWorker.last?.sent.find((m) => m.type === "start");
    expect(start).toMatchObject({ language: "en-US" });
  });

  it("says when the model doesn't recognise the chat's language", async () => {
    const { kit } = fakeKit();
    const t = createLocalTranscriber({ model: "moonshine-base", worker: fakeWorker(kit) });
    t.setLanguage!("es");
    expect(await settled(t)).toMatchObject({ state: "unavailable", code: "voice_language_unsupported" });
    await expect(collect(t.listen({ audio: speech(), language: "es", signal: new AbortController().signal }))).rejects.toMatchObject({
      code: "voice_language_unsupported",
    });
  });

  it("refuses Voxtral Realtime without WebGPU and leaves it out of the picker", async () => {
    const { kit } = fakeKit();
    const only = createLocalTranscriber({ model: "voxtral-realtime", worker: fakeWorker(kit) });
    expect(await settled(only)).toMatchObject({ state: "unavailable", code: "voice_needs_webgpu" });

    const picker = createLocalTranscriber({ models: ["whisper-base", "voxtral-realtime"], worker: fakeWorker(kit) });
    await settled(picker);
    expect(picker.models!().map((m) => m.id)).toEqual(["whisper-base"]);
  });

  it("lists the offered models with size, cache state and the recommended one", async () => {
    const { kit } = fakeKit({ cached: true });
    const t = createLocalTranscriber({ models: ["whisper-base", "whisper-small", "moonshine-base"], worker: fakeWorker(kit) });
    await settled(t);
    const models = t.models!() ?? [];
    expect(models.map((m) => m.id)).toEqual(["whisper-base", "whisper-small", "moonshine-base"]);
    expect(models.find((m) => m.recommended)?.id).toBe("whisper-base");
    expect(models.every((m) => m.cached === true && typeof m.bytes === "number")).toBe(true);
  });

  it("never picks Moonshine tiny Arabic unless the app names it as the model (R-STT-9)", async () => {
    const { kit } = fakeKit();
    const listed = createLocalTranscriber({ models: ["moonshine-tiny-ar", "whisper-base"], worker: fakeWorker(kit) });
    expect(listed.model).toBe("whisper-base");
    const named = createLocalTranscriber({ model: "moonshine-tiny-ar", worker: fakeWorker(kit) });
    expect(named.model).toBe("moonshine-tiny-ar");
    expect(LOCAL_TRANSCRIBER_MODELS["moonshine-tiny-ar"].license).toMatch(/Community License/);
  });

  it("remembers the person's pick and frees the old model when switching", async () => {
    const { kit } = fakeKit();
    const t = createLocalTranscriber({ models: ["whisper-base", "whisper-small"], worker: fakeWorker(kit) });
    await t.prepare!();
    const first = FakeWorker.last;
    await t.selectModel!("whisper-small");
    expect(first?.sent.at(-1)?.type).toBe("dispose");
    expect(first?.terminated).toBe(true);
    expect(t.model).toBe("whisper-small");
    expect(createLocalTranscriber({ models: ["whisper-base", "whisper-small"], worker: fakeWorker(kit) }).model).toBe("whisper-small");
  });

  it("settles a download's prepare() when another model is chosen mid-download (R-STT-5)", async () => {
    const { kit } = fakeKit();
    kit.loadAsr = () => new Promise(() => {}); // a download that never finishes on its own
    const t = createLocalTranscriber({ models: ["whisper-base", "whisper-small"], worker: fakeWorker(kit) });
    await settled(t);
    const prepared = t.prepare!();
    await vi.waitFor(() => expect(t.status!().state).toBe("downloading"));
    await t.selectModel!("whisper-small");
    await expect(prepared).rejects.toMatchObject({ name: "AbortError" });
    expect(t.status!().state).not.toBe("downloading");
  });

  it("throws on an unknown model name", () => {
    expect(() => createLocalTranscriber({ model: "whisper-huge" as never })).toThrow(TypeError);
  });
});

describe("voxtralWindows", () => {
  const geometry: VoxtralGeometry = { firstSamples: 10, chunkSamples: 6, stride: 4, nextStart: 8, rightPadSamples: 4 };

  async function windows(total: number, frame = 3) {
    async function* audio() {
      for (let at = 0; at < total; at += frame) yield Float32Array.from({ length: Math.min(frame, total - at) }, (_, k) => at + k + 1);
    }
    const out: { first: boolean; samples: number[] }[] = [];
    for await (const w of voxtralWindows(audio(), geometry)) out.push({ first: w.first, samples: [...w.samples] });
    return out;
  }

  it("cuts the first window, then overlapping windows a stride apart, and pads the end", async () => {
    const out = await windows(20);
    expect(out.map((w) => w.first)).toEqual([true, false, false, false]);
    expect(out[0]?.samples).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(out[1]?.samples).toEqual([9, 10, 11, 12, 13, 14]);
    expect(out[3]?.samples).toEqual([17, 18, 19, 20, 0, 0]);
  });

  it("does not depend on how the audio is framed", async () => {
    expect(await windows(20, 1)).toEqual(await windows(20, 7));
  });

  it("pads a dictation shorter than the first window", async () => {
    const out = await windows(5);
    expect(out).toHaveLength(2);
    expect(out[0]?.samples).toEqual([1, 2, 3, 4, 5, 0, 0, 0, 0, 0]);
  });
});
