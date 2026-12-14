import { describe, expect, test } from "vitest";
import { createAsyncQueue, createFramer, createResampler, levelOf } from "../../src/voice/audio";

describe("createResampler", () => {
  test("48 kHz to 16 kHz: a third of the samples, each the mean of its window", () => {
    const down = createResampler(48_000, 16_000);
    const out = down(Float32Array.from([0, 0.3, 0.6, 1, 1, 1]));
    expect([...out].map((v) => +v.toFixed(3))).toEqual([0.3, 1]);
  });

  test("keeps its state across chunks: 4,410 + 4,410 samples at 44.1 kHz make about 3,200 at 16 kHz", () => {
    const down = createResampler(44_100, 16_000);
    const a = down(new Float32Array(4410).fill(0.5));
    const b = down(new Float32Array(4410).fill(0.5));
    // 8,820 / 2.75625 = 3,200, give or take the last sample to floating-point rounding
    expect(Math.abs(a.length + b.length - 3200)).toBeLessThanOrEqual(1);
    expect(b.every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true);
  });

  test("up-samples by interpolation and passes the same rate through", () => {
    expect(createResampler(8_000, 16_000)(new Float32Array(100)).length).toBe(200);
    const same = new Float32Array(3);
    expect(createResampler(16_000, 16_000)(same)).toBe(same);
    expect(() => createResampler(0, 16_000)).toThrow(RangeError);
  });

  test("its source runs on its own (the capture worklet evaluates it as text)", () => {
    const rebuilt = new Function(`return (${createResampler.toString()})`)() as typeof createResampler;
    expect(rebuilt(48_000, 16_000)(new Float32Array(480)).length).toBe(160);
  });
});

describe("createFramer", () => {
  test("cuts any chunk sizes into whole frames and keeps the remainder", () => {
    const frame = createFramer(4);
    expect(frame(Float32Array.from([1, 2, 3])).length).toBe(0);
    const out = frame(Float32Array.from([4, 5, 6, 7, 8, 9]));
    expect(out.map((f) => [...f])).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
  });
});

describe("levelOf", () => {
  test("0 for silence, 1 at full scale", () => {
    expect(levelOf(new Float32Array(64))).toBe(0);
    expect(levelOf(new Float32Array(64).fill(1))).toBe(1);
    expect(levelOf(new Float32Array(64).fill(0.01))).toBeCloseTo(1 / 3, 2);
  });
});

describe("createAsyncQueue", () => {
  test("hands values to the reader in order and ends", async () => {
    const queue = createAsyncQueue<number>();
    queue.push(1);
    setTimeout(() => {
      queue.push(2);
      queue.end();
      queue.push(3);
    }, 0);
    const seen: number[] = [];
    for await (const value of queue) seen.push(value);
    expect(seen).toEqual([1, 2]);
  });

  test("fails the reader after what was queued", async () => {
    const queue = createAsyncQueue<number>();
    queue.push(1);
    queue.fail(new Error("boom"));
    const seen: number[] = [];
    await expect(
      (async () => {
        for await (const value of queue) seen.push(value);
      })(),
    ).rejects.toThrow("boom");
    expect(seen).toEqual([1]);
  });
});
