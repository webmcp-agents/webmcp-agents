import type { MicrophoneCapture, Transcriber, TranscriptChunk } from "@webmcp-agents/chat";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createBrowserTranscriber, type SpeechRecognitionClass } from "../src/browser/transcriber";
import { createCloudTranscriber } from "../src/cloud/transcriber";
import { createLocalTranscriber } from "../src/local/transcriber/transcriber";
import { fakeKit, fakeWorker, speech } from "./fixtures/fake-transcriber";

// R-STT-4 and R-STT-6 / D31 in a real page: creating a transcriber asks for no microphone, and the on-device ones send
// neither audio nor text anywhere. getUserMedia and fetch are spies; the real ones are never reached.

let fetches: string[];
let microphoneAsks: number;
const realFetch = globalThis.fetch;
const realGetUserMedia = navigator.mediaDevices?.getUserMedia;

beforeEach(() => {
  fetches = [];
  microphoneAsks = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    fetches.push(input instanceof Request ? input.url : String(input));
    return new Response(JSON.stringify({ enabled: true, text: "hello" }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
    configurable: true,
    value: async () => {
      microphoneAsks++;
      throw new DOMException("Permission denied", "NotAllowedError");
    },
  });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: realGetUserMedia });
});

/** A recognition that hears "hello" once started, on the device. */
const recognition = (() => {
  class Recognition {
    lang = "";
    continuous = false;
    interimResults = false;
    processLocally = false;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    static available = async () => "available";
    static install = async () => true;
    start() {
      queueMicrotask(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "hello" }], { isFinal: true })] }));
    }
    stop() {
      queueMicrotask(() => this.onend?.());
    }
    abort() {}
  }
  return Recognition as unknown as SpeechRecognitionClass;
})();

async function dictate(t: Transcriber, stopAfter = 200): Promise<TranscriptChunk[]> {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), stopAfter);
  const out: TranscriptChunk[] = [];
  for await (const chunk of t.listen({ audio: speech(), language: "en", signal: stop.signal })) out.push(chunk);
  return out;
}

describe("transcribers and the person's privacy", () => {
  it("ask for no microphone when created, subscribed or prepared (R-STT-4)", async () => {
    const { kit } = fakeKit();
    const all = [createLocalTranscriber({ worker: fakeWorker(kit) }), createBrowserTranscriber({ recognition }), createCloudTranscriber()];
    for (const t of all) {
      const stop = t.subscribe!(() => {});
      t.setLanguage?.("en");
      await t.prepare?.().catch(() => {});
      stop();
    }
    expect(microphoneAsks).toBe(0);
  });

  it("report a blocked microphone as microphone_blocked, from the press only (R-STT-4)", async () => {
    const t = createCloudTranscriber();
    await expect(t.openMicrophone!()).rejects.toMatchObject({ code: "microphone_blocked" });
    expect(microphoneAsks).toBe(1);
  });

  it("report no microphone as microphone_missing", async () => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        microphoneAsks++;
        throw new DOMException("Requested device not found", "NotFoundError");
      },
    });
    const { kit } = fakeKit();
    await expect(createLocalTranscriber({ worker: fakeWorker(kit) }).openMicrophone!()).rejects.toMatchObject({
      code: "microphone_missing",
    });
  });

  it("open the microphone when allowed, and release its tracks on stop", async () => {
    const context = new AudioContext();
    const stream = context.createMediaStreamDestination().stream;
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        microphoneAsks++;
        return stream;
      },
    });
    // inside a trusted click, as the person's press: the capture's audio context needs one to run
    const button = document.createElement("button");
    button.textContent = "Dictate";
    document.body.append(button);
    const opened = new Promise<MicrophoneCapture>((resolve, reject) =>
      button.addEventListener("click", () => createCloudTranscriber().openMicrophone!().then(resolve, reject), { once: true }),
    );
    await userEvent.click(button);
    const mic = await opened;
    button.remove();
    expect(microphoneAsks).toBe(1);
    mic.stop();
    expect(stream.getAudioTracks().every((track) => track.readyState === "ended")).toBe(true);
    await context.close();
  });

  it("the on-device model sends neither audio nor text anywhere (R-STT-6)", async () => {
    const { kit } = fakeKit({ text: "add two mugs" });
    const t = createLocalTranscriber({ worker: fakeWorker(kit) });
    await t.prepare!();
    expect(await dictate(t, 5000)).toEqual([{ text: "add two mugs", final: true }]);
    expect(fetches).toEqual([]);
  });

  it("the browser's recognition runs on the device and sends nothing (D31)", async () => {
    const t = createBrowserTranscriber({ recognition });
    expect((await dictate(t)).map((c) => c.text)).toEqual(["hello"]);
    expect(fetches).toEqual([]);
  });

  it("the hosted one sends audio to the app's endpoint only (R-MODEL-19)", async () => {
    const t = createCloudTranscriber({ endpoint: "/api/transcribe" });
    await dictate(t, 5000);
    expect(fetches.length).toBeGreaterThan(0);
    expect(fetches.every((url) => new URL(url, location.href).pathname === "/api/transcribe")).toBe(true);
  });
});
