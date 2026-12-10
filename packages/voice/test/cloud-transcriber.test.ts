import type { TranscriptChunk } from "@webmcp-agents/chat";
import { mockSpeechServer } from "@webmcp-agents/testing/chat";
import { describe, expect, it } from "vitest";
import { createCloudTranscriber, TRANSCRIPTION_LANGUAGE_HEADER } from "../src/cloud/transcriber";

// The real handler on a scripted model, reached through an in-memory fetch (D40): no key, no network.

const RATE = 16_000;
const FRAME = 512;

/** `seconds` of a tone (speech to the energy detector), then `pause` seconds of silence, in 512-sample frames. */
function* phrase(seconds: number, pause = 0.8): Generator<Float32Array> {
  for (let at = 0; at < RATE * (seconds + pause); at += FRAME) {
    const frame = new Float32Array(FRAME);
    if (at < RATE * seconds) for (let k = 0; k < FRAME; k++) frame[k] = 0.3 * Math.sin((2 * Math.PI * 220 * (at + k)) / RATE);
    yield frame;
  }
}

/** Audio a test feeds by hand: frames, then `end()`. */
function liveAudio() {
  const frames: Float32Array[] = [];
  const waiters: (() => void)[] = [];
  let ended = false;
  const wake = () => {
    for (const w of waiters.splice(0)) w();
  };
  return {
    push(...more: Float32Array[]) {
      frames.push(...more);
      wake();
    },
    end() {
      ended = true;
      wake();
    },
    async *[Symbol.asyncIterator](): AsyncGenerator<Float32Array> {
      for (;;) {
        const next = frames.shift();
        if (next) yield next;
        else if (ended) return;
        else await new Promise<void>((resolve) => waiters.push(resolve));
      }
    },
  };
}

describe("createCloudTranscriber", () => {
  it("puts the first phrase's text out before the second phrase ends (R-STT-8)", async () => {
    const server = mockSpeechServer({ transcripts: ["Add two mugs.", "Then check out."] });
    const transcriber = createCloudTranscriber({ fetch: server.fetch });
    const audio = liveAudio();
    const chunks: TranscriptChunk[] = [];
    const done = (async () => {
      for await (const chunk of transcriber.listen({ audio, language: "en-US", signal: new AbortController().signal })) chunks.push(chunk);
    })();

    audio.push(...phrase(1));
    // the first request loads the handler and its model stand-in: slower than a poll's default second on a cold runner
    await expect.poll(() => chunks.length, { timeout: 10_000 }).toBe(1);
    expect(chunks[0]).toEqual({ text: "Add two mugs.", final: true });

    audio.push(...phrase(1));
    audio.end();
    await done;
    expect(chunks.map((c) => c.text)).toEqual(["Add two mugs.", "Then check out."]);
  });

  it("sends each phrase as a WAV with the dictation's language, and only to its endpoint (R-MODEL-19)", async () => {
    const server = mockSpeechServer();
    const transcriber = createCloudTranscriber({ fetch: server.fetch, endpoint: "/api/transcribe" });
    const audio = liveAudio();
    audio.push(...phrase(1));
    audio.end();
    for await (const _ of transcriber.listen({ audio, language: "es", signal: new AbortController().signal })) {
      // drain
    }
    const posts = server.requests.filter((r) => r.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers["content-type"]).toBe("audio/wav");
    expect(posts[0]?.headers[TRANSCRIPTION_LANGUAGE_HEADER]).toBe("es");
    expect(server.requests.every((r) => new URL(r.url).pathname === "/api/transcribe")).toBe(true);
    // the key lives on the server: nothing the page sends carries one
    expect(JSON.stringify(server.requests)).not.toMatch(/api[-_]?key|authorization/i);
  });

  it("reports a phrase over the endpoint's limit as voice_limit", async () => {
    const server = mockSpeechServer({ transcription: { maxDurationMs: 500 } });
    const transcriber = createCloudTranscriber({ fetch: server.fetch });
    const audio = liveAudio();
    audio.push(...phrase(1));
    audio.end();
    const run = async () => {
      for await (const _ of transcriber.listen({ audio, language: "en", signal: new AbortController().signal })) {
        // drain
      }
    };
    await expect(run()).rejects.toMatchObject({ code: "voice_limit" });
  });

  it("ends the dictation as soon as a phrase is refused, without waiting for the next phrase (R-STT-7)", async () => {
    const server = mockSpeechServer({ transcription: { maxDurationMs: 500 } });
    const transcriber = createCloudTranscriber({ fetch: server.fetch });
    const audio = liveAudio();
    audio.push(...phrase(1)); // then the microphone stays open and silent: the person says nothing more
    const run = (async () => {
      for await (const _ of transcriber.listen({ audio, language: "en", signal: new AbortController().signal })) {
        // drain
      }
    })();
    await expect(run).rejects.toMatchObject({ code: "voice_limit" });
    // a phrase spoken after the refusal is never posted
    audio.push(...phrase(1));
    audio.end();
    await new Promise((r) => setTimeout(r, 50));
    expect(server.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it("is unavailable with voice_not_configured when the endpoint has no key", async () => {
    const sent: string[] = [];
    const transcriber = createCloudTranscriber({
      fetch: async (_input, init) => {
        sent.push(init?.method ?? "GET");
        return new Response(JSON.stringify({ enabled: false }), { headers: { "content-type": "application/json" } });
      },
    });
    const stop = transcriber.subscribe!(() => {});
    await expect
      .poll(() => transcriber.status!(), { timeout: 10_000 })
      .toMatchObject({ state: "unavailable", code: "voice_not_configured" });
    stop();
    expect(sent).toEqual(["GET"]);
  });

  it("stopping sends the phrase in progress (the last words are kept)", async () => {
    const server = mockSpeechServer({ transcripts: ["last words"] });
    const transcriber = createCloudTranscriber({ fetch: server.fetch });
    const audio = liveAudio();
    const stop = new AbortController();
    const chunks: TranscriptChunk[] = [];
    const done = (async () => {
      for await (const chunk of transcriber.listen({ audio, language: "en", signal: stop.signal })) chunks.push(chunk);
    })();
    audio.push(...phrase(1, 0)); // no pause: the phrase is still open
    await new Promise((r) => setTimeout(r, 20));
    stop.abort();
    audio.end();
    await done;
    expect(chunks).toEqual([{ text: "last words", final: true }]);
  });
});
