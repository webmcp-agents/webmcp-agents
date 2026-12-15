/**
 * The browser transcriber in the chat: mounting the chat asks the speech engine nothing (some headless Chromium builds
 * kill the page on `SpeechRecognition.available`), and the person's first press probes once.
 */
import { modelContext, until } from "@webmcp-agents/core/testing";
import { renderChat } from "../../src/testing";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createBrowserTranscriber, type RecognitionAvailability, type SpeechRecognitionClass } from "../../src/voice/browser/transcriber";

const realGetUserMedia = navigator.mediaDevices?.getUserMedia;
afterEach(() => {
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: realGetUserMedia });
});

/** A microphone that is allowed and silent. */
function allowMicrophone(): void {
  const context = new AudioContext();
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
    configurable: true,
    value: async () => context.createMediaStreamDestination().stream,
  });
}

/** A SpeechRecognition whose `available` does what `answer` says, recording every call into the engine. */
function recognition(answer: () => Promise<RecognitionAvailability>) {
  const calls: string[] = [];
  const Recognition = class {
    lang = "";
    continuous = false;
    interimResults = false;
    processLocally = false;
    onresult = null;
    onerror = null;
    onend: (() => void) | null = null;
    constructor() {
      calls.push("new");
    }
    static available() {
      calls.push("available");
      return answer();
    }
    static install() {
      calls.push("install");
      return Promise.resolve(true);
    }
    start() {}
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {}
  } as unknown as SpeechRecognitionClass;
  return { Recognition, calls };
}

describe("createBrowserTranscriber in the chat", () => {
  beforeAll(() => modelContext());

  it("mounts without calling SpeechRecognition.available, even one that throws", async () => {
    const { Recognition, calls } = recognition(() => {
      throw new Error("Target crashed");
    });
    const chat = await renderChat({ props: { transcriber: createBrowserTranscriber({ recognition: Recognition }) } });
    await new Promise((r) => setTimeout(r, 50));
    expect(chat.part("micButton")).not.toBeNull();
    expect(chat.part("micButton")?.getAttribute("aria-disabled")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("mounts without calling SpeechRecognition.available, even one that never answers", async () => {
    const { Recognition, calls } = recognition(() => new Promise(() => {}));
    const chat = await renderChat({ props: { transcriber: createBrowserTranscriber({ recognition: Recognition }), locale: "ar" } });
    await new Promise((r) => setTimeout(r, 50));
    expect(chat.part("micButton")).not.toBeNull();
    expect(calls).toEqual([]);
  });

  it("probes once on the first press: a pack to fetch is offered, nothing installed or recorded (R-STT-5)", async () => {
    allowMicrophone();
    const { Recognition, calls } = recognition(async () => "downloadable");
    const chat = await renderChat({ props: { transcriber: createBrowserTranscriber({ recognition: Recognition }) } });
    expect(calls).toEqual([]);
    await userEvent.click(chat.part("micButton")!);
    await until(() => chat.part("downloadCard") !== null, 3000, "the download card");
    expect(calls.filter((c) => c === "available").length).toBeGreaterThan(0);
    expect(calls).not.toContain("install");
    expect(calls).not.toContain("new");
    const probes = calls.length;
    // a second press uses the kept answer: the card again, no new probe
    await until(() => chat.part("micButton")?.getAttribute("aria-pressed") === "false");
    await userEvent.click(chat.part("micButton")!);
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(probes);
  });
});
