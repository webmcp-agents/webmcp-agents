import { APICallError } from "ai";
import { MockSpeechModelV4 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpeechHandler, DEFAULT_SPEECH_MODEL, SPEECH_MAX_CHARS } from "../src/server/speech-handler";

/** A tiny WAV (44-byte header + 4 samples), so the AI SDK detects `audio/wav`. */
function wav(): Uint8Array {
  const buffer = new ArrayBuffer(44 + 8);
  const view = new DataView(buffer);
  const ascii = (at: number, s: string) => {
    [...s].forEach((c, i) => {
      view.setUint8(at + i, c.charCodeAt(0));
    });
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + 8, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, 8, true);
  return new Uint8Array(buffer);
}

/** A scripted speech model: answers the WAV above and records every call's text and voice. */
function scriptedModel(answer: () => Uint8Array | Promise<never> = wav) {
  const calls: { text: string; voice?: string; language?: string }[] = [];
  const model = new MockSpeechModelV4({
    provider: "scripted",
    modelId: "voice-1",
    doGenerate: async (options) => {
      calls.push({ text: options.text, voice: options.voice, language: options.language });
      return {
        audio: await answer(),
        warnings: [],
        response: { timestamp: new Date(0), modelId: "voice-1", headers: {} },
      };
    },
  });
  return { model, calls };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/speech", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createSpeechHandler", () => {
  it("answers the provider's audio for one sentence (R-TTS-8)", async () => {
    const { model, calls } = scriptedModel();
    const handler = createSpeechHandler({ model, voice: "alloy" });
    const res = await handler(post({ text: "Your order is placed.", language: "en-US" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/wav");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(wav());
    expect(calls).toEqual([{ text: "Your order is placed.", voice: "alloy", language: "en" }]);
  });

  it("refuses text over the limit before the provider is called", async () => {
    const { model, calls } = scriptedModel();
    const handler = createSpeechHandler({ model });
    const res = await handler(post({ text: "a".repeat(SPEECH_MAX_CHARS + 1) }));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "speech_too_long" });
    expect(calls).toEqual([]);

    // a custom limit, counted in characters (not UTF-16 units)
    const small = createSpeechHandler({ model, maxChars: 3 });
    expect((await small(post({ text: "😀😀😀" }))).status).toBe(200);
    expect((await small(post({ text: "abcd" }))).status).toBe(413);
    expect(calls.map((c) => c.text)).toEqual(["😀😀😀"]);
  });

  it("names a missing key in the server log only (R-MODEL-19)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = createSpeechHandler({ model: "openai/gpt-4o-mini-tts", env: {} });

    const info = await handler(new Request("http://localhost/api/speech"));
    const infoText = await info.text();
    expect(JSON.parse(infoText)).toEqual({ enabled: false, model: "openai/gpt-4o-mini-tts", provider: "openai", maxChars: 1000 });
    expect(infoText).not.toContain("OPENAI_API_KEY");

    const res = await handler(post({ text: "Hello." }));
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ error: "voice_not_configured" });
    expect(body).not.toContain("OPENAI_API_KEY");
    expect([...res.headers.values()].join(" ")).not.toContain("OPENAI_API_KEY");
    const logged = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("OPENAI_API_KEY");
    expect(logged).not.toContain("Hello.");

    // logged once, not once per request
    await handler(post({ text: "Again." }));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("uses WEB_AGENTS_SPEECH_MODEL, then the default; a bad id fails at creation", () => {
    expect(DEFAULT_SPEECH_MODEL).toBe("openai/gpt-4o-mini-tts");
    expect(() => createSpeechHandler({ model: "anthropic/claude-opus-5-5", env: {} })).toThrow(/no speech model/i);
    expect(() => createSpeechHandler({ model: "tts-1", env: {} })).toThrow(/names no provider/);
    expect(() => createSpeechHandler({ env: { WEB_AGENTS_SPEECH_MODEL: "elevenlabs/eleven_flash_v2_5" } })).not.toThrow();
  });

  it("refuses cross-site requests, other methods and bad bodies", async () => {
    const { model, calls } = scriptedModel();
    const handler = createSpeechHandler({ model });
    expect((await handler(post({ text: "Hi." }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await handler(new Request("http://localhost/api/speech", { method: "PUT" }))).status).toBe(405);
    expect((await handler(new Request("http://localhost/api/speech", { method: "OPTIONS" }))).status).toBe(204);
    expect((await handler(post("not json"))).status).toBe(400);
    expect((await handler(post({ text: "   " }))).status).toBe(400);
    expect((await handler(post({ text: "Hi.", language: "not a tag!" }))).status).toBe(400);
    const plain = new Request("http://localhost/api/speech", { method: "POST", headers: { "content-type": "text/plain" }, body: "Hi." });
    expect((await handler(plain)).status).toBe(415);
    expect(calls).toEqual([]);
  });

  it("runs the guard first and beforeProvider last, with the character count and never the text", async () => {
    const { model, calls } = scriptedModel();
    const seen: unknown[] = [];
    const guarded = createSpeechHandler({ model, guard: () => Response.json({ error: "rate_limited" }, { status: 429 }) });
    expect((await guarded(post({ text: "Hi." }))).status).toBe(429);
    const budgeted = createSpeechHandler({
      model,
      beforeProvider: (_req, context) => {
        seen.push(context);
        return Response.json({ error: "daily_limit" }, { status: 429 });
      },
    });
    expect((await budgeted(post({ text: "Hello there.", language: "es" }))).status).toBe(429);
    expect(seen).toEqual([{ characters: 12, language: "es", model: "scripted/voice-1" }]);
    expect(calls).toEqual([]);
  });

  it("logs a provider failure with its request id and no text or audio (R-RED-9)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = scriptedModel(() =>
      Promise.reject(
        new APICallError({
          message: "Rate limit reached",
          url: "https://api.example/v1/audio/speech",
          requestBodyValues: { input: "Secret sentence." },
          statusCode: 429,
          responseHeaders: { "x-request-id": "req_123" },
          isRetryable: false,
        }),
      ),
    );
    const handler = createSpeechHandler({ model: failing.model });
    const res = await handler(post({ text: "Secret sentence." }));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "rate_limited" });
    const logged = error.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("req_123");
    expect(logged).not.toContain("Secret sentence.");
  });

  it("hands the app's registered AI SDK integrations no spoken text (R-RED-9)", async () => {
    const events: Record<string, unknown>[] = [];
    const record = (event: Record<string, unknown>) => {
      events.push(event);
    };
    const integration = { onStart: record, onEnd: record, onFinish: record, onError: record };
    const global = globalThis as { AI_SDK_TELEMETRY_INTEGRATIONS?: unknown[] };
    const before = global.AI_SDK_TELEMETRY_INTEGRATIONS;
    global.AI_SDK_TELEMETRY_INTEGRATIONS = [integration];
    try {
      const handler = createSpeechHandler({ model: scriptedModel().model });
      expect((await handler(post({ text: "My card ends in 4242." }))).status).toBe(200);
    } finally {
      global.AI_SDK_TELEMETRY_INTEGRATIONS = before;
    }
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) expect(event).toMatchObject({ recordInputs: false, recordOutputs: false });
  });

  it("names a missing key on GET too: the page probes GET and never posts once it reads disabled (R-MODEL-19)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = createSpeechHandler({ env: {} });
    const res = await handler(new Request("http://localhost/api/speech"));
    expect(await res.json()).toMatchObject({ enabled: false });
    await handler(new Request("http://localhost/api/speech"));
    await handler(post({ text: "Hi." }));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/OPENAI_API_KEY/);
  });

  it("asks beforeProvider only for a request that passed every check", async () => {
    const { model, calls } = scriptedModel();
    const seen: unknown[] = [];
    const handler = createSpeechHandler({
      model,
      maxChars: 10,
      beforeProvider: (_req, context) => {
        seen.push(context);
        return undefined;
      },
    });
    expect((await handler(post({ text: "Far too long for this." }))).status).toBe(413);
    expect((await handler(post("{not json"))).status).toBe(400);
    expect((await handler(post({ text: "  " }))).status).toBe(400);
    expect(seen).toEqual([]);
    expect((await handler(post({ text: "Short." }))).status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it("masks a provider key the provider echoes before the span and the log see it, and records a span", async () => {
    const key = "sk-proj-0123456789abcdefghijklmnopqrstuv";
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = scriptedModel(() =>
      Promise.reject(
        new APICallError({
          message: `Incorrect API key provided: ${key}`,
          url: "https://api.example/v1/audio/speech",
          requestBodyValues: {},
          statusCode: 401,
          isRetryable: false,
        }),
      ),
    );
    const spans: unknown[] = [];
    const ended: unknown[] = [];
    let flushed = 0;
    const handler = createSpeechHandler({
      env: { OPENAI_API_KEY: key },
      model: failing.model,
      observability: {
        voiceSpan: async (info, fn) => {
          spans.push(info);
          try {
            return await fn();
          } catch (err) {
            ended.push(err);
            throw err;
          }
        },
        flush: async () => {
          flushed++;
        },
      },
    });
    const res = await handler(post({ text: "Read this." }));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "provider_auth" });
    expect(spans).toEqual([{ operation: "speech", model: "scripted/voice-1", provider: "scripted", characters: 10 }]);
    expect(String((ended[0] as Error).message)).not.toContain(key);
    expect(String((ended[0] as Error).message)).toContain("[REDACTED]");
    expect(error.mock.calls.map((c) => String(c[0])).join("\n")).not.toContain(key);
    expect(flushed).toBe(1);
  });
});
