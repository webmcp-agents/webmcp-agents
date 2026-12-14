import { describe, expect, test } from "vitest";
import { createServerSpeaker } from "../../src/voice/server/speaker/server-speaker";
import { decodeWav } from "../../src/voice/server/speaker/decode";

/** A mono 16-bit WAV of `samples`. */
function wav(samples: number[], rate = 24000): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const ascii = (at: number, s: string) => {
    [...s].forEach((c, i) => {
      view.setUint8(at + i, c.charCodeAt(0));
    });
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    view.setInt16(44 + i * 2, Math.round(s * 32767), true);
  });
  return buffer;
}

type Call = { method: string; url: string; body?: { text: string; language: string }; signal?: AbortSignal | null };

/** The agent server's manifest, with `speech` as given. */
const manifest = (speech: unknown) => ({
  version: 1,
  agents: [],
  chat: { enabled: false },
  transcription: { enabled: false },
  speech,
  realtime: { enabled: false },
  telemetry: { enabled: false },
  session: { required: false },
});

/** A stubbed agent server: its GET answers the manifest, `answer` decides each POST's response. */
function endpoint(answer: (body: { text: string; language: string }) => Response | Promise<Response>, info: unknown = { enabled: true }) {
  const calls: Call[] = [];
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const call: Call = { method, url: String(input), signal: init.signal };
    if (method === "POST") call.body = JSON.parse(String(init.body));
    calls.push(call);
    if (method === "GET") return Response.json(manifest(info));
    return answer(call.body!);
  }) as typeof globalThis.fetch;
  return { fetch, calls, posts: () => calls.filter((c) => c.method === "POST") };
}

