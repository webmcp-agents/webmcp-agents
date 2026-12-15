import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  createEnergyVad,
  createVoiceDetector,
  detectPhrases,
  loadSileroVad,
  SILERO_VAD_REPO,
  type SileroKit,
  type SileroSession,
  type VadModel,
  type VoiceActivity,
} from "../../src/voice/vad";

// A score track shaped like Silero's output on a recording (one score per 32 ms frame): no model is downloaded, the
// fake kit below plays the track back through the real Silero runner.
const track = JSON.parse(readFileSync(new URL("./fixtures/vad-two-phrases.json", import.meta.url), "utf8")) as {
  frameSize: number;
  sampleRate: number;
  scores: number[];
};

type FakeTensor = { type: string; data: Float32Array | BigInt64Array; dims: readonly number[] };

/** A Silero kit that answers each frame with the next score of `scores`, and records what it was given. */
function fakeKit(scores: readonly number[]) {
  const calls: { input: FakeTensor; sr: FakeTensor; state: FakeTensor }[] = [];
  const loads: string[] = [];
  let i = 0;
  const session: SileroSession = async (inputs) => {
    calls.push(inputs as never);
    const stateN: FakeTensor = { type: "float32", data: new Float32Array(256).fill(i + 1), dims: [2, 1, 128] };
    return { output: { data: [scores[i++] ?? 0] }, stateN };
  };
  const kit: SileroKit = {
    async loadModel(repo) {
      loads.push(repo);
      return session;
    },
    tensor: (type, data, dims) => ({ type, data, dims }) satisfies FakeTensor,
  };
  return { kit, calls, loads };
}

/** `frames` frames of silence-level noise, in one buffer. */
const audio = (frames: number, frameSize = 512) => new Float32Array(frames * frameSize).fill(0.001);

/** Feeds the track's length of audio in 1,000-sample chunks (not frame-aligned, as a capture delivers it). */
async function run(model: VadModel, frames: number, options: Partial<Parameters<typeof createVoiceDetector>[0]> = {}) {
  const detector = createVoiceDetector({ model, ...options });
  const events: VoiceActivity[] = [];
  const all = audio(frames);
  for (let at = 0; at < all.length; at += 1000) events.push(...(await detector.push(all.subarray(at, at + 1000))));
  events.push(...detector.flush());
  return events;
}

describe("Silero through an injected kit", () => {
  test("loads the onnx-community weights and threads the state from frame to frame", async () => {
    const { kit, calls, loads } = fakeKit([0.1, 0.9, 0.2]);
    const vad = await loadSileroVad(kit);
    expect(loads).toEqual([SILERO_VAD_REPO]);
    expect(vad.frameSize).toBe(512);
    expect(await vad.score(new Float32Array(512))).toBe(0.1);
    expect(await vad.score(new Float32Array(512))).toBe(0.9);
    expect(calls[0]!.input.dims).toEqual([1, 512]);
    expect(calls[0]!.sr).toMatchObject({ type: "int64", data: BigInt64Array.from([16000n]), dims: [] });
    expect(calls[0]!.state.dims).toEqual([2, 1, 128]);
    expect([...calls[0]!.state.data]).toEqual(new Array(256).fill(0));
    // the second frame gets the first frame's output state
    expect((calls[1]!.state.data as Float32Array)[0]).toBe(1);
    vad.reset();
    await vad.score(new Float32Array(512));
    expect([...calls[2]!.state.data]).toEqual(new Array(256).fill(0));
  });

  test("refuses a frame of the wrong size", async () => {
    const vad = await loadSileroVad(fakeKit([]).kit);
    expect(() => vad.score(new Float32Array(100))).toThrow(/512-sample frames/);
  });
});

describe("the phrase detector on a recorded track", () => {
  test("two phrases, a pause kept inside the first, a cough reported as a misfire", async () => {
    const { kit } = fakeKit(track.scores);
    const events = await run(await loadSileroVad(kit), track.scores.length);
    expect(events.map((e) => [e.type, e.time])).toEqual([
      ["speech-start", 320],
      ["speech-end", 3328],
      ["speech-start", 3456],
      ["misfire", 4064],
      ["speech-start", 4192],
      ["speech-end", 5504],
    ]);
    const [first, second] = events.filter((e) => e.type === "speech-end");
    // 150 ms of pad before (whole frames: 2,560 samples) and after (2,400 samples) each phrase
    expect(first).toMatchObject({ reason: "silence", duration: 2646 });
    expect(first!.audio.length).toBe(44896);
    expect(second).toMatchObject({ reason: "silence", duration: 950 });
    expect(second!.audio.length).toBe(17248);
  });

  test("a phrase still open when the stream ends is flushed", async () => {
    const { kit } = fakeKit([0, 0, ...new Array(20).fill(0.9)]);
    const events = await run(await loadSileroVad(kit), 22);
    expect(events.at(-1)).toMatchObject({ type: "speech-end", reason: "flush" });
  });

  test("a phrase longer than maxPhraseMs is cut, and the next frames start a new one", async () => {
    const { kit } = fakeKit(new Array(80).fill(0.9));
    const events = await run(await loadSileroVad(kit), 80, { maxPhraseMs: 1000 });
    const ends = events.filter((e) => e.type === "speech-end");
    expect(ends[0]).toMatchObject({ reason: "max-length" });
    expect(ends.length).toBeGreaterThanOrEqual(2);
  });

  test("detectPhrases yields the events, then flushes when the frames end", async () => {
    const { kit } = fakeKit([0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]);
    const detector = createVoiceDetector({ model: await loadSileroVad(kit) });
    async function* frames() {
      for (let i = 0; i < 10; i++) yield new Float32Array(512);
    }
    const seen: string[] = [];
    for await (const event of detectPhrases(frames(), detector)) seen.push(event.type);
    expect(seen).toEqual(["speech-start", "speech-end"]);
  });
});

describe("the energy fallback", () => {
  test("scores silence 0 and loud audio 1, with no model", () => {
    const vad = createEnergyVad();
    expect(vad.score(new Float32Array(512))).toBe(0);
    expect(vad.score(new Float32Array(512).fill(0.5))).toBe(1);
    expect(vad.score(new Float32Array(512).fill(0.01))).toBeCloseTo(0.5, 1);
  });
});
