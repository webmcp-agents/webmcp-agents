import type { AdapterStatus, SpeechChunk } from "../../src";
import { describe, expect, test } from "vitest";
import type { LocalSpeechBackend, LocalSpeechRequest } from "../../src/voice/local/speaker/backend";
import { createLocalSpeaker } from "../../src/voice/local/speaker/local-speaker";
import { LOCAL_SPEECH_MODELS, localSpeechModelFor } from "../../src/voice/local/speaker/models";

// The model never runs here (D40): an injected backend stands in for the worker.

/** A backend that answers one short chunk per sentence; `load` finishes when the test says so (or at once). */
function fakeBackend(options: { cached?: boolean; autoLoad?: boolean } = {}) {
  const loads: { model: string; voice: string; signal?: AbortSignal }[] = [];
  const spoken: LocalSpeechRequest[] = [];
  let cachedNow = options.cached ?? false;
  let finish: ((ok: boolean) => void) | undefined;
  let progress: ((p: number) => void) | undefined;
  const backend: LocalSpeechBackend = {
    async cached() {
      return cachedNow;
    },
    load(model, voice, onProgress, signal) {
      loads.push({ model, voice, signal });
      progress = onProgress;
      return new Promise((resolve, reject) => {
        const abort = () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        signal?.addEventListener("abort", abort, { once: true });
        finish = (ok) => {
          signal?.removeEventListener("abort", abort);
          if (ok) {
            cachedNow = true;
            resolve({ device: "wasm" });
          } else reject(new Error("out of memory"));
        };
        if (options.autoLoad) finish(true);
      });
    },
    async synthesize(request): Promise<SpeechChunk> {
      spoken.push(request);
      return { samples: new Float32Array([0.1, 0.2]), sampleRate: 44_100, text: request.text };
    },
    dispose() {},
  };
  return {
    backend,
    loads,
    spoken,
    finish: (ok = true) => finish?.(ok),
    progress: (p: number) => progress?.(p),
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const collect = async (chunks: AsyncIterable<SpeechChunk>) => {
  const out: SpeechChunk[] = [];
  for await (const chunk of chunks) out.push(chunk);
  return out;
};

describe("createLocalSpeaker: the voice is chosen by language (R-TTS-5)", () => {
  test.each(["en", "es", "ar", "es-MX", "AR-eg"])("%s → Supertonic 3", async (language) => {
    expect(localSpeechModelFor(language)).toBe("supertonic-3");
    const { backend, spoken } = fakeBackend({ cached: true, autoLoad: true });
    const speaker = createLocalSpeaker({ backend });
    speaker.setLanguage!(language);
    expect(speaker.model).toBe("supertonic-3");
    await collect(speaker.speak({ text: "Hello there.", language, signal: new AbortController().signal }));
    expect(spoken).toEqual([{ model: "supertonic-3", text: "Hello there.", language, voice: "F2" }]);
  });

  test("an unsupported language is unavailable with the reason, and nothing is spoken with another voice", async () => {
    expect(localSpeechModelFor("sw")).toBeUndefined();
    const { backend, spoken, loads } = fakeBackend({ cached: true });
    const speaker = createLocalSpeaker({ backend });
    speaker.setLanguage!("sw");
    const status = speaker.status!();
    expect(status).toMatchObject({ state: "unavailable", code: "speech_language" });
    expect((status as Extract<AdapterStatus, { state: "unavailable" }>).reason).toContain("sw");
    expect(speaker.model).toBeUndefined();
    expect(speaker.models!()).toEqual([]);
    await expect(speaker.prepare!()).rejects.toMatchObject({ code: "speech_language" });
    await expect(collect(speaker.speak({ text: "Habari.", language: "sw", signal: new AbortController().signal }))).rejects.toMatchObject({
      code: "speech_language",
    });
    expect(spoken).toEqual([]);
    expect(loads).toEqual([]);
  });

  test("the app's model and voice win; a named language wins over the chat's", async () => {
    const { backend, spoken } = fakeBackend({ cached: true, autoLoad: true });
    const speaker = createLocalSpeaker({ backend, model: "supertonic-3", voice: "M2", language: "ar" });
    speaker.setLanguage!("en");
    expect(speaker.voice).toBe("M2");
    await collect(speaker.speak({ text: "مرحبا.", language: "en", signal: new AbortController().signal }));
    expect(spoken).toEqual([{ model: "supertonic-3", text: "مرحبا.", language: "ar", voice: "M2" }]);
    expect(speaker.languages).toEqual(LOCAL_SPEECH_MODELS["supertonic-3"].languages);
    expect(() => createLocalSpeaker({ voice: "Z1" as never })).toThrow(/Unknown voice/);
    expect(() => createLocalSpeaker({ model: "kokoro" as never })).toThrow(/Unknown on-device speech model/);
  });

  test("a named model is unavailable for a language it does not speak", () => {
    const speaker = createLocalSpeaker({ backend: fakeBackend().backend, model: "supertonic-3" });
    speaker.setLanguage!("sw");
    expect(speaker.status!()).toMatchObject({ state: "unavailable", code: "speech_language" });
  });
});

describe("createLocalSpeaker: download and load (R-TTS-6)", () => {
  test("not on the device: needs-download with the size, nothing fetched until prepare, then progress and ready", async () => {
    const fake = fakeBackend();
    const speaker = createLocalSpeaker({ backend: fake.backend });
    const seen: AdapterStatus[] = [];
    speaker.subscribe!(() => seen.push(speaker.status!()));
    speaker.setLanguage!("en");
    await tick();
    expect(speaker.status!()).toEqual({ state: "needs-download", bytes: LOCAL_SPEECH_MODELS["supertonic-3"].bytes });
    expect(speaker.models!()).toEqual([
      expect.objectContaining({
        id: "supertonic-3",
        label: "Supertonic 3",
        cached: false,
        selected: true,
        bytes: LOCAL_SPEECH_MODELS["supertonic-3"].bytes,
      }),
    ]);
    expect(fake.loads).toEqual([]);
    // the same object while nothing changes (useSyncExternalStore)
    expect(speaker.status!()).toBe(speaker.status!());

    // speaking before the person agreed fetches nothing
    await expect(collect(speaker.speak({ text: "Hi.", language: "en", signal: new AbortController().signal }))).rejects.toThrow(
      /not downloaded/,
    );
    expect(fake.loads).toEqual([]);

    const preparing = speaker.prepare!();
    expect(speaker.status!()).toEqual({ state: "downloading", progress: 0 });
    fake.progress(0.5);
    expect(speaker.status!()).toEqual({ state: "downloading", progress: 0.5 });
    fake.finish();
    await preparing;
    expect(speaker.status!()).toEqual({ state: "ready" });
    expect(seen.map((s) => s.state)).toContain("downloading");
    expect(fake.loads).toEqual([expect.objectContaining({ model: "supertonic-3", voice: "F2" })]);
  });

  test("cancelling the download returns to needs-download", async () => {
    const fake = fakeBackend();
    const speaker = createLocalSpeaker({ backend: fake.backend });
    speaker.setLanguage!("ar");
    await tick();
    const controller = new AbortController();
    const preparing = speaker.prepare!(controller.signal);
    controller.abort();
    await expect(preparing).rejects.toMatchObject({ name: "AbortError" });
    expect(speaker.status!()).toMatchObject({ state: "needs-download" });
  });

  test("a failed load is an error status and a speech_failed VoiceError; prepare can try again", async () => {
    const fake = fakeBackend();
    const speaker = createLocalSpeaker({ backend: fake.backend });
    speaker.setLanguage!("en");
    await tick();
    const preparing = speaker.prepare!();
    fake.finish(false);
    await expect(preparing).rejects.toMatchObject({ code: "speech_failed" });
    expect(speaker.status!()).toEqual({ state: "error", error: "out of memory" });
    const again = speaker.prepare!();
    fake.finish(true);
    await again;
    expect(speaker.status!()).toEqual({ state: "ready" });
  });

  test("already on the device: ready without asking, loaded on the first speak with loading (not downloading)", async () => {
    const fake = fakeBackend({ cached: true });
    const speaker = createLocalSpeaker({ backend: fake.backend });
    const seen: AdapterStatus["state"][] = [];
    speaker.subscribe!(() => seen.push(speaker.status!().state));
    speaker.setLanguage!("es");
    await tick();
    expect(speaker.status!()).toEqual({ state: "ready" });
    expect(speaker.models!()[0]).toMatchObject({ cached: true });

    const speaking = collect(speaker.speak({ text: "Hola. Adiós.", language: "es", signal: new AbortController().signal }));
    await tick();
    expect(speaker.status!()).toMatchObject({ state: "loading" });
    fake.finish();
    const chunks = await speaking;
    expect(chunks.map((c) => c.text)).toEqual(["Hola.", "Adiós."]);
    expect(seen).toContain("loading");
    expect(seen).not.toContain("downloading");
    expect(speaker.status!()).toEqual({ state: "ready" });
  });

  test("the speaker sets createPlayback for the chat", () => {
    expect(typeof createLocalSpeaker({ backend: fakeBackend().backend }).createPlayback).toBe("function");
  });
});
