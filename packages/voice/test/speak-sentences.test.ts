import type { SpeechChunk } from "@webmcp-agents/chat";
import { describe, expect, test } from "vitest";
import { speakSentences } from "../src/local/speaker/stream";

/** An injected synthesiser whose sentences finish only when the test says so. */
function controlledSynth() {
  const started: { sentence: string; signal: AbortSignal; finish: () => void; fail: (err: unknown) => void }[] = [];
  const synth = (sentence: string, signal: AbortSignal) =>
    new Promise<SpeechChunk>((resolve, reject) => {
      started.push({
        sentence,
        signal,
        finish: () => resolve({ samples: new Float32Array([sentence.length / 100]), sampleRate: 24000 }),
        fail: reject,
      });
    });
  return { synth, started };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("speakSentences (R-TTS-4)", () => {
  test("the first sentence is yielded while later ones are still being synthesised", async () => {
    const { synth, started } = controlledSynth();
    const signal = new AbortController().signal;
    const text = "One. Two. Three. Four. Five.";
    const iterator = speakSentences({ text, language: "en", signal }, synth)[Symbol.asyncIterator]();

    const first = iterator.next();
    await tick();
    // the first sentence and one ahead (lookahead 1) are under way; nothing more
    expect(started.map((s) => s.sentence)).toEqual(["One.", "Two."]);
    started[0]!.finish();
    const chunk = await first;
    expect(chunk.done).toBe(false);
    expect((chunk.value as SpeechChunk).text).toBe("One.");
    // "One." is out to play while "Two." still synthesises; "Three." waits until the reader asks for more
    await tick();
    expect(started.map((s) => s.sentence)).toEqual(["One.", "Two."]);
    const second = iterator.next();
    await tick();
    expect(started.map((s) => s.sentence)).toEqual(["One.", "Two.", "Three."]);
    started[1]!.finish();
    expect((await second).value?.text).toBe("Two.");

    for (const s of started.slice(2)) s.finish();
    const rest: string[] = [];
    while (true) {
      await tick();
      for (const s of started) s.finish();
      const next = await iterator.next();
      if (next.done) break;
      rest.push(next.value.text!);
    }
    expect(rest).toEqual(["Three.", "Four.", "Five."]);
  });

  test("stopping mid-synthesis abandons it: the synthesiser's signal aborts and nothing more is yielded", async () => {
    const { synth, started } = controlledSynth();
    const controller = new AbortController();
    const got: string[] = [];
    const reading = (async () => {
      for await (const chunk of speakSentences({ text: "One. Two. Three.", language: "en", signal: controller.signal }, synth)) {
        got.push(chunk.text!);
      }
    })();
    await tick();
    started[0]!.finish();
    await tick();
    expect(got).toEqual(["One."]);
    controller.abort();
    await reading; // ends without throwing
    expect(started.every((s) => s.signal.aborted)).toBe(true);
    // the sentence that was being synthesised finishing late plays nothing
    for (const s of started) s.finish();
    await tick();
    expect(got).toEqual(["One."]);
    // the loop asked for more after "One.", so "Three." had started; neither it nor "Two." played
    expect(started.map((s) => s.sentence)).toEqual(["One.", "Two.", "Three."]);
  });

  test("a reader that holds a sentence holds the window: a long reply never runs ahead of lookahead (paid requests)", async () => {
    const { synth, started } = controlledSynth();
    const text = Array.from({ length: 20 }, (_, i) => `Sentence ${i + 1}.`).join(" ");
    const iterator = speakSentences({ text, language: "en", signal: new AbortController().signal }, synth, { lookahead: 1 })[
      Symbol.asyncIterator
    ]();
    const first = iterator.next();
    await tick();
    for (const s of started) s.finish();
    await first; // sentence 1 is playing; the reader has not asked for sentence 2 yet
    for (let i = 0; i < 5; i++) {
      await tick();
      for (const s of started) s.finish();
    }
    expect(started).toHaveLength(2);
    await iterator.next(); // sentence 1 has (nearly) played
    await tick();
    expect(started).toHaveLength(3);
    await iterator.return?.(undefined);
  });

  test("the reader stopping early (playback stopped) abandons synthesis too", async () => {
    const { synth, started } = controlledSynth();
    const iterator = speakSentences({ text: "One. Two. Three.", language: "en", signal: new AbortController().signal }, synth)[
      Symbol.asyncIterator
    ]();
    const first = iterator.next();
    await tick();
    started[0]!.finish();
    await first;
    await iterator.return?.(undefined);
    expect(started.every((s) => s.signal.aborted)).toBe(true);
  });

  test("streamed text: sentences are synthesised as the reply arrives", async () => {
    const { synth, started } = controlledSynth();
    let push!: (delta: string | null) => void;
    async function* reply() {
      while (true) {
        const delta = await new Promise<string | null>((resolve) => (push = resolve));
        if (delta === null) return;
        yield delta;
      }
    }
    const iterator = speakSentences({ text: reply(), language: "en", signal: new AbortController().signal }, synth)[Symbol.asyncIterator]();
    const first = iterator.next();
    await tick();
    push("Hello there");
    await tick();
    expect(started).toEqual([]);
    push(". How are");
    await tick();
    expect(started.map((s) => s.sentence)).toEqual(["Hello there."]);
    started[0]!.finish();
    expect((await first).value?.text).toBe("Hello there.");
    push(" you?");
    await tick();
    push(null);
    await tick();
    expect(started.map((s) => s.sentence)).toEqual(["Hello there.", "How are you?"]);
    started[1]!.finish();
    expect((await iterator.next()).value?.text).toBe("How are you?");
    expect((await iterator.next()).done).toBe(true);
  });

  test("a synthesis failure ends the stream with that error", async () => {
    const { synth, started } = controlledSynth();
    const iterator = speakSentences({ text: "One. Two.", language: "en", signal: new AbortController().signal }, synth)[
      Symbol.asyncIterator
    ]();
    const first = iterator.next();
    await tick();
    started[0]!.fail(Object.assign(new Error("model crashed"), { code: "speech_failed" }));
    await expect(first).rejects.toThrow("model crashed");
    expect(started[1]!.signal.aborted).toBe(true);
  });
});
