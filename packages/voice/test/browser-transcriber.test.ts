import type { AdapterStatus, TranscriptChunk } from "@webmcp-agents/chat";
import { describe, expect, it } from "vitest";
import {
  createBrowserTranscriber,
  type RecognitionAvailability,
  type SpeechRecognitionClass,
  type SpeechRecognitionLike,
} from "../src/browser/transcriber";

// A stand-in SpeechRecognition (D40): which tags it has packs for, what it was asked, and a way to say words.

function fakeRecognition(packs: Record<string, RecognitionAvailability>, installs = true) {
  const asked: string[] = [];
  const installed: string[] = [];
  const instances: (SpeechRecognitionLike & { say(text: string, final: boolean): void; fail(error: string): void })[] = [];
  class Recognition implements SpeechRecognitionLike {
    lang = "";
    continuous = false;
    interimResults = false;
    processLocally = false;
    /** What processLocally was when start() ran. */
    localAtStart: boolean | undefined;
    onresult: SpeechRecognitionLike["onresult"] = null;
    onerror: SpeechRecognitionLike["onerror"] = null;
    onend: SpeechRecognitionLike["onend"] = null;
    #results: { transcript: string; isFinal: boolean }[] = [];
    constructor() {
      instances.push(this);
    }
    static async available({ langs }: { langs: string[] }): Promise<RecognitionAvailability> {
      asked.push(langs[0]!);
      return packs[langs[0]!] ?? "unavailable";
    }
    static async install({ langs }: { langs: string[] }): Promise<boolean> {
      installed.push(langs[0]!);
      if (installs) packs[langs[0]!] = "available";
      return installs;
    }
    start() {
      this.localAtStart = this.processLocally;
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {}
    say(transcript: string, isFinal: boolean) {
      const index = this.#results.length;
      this.#results.push({ transcript, isFinal });
      const results = this.#results.map((r) => Object.assign([{ transcript: r.transcript }], { isFinal: r.isFinal }));
      this.onresult?.({ resultIndex: index, results } as never);
    }
    fail(error: string) {
      this.onerror?.({ error });
    }
  }
  return { Recognition: Recognition as unknown as SpeechRecognitionClass, asked, installed, instances };
}

const silence: AsyncIterable<Float32Array> = { async *[Symbol.asyncIterator]() {} };

/**
 * The status after the person's first press: nothing is asked of the engine before it (the probe is lazy), so the
 * press is a `listen`, stopped once the browser has answered (it started recognising, or refused).
 */
async function afterFirstPress(
  t: ReturnType<typeof createBrowserTranscriber>,
  fake: ReturnType<typeof fakeRecognition>,
  language: string,
): Promise<AdapterStatus> {
  t.setLanguage!(language);
  const before = fake.instances.length;
  const stop = new AbortController();
  let settled = false;
  const run = (async () => {
    for await (const _ of t.listen({ audio: silence, language, signal: stop.signal })) {
      // drain
    }
  })()
    .catch(() => {})
    .finally(() => {
      settled = true;
    });
  await expect.poll(() => settled || fake.instances.length > before).toBe(true);
  stop.abort();
  await run;
  return t.status!();
}

describe("createBrowserTranscriber", () => {
  it("is ready where the language pack is on the device", async () => {
    const fake = fakeRecognition({ "en-US": "available" });
    const t = createBrowserTranscriber({ recognition: fake.Recognition });
    expect(await afterFirstPress(t, fake, "en")).toEqual({ state: "ready" });
  });

  it("offers a downloadable pack and installs it on prepare", async () => {
    const fake = fakeRecognition({ "es-ES": "downloadable" });
    const t = createBrowserTranscriber({ recognition: fake.Recognition });
    expect(await afterFirstPress(t, fake, "es")).toMatchObject({ state: "needs-download" });
    expect(fake.installed).toEqual([]); // the press only asked: the pack waits for the person's Download
    expect(fake.instances).toHaveLength(0); // and nothing was recorded
    await t.prepare!();
    const { installed } = fake;
    expect(installed).toEqual(["es-ES"]);
    expect(t.status!()).toEqual({ state: "ready" });
  });

  it("says when the browser can't recognise the language on the device (Arabic in Chrome)", async () => {
    const fake = fakeRecognition({ "en-US": "available" });
    const t = createBrowserTranscriber({ recognition: fake.Recognition });
    expect(await afterFirstPress(t, fake, "ar")).toMatchObject({ state: "unavailable", code: "voice_language_unsupported" });
  });

  it("asks the engine nothing at mount: a SpeechRecognition.available that throws or hangs is never called", async () => {
    const calls: string[] = [];
    const Hanging = class {
      static available() {
        calls.push("available");
        return new Promise(() => {});
      }
      static install() {
        calls.push("install");
        throw new Error("crashed");
      }
    } as unknown as SpeechRecognitionClass;
    const t = createBrowserTranscriber({ recognition: Hanging });
    const stop = t.subscribe!(() => {});
    t.setLanguage!("en-US");
    t.setLanguage!("ar");
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toEqual([]);
    expect(t.status!()).toEqual({ state: "ready" }); // feature detection only: the press will ask
    stop();
  });

  it("probes once, on the first press, and keeps the answer for the next presses", async () => {
    const fake = fakeRecognition({ "en-US": "available" });
    const t = createBrowserTranscriber({ recognition: fake.Recognition });
    t.setLanguage!("en");
    expect(fake.asked).toEqual([]);
    await afterFirstPress(t, fake, "en");
    const asked = fake.asked.length;
    expect(asked).toBeGreaterThan(0);
    await afterFirstPress(t, fake, "en");
    expect(fake.asked).toHaveLength(asked);
  });

  it("is unavailable where the browser has no on-device recognition", () => {
    const t = createBrowserTranscriber({ recognition: class {} as unknown as SpeechRecognitionClass });
    expect(t.status!()).toMatchObject({ state: "unavailable", code: "voice_unavailable" });
  });

  it("recognises on the device only: processLocally is set before it starts (R-STT-6)", async () => {
    const { Recognition, instances } = fakeRecognition({ "en-US": "available" });
    const t = createBrowserTranscriber({ recognition: Recognition });
    const stop = new AbortController();
    const chunks: TranscriptChunk[] = [];
    const done = (async () => {
      for await (const chunk of t.listen({ audio: silence, language: "en-US", signal: stop.signal })) chunks.push(chunk);
    })();
    await expect.poll(() => instances.length).toBe(1);
    const recognition = instances[0]! as SpeechRecognitionLike & { localAtStart?: boolean; say(t: string, f: boolean): void };
    expect(recognition.localAtStart).toBe(true);
    expect(recognition.lang).toBe("en-US");
    recognition.say("add two", false);
    recognition.say("add two mugs", true);
    stop.abort();
    await done;
    expect(chunks).toEqual([
      { text: "add two", final: false },
      { text: "add two mugs", final: true },
    ]);
  });

  it("never starts recording when Stop comes while the language is checked (R-STT-3)", async () => {
    const { Recognition, instances } = fakeRecognition({});
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    (Recognition as unknown as { available: (o: { langs: string[] }) => Promise<RecognitionAvailability> }).available = async () => {
      await gate;
      return "available";
    };
    const t = createBrowserTranscriber({ recognition: Recognition });
    const stop = new AbortController();
    const chunks: TranscriptChunk[] = [];
    const done = (async () => {
      for await (const chunk of t.listen({ audio: silence, language: "en-US", signal: stop.signal })) chunks.push(chunk);
    })();
    stop.abort();
    release();
    await done; // ends: before the fix it waited forever on a recognition nobody stops
    expect(instances).toHaveLength(0);
    expect(chunks).toEqual([]);
  });

  it("joins the non-final results of one event into one partial (Chrome splits interim text, R-STT-2)", async () => {
    const { Recognition, instances } = fakeRecognition({ "en-US": "available" });
    const t = createBrowserTranscriber({ recognition: Recognition });
    const stop = new AbortController();
    const chunks: TranscriptChunk[] = [];
    const done = (async () => {
      for await (const chunk of t.listen({ audio: silence, language: "en-US", signal: stop.signal })) chunks.push(chunk);
    })();
    await expect.poll(() => instances.length).toBe(1);
    const result = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });
    instances[0]!.onresult?.({ resultIndex: 0, results: [result("add two", false), result(" blue mugs", false)] } as never);
    instances[0]!.onresult?.({ resultIndex: 0, results: [result("add two blue mugs", true)] } as never);
    stop.abort();
    await done;
    expect(chunks).toEqual([
      { text: "add two blue mugs", final: false },
      { text: "add two blue mugs", final: true },
    ]);
  });

  it("maps a blocked microphone to microphone_blocked", async () => {
    const { Recognition, instances } = fakeRecognition({ "en-US": "available" });
    const t = createBrowserTranscriber({ recognition: Recognition });
    const run = (async () => {
      for await (const _ of t.listen({ audio: silence, language: "en", signal: new AbortController().signal })) {
        // drain
      }
    })();
    await expect.poll(() => instances.length).toBe(1);
    instances[0]!.fail("not-allowed");
    await expect(run).rejects.toMatchObject({ code: "microphone_blocked" });
  });
});