const audio = () => new Response(wav([0.5, -0.5]), { headers: { "content-type": "audio/wav" } });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createServerSpeaker (R-TTS-8)", () => {
  test("one sentence per request to the app's endpoint, decoded, in order", async () => {
    const { fetch, posts } = endpoint(audio);
    const speaker = createServerSpeaker({ fetch });
    const chunks = [];
    for await (const chunk of speaker.speak({
      text: "Your order is placed. It ships tomorrow!",
      language: "es",
      signal: new AbortController().signal,
    })) {
      chunks.push(chunk);
    }
    expect(posts().map((c) => [c.url, c.body])).toEqual([
      ["/api/agents/speech", { text: "Your order is placed.", language: "es" }],
      ["/api/agents/speech", { text: "It ships tomorrow!", language: "es" }],
    ]);
    expect(chunks.map((c) => c.text)).toEqual(["Your order is placed.", "It ships tomorrow!"]);
    expect(chunks[0]!.sampleRate).toBe(24000);
    expect([...chunks[0]!.samples].map((s) => Math.round(s * 10) / 10)).toEqual([0.5, -0.5]);
    expect(typeof speaker.createPlayback).toBe("function");
  });

  test("text over the endpoint's limit: speech_too_long", async () => {
    const { fetch } = endpoint(() => Response.json({ error: "speech_too_long", message: "too long" }, { status: 413 }));
    const speaker = createServerSpeaker({ fetch });
    const reading = (async () => {
      for await (const _ of speaker.speak({ text: "Hello.", language: "en", signal: new AbortController().signal })) {
        // nothing arrives
      }
    })();
    await expect(reading).rejects.toMatchObject({ code: "speech_too_long" });
  });

  test("not configured: the speaker becomes unavailable with voice_not_configured", async () => {
    const { fetch } = endpoint(() => Response.json({ error: "voice_not_configured" }, { status: 503 }));
    const speaker = createServerSpeaker({ fetch });
    expect(speaker.status!()).toEqual({ state: "ready" });
    const reading = (async () => {
      for await (const _ of speaker.speak({ text: "Hello.", language: "en", signal: new AbortController().signal })) {
        // nothing arrives
      }
    })();
    await expect(reading).rejects.toMatchObject({ code: "voice_not_configured" });
    expect(speaker.status!()).toMatchObject({ state: "unavailable", code: "voice_not_configured" });

    // the endpoint's GET says so before any press
    const probed = endpoint(audio, { enabled: false });
    const early = createServerSpeaker({ fetch: probed.fetch });
    early.subscribe!(() => {});
    await tick();
    await tick();
    expect(early.status!()).toMatchObject({ state: "unavailable", code: "voice_not_configured" });
  });

  test("a language outside `languages` is unavailable, never spoken with the wrong voice", async () => {
    const { fetch, posts } = endpoint(audio);
    const speaker = createServerSpeaker({ fetch, languages: ["en", "es"] });
    speaker.setLanguage!("ar");
    expect(speaker.status!()).toMatchObject({ state: "unavailable", code: "speech_language" });
    const reading = (async () => {
      for await (const _ of speaker.speak({ text: "مرحبا.", language: "ar", signal: new AbortController().signal })) {
        // nothing arrives
      }
    })();
    await expect(reading).rejects.toMatchObject({ code: "speech_language" });
    expect(posts()).toEqual([]);
    speaker.setLanguage!("es-MX");
    expect(speaker.status!()).toEqual({ state: "ready" });
  });

  test("stopping abandons the request in flight and sends no more", async () => {
    let release!: () => void;
    const { fetch, posts } = endpoint(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(audio());
        }),
    );
    const controller = new AbortController();
    const speaker = createServerSpeaker({ fetch });
    const reading = (async () => {
      for await (const _ of speaker.speak({ text: "One. Two. Three. Four.", language: "en", signal: controller.signal })) {
        // stopped before the first arrives
      }
    })();
    await tick();
    expect(posts().map((c) => c.body!.text)).toEqual(["One.", "Two."]); // the first, and one ahead
    controller.abort();
    await reading;
    expect(posts().every((c) => c.signal?.aborted)).toBe(true);
    release();
    await tick();
    expect(posts()).toHaveLength(2);
  });

  test("a long reply is requested as it plays, not all at once (lookahead 1: paid requests)", async () => {
    const { fetch, posts } = endpoint(audio);
    const speaker = createServerSpeaker({ fetch });
    const text = Array.from({ length: 20 }, (_, i) => `Sentence ${i + 1}.`).join(" ");
    const controller = new AbortController();
    const iterator = speaker.speak({ text, language: "en", signal: controller.signal })[Symbol.asyncIterator]();
    await iterator.next(); // sentence 1 is out to play; the reader (a playback) has not asked for more
    for (let i = 0; i < 5; i++) await tick();
    expect(posts()).toHaveLength(2); // sentence 1 and one ahead, not twenty
    await iterator.next(); // sentence 1 has nearly played
    for (let i = 0; i < 5; i++) await tick();
    expect(posts()).toHaveLength(3);
    controller.abort();
    await iterator.return?.(undefined);
  });

  test("headers per request, and an injected decoder", async () => {
    const seen: string[] = [];
    const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      if ((init.method ?? "GET") === "GET") return Response.json(manifest({ enabled: true }));
      seen.push(`${init.method} ${String(input)} ${new Headers(init.headers).get("x-session")}`);
      return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });
    }) as typeof globalThis.fetch;
    const speaker = createServerSpeaker({
      fetch,
      headers: () => ({ "x-session": "s1" }),
      decode: async (bytes, mediaType) => ({
        samples: new Float32Array(bytes.byteLength),
        sampleRate: mediaType === "audio/mpeg" ? 44100 : 0,
      }),
    });
    const chunks = [];
    for await (const chunk of speaker.speak({ text: "Hi.", language: "en", signal: new AbortController().signal })) chunks.push(chunk);
    expect(seen).toEqual(["POST /api/agents/speech s1"]);
    expect(chunks).toEqual([{ samples: new Float32Array(3), sampleRate: 44100, text: "Hi." }]);
  });
});

describe("decodeWav", () => {
  test("reads 16-bit mono at its own rate, and refuses what is not WAV", () => {
    expect(decodeWav(wav([0, 0.5, -1], 16000))).toMatchObject({ sampleRate: 16000 });
    expect(decodeWav(wav([0, 0.5, -1]))!.samples.length).toBe(3);
    expect(decodeWav(new Uint8Array(100).buffer)).toBeUndefined();
  });
});
