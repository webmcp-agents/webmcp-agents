import { afterEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { createPlayback, MicrophoneError, type Microphone, openMicrophone, type Playback, SPEECH_SAMPLE_RATE } from "../../src/voice/audio";

// No real microphone: a synthetic MediaStream from an oscillator stands in for it (D40). Audio starts from a trusted
// click, as it does from the person's press.

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn();
  document.body.replaceChildren();
});

/** Runs `fn` inside a trusted click, so audio contexts start running. */
async function inGesture<T>(fn: () => Promise<T> | T): Promise<T> {
  const button = document.createElement("button");
  button.textContent = "Start";
  document.body.append(button);
  const result = new Promise<T>((resolve, reject) => {
    button.addEventListener("click", () => Promise.resolve().then(fn).then(resolve, reject), { once: true });
  });
  await userEvent.click(button);
  return result;
}

/** A stream that plays a 440 Hz tone, at the page's default rate (usually 48 kHz). */
function toneStream(): MediaStream {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const destination = context.createMediaStreamDestination();
  oscillator.frequency.value = 440;
  oscillator.connect(destination);
  oscillator.start();
  cleanup.push(() => {
    oscillator.stop();
    void context.close();
  });
  return destination.stream;
}

/** The first `count` frames of `mic`, or a failure after `ms`. */
async function firstFrames(mic: Microphone, count: number, ms = 3000): Promise<Float32Array[]> {
  const frames: Float32Array[] = [];
  const read = (async () => {
    for await (const frame of mic.frames) {
      frames.push(frame);
      if (frames.length === count) break;
    }
    return frames;
  })();
  const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`only ${frames.length} frame(s) in ${ms} ms`)), ms));
  return Promise.race([read, late]);
}

describe("capture", () => {
  test("a 48 kHz stream arrives as 16 kHz mono frames of 512 samples, with a level", async () => {
    const mic = await inGesture(() => openMicrophone({ stream: toneStream() }));
    cleanup.push(() => mic.stop());
    expect(mic.sampleRate).toBe(SPEECH_SAMPLE_RATE);
    const frames = await firstFrames(mic, 3);
    expect(frames.map((f) => f.length)).toEqual([512, 512, 512]);
    // the tone made it through the resampler: not silence, within -1…1
    const peak = Math.max(...frames.flatMap((f) => [...f].map(Math.abs)));
    expect(peak).toBeGreaterThan(0.01);
    expect(peak).toBeLessThanOrEqual(1);
    expect(mic.level()).toBeGreaterThan(0);
  });

  test("stop() ends the tracks and the frames", async () => {
    const stream = toneStream();
    const mic = await inGesture(() => openMicrophone({ stream }));
    let stopped = 0;
    mic.onStop(() => stopped++);
    await firstFrames(mic, 1);
    mic.stop();
    mic.stop();
    expect(stream.getAudioTracks().every((track) => track.readyState === "ended")).toBe(true);
    expect(mic.stopped).toBe(true);
    expect(mic.level()).toBe(0);
    expect(stopped).toBe(1);
    const after: Float32Array[] = [];
    for await (const frame of mic.frames) after.push(frame);
    expect(after.length).toBeLessThanOrEqual(1);
  });

  test("aborting the signal stops it too; keepTracks leaves an app's own stream running", async () => {
    const controller = new AbortController();
    const stream = toneStream();
    const mic = await inGesture(() => openMicrophone({ stream, signal: controller.signal, keepTracks: true }));
    controller.abort();
    expect(mic.stopped).toBe(true);
    expect(stream.getAudioTracks().every((track) => track.readyState === "live")).toBe(true);
  });

  test("a stream without audio is refused with a code, and its context is released", async () => {
    const err = await inGesture(() => openMicrophone({ stream: new MediaStream() }).catch((e: unknown) => e));
    expect(err).toBeInstanceOf(MicrophoneError);
    expect(err).toMatchObject({ code: "microphone_missing" });
  });
});

describe("playback", () => {
  const second = (sampleRate = 24_000) => ({ samples: new Float32Array(sampleRate).fill(0.1), sampleRate });

  test("queues chunks back to back, and stop() drops the queue at once", async () => {
    const playback: Playback = await inGesture(() => createPlayback());
    cleanup.push(() => playback.close());
    const changes: boolean[] = [];
    playback.subscribe(() => changes.push(playback.playing()));
    playback.enqueue(second());
    playback.enqueue(second());
    playback.enqueue(second());
    expect(playback.playing()).toBe(true);
    playback.stop();
    expect(playback.playing()).toBe(false);
    await playback.idle();
    expect(changes).toEqual([true, false]);
  });

  test("stopping play() closes the source, so synthesis still under way is abandoned", async () => {
    const playback = await inGesture(() => createPlayback());
    cleanup.push(() => playback.close());
    let produced = 0;
    let closed = false;
    async function* speech() {
      try {
        while (true) {
          produced++;
          yield second();
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      } finally {
        closed = true;
      }
    }
    const done = playback.play(speech());
    await new Promise((resolve) => setTimeout(resolve, 70));
    playback.stop();
    await done;
    // a generator caught mid-await finishes the step it was in, then closes: wait for that, then nothing more comes
    await new Promise((resolve) => setTimeout(resolve, 50));
    const count = produced;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(produced).toBe(count);
    expect(closed).toBe(true);
    expect(playback.playing()).toBe(false);
  });

  test("play() pulls its source only as fast as it plays, so a speaker's lookahead holds", async () => {
    const playback = await inGesture(() => createPlayback({ ahead: 0.5 }));
    cleanup.push(() => playback.close());
    let pulled = 0;
    async function* sentences() {
      // twenty quarter-second sentences, each ready at once: without back-pressure all twenty are pulled now
      for (let i = 0; i < 20; i++) {
        pulled++;
        yield { samples: new Float32Array(6_000).fill(0.1), sampleRate: 24_000 };
      }
    }
    const done = playback.play(sentences());
    await new Promise((resolve) => setTimeout(resolve, 150));
    // half a second ahead of the clock is two or three quarter-second chunks; never the whole reply
    expect(pulled).toBeGreaterThanOrEqual(2);
    expect(pulled).toBeLessThanOrEqual(5);
    playback.stop();
    await done;
  });

  test("an aborted signal resolves play() and silences it", async () => {
    const playback = await inGesture(() => createPlayback());
    cleanup.push(() => playback.close());
    const controller = new AbortController();
    async function* one() {
      yield second();
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    const done = playback.play(one(), controller.signal);
    await new Promise((resolve) => setTimeout(resolve, 30));
    controller.abort();
    await done;
    expect(playback.playing()).toBe(false);
  });
});
