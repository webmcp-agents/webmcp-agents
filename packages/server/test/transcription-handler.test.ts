import { mockTranscriptionModel, transcriptionRequest, wavPhrase } from "../src/testing";
import { APICallError } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranscriptionHandler, DEFAULT_TRANSCRIPTION_MODEL, readWavHeader, TRANSCRIPTION_LIMITS } from "../src/transcription-handler";

const body = async (res: Response) => (await res.json()) as Record<string, unknown>;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createTranscriptionHandler", () => {
  it("answers one phrase's text and duration (R-MODEL-19)", async () => {
    const model = mockTranscriptionModel(["Add two mugs."]);
    const handler = createTranscriptionHandler({ model });
    const res = await handler(transcriptionRequest({ seconds: 2 }));
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ text: "Add two mugs.", durationMs: 2000 });
    expect(model.calls).toHaveLength(1);
    expect(model.calls[0]?.mediaType).toBe("audio/wav");
  });

  it("passes the dictation's language to the provider as a hint", async () => {
    const model = mockTranscriptionModel(["مرحبا"]);
    const handler = createTranscriptionHandler({ model });
    await handler(transcriptionRequest({ language: "ar" }));
    expect(JSON.stringify(model.calls[0]?.providerOptions)).toContain('"ar"');
  });

  it("describes itself on GET without calling the provider", async () => {
    const model = mockTranscriptionModel();
    const handler = createTranscriptionHandler({ model, maxDurationMs: 30_000 });
    const res = await handler(new Request("http://localhost/api/transcribe"));
    expect(await body(res)).toMatchObject({ enabled: true, maxDurationMs: 30_000, maxBytes: TRANSCRIPTION_LIMITS.bytes });
    expect(model.calls).toHaveLength(0);
  });

  it("names a missing key only in the server log, once (R-MODEL-19)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = createTranscriptionHandler({ env: {} });
    const get = await body(await handler(new Request("http://localhost/api/transcribe")));
    expect(get).toMatchObject({ enabled: false, model: DEFAULT_TRANSCRIPTION_MODEL });
    expect(JSON.stringify(get)).not.toMatch(/OPENAI_API_KEY/);

    const first = await handler(transcriptionRequest());
    const second = await handler(transcriptionRequest());
    expect(first.status).toBe(503);
    expect(await body(first)).toEqual({ error: "voice_not_configured" });
    expect(second.status).toBe(503);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/OPENAI_API_KEY/);
  });

  it("refuses a phrase over the duration limit with voice_too_long", async () => {
    const model = mockTranscriptionModel();
    const handler = createTranscriptionHandler({ model, maxDurationMs: 1000 });
    const res = await handler(transcriptionRequest({ seconds: 2 }));
    expect(res.status).toBe(413);
    expect(await body(res)).toMatchObject({ error: "voice_too_long" });
    expect(model.calls).toHaveLength(0);
  });

  it("refuses a body over the size limit with voice_too_large, before reading it all", async () => {
    const model = mockTranscriptionModel();
    const handler = createTranscriptionHandler({ model, maxBytes: 1000 });
    const res = await handler(transcriptionRequest({ seconds: 1 }));
    expect(res.status).toBe(413);
    expect(await body(res)).toMatchObject({ error: "voice_too_large" });
  });

  it("refuses what is not a PCM WAV", async () => {
    const handler = createTranscriptionHandler({ model: mockTranscriptionModel() });
    expect((await handler(transcriptionRequest({ contentType: "audio/webm" }))).status).toBe(415);
    expect((await handler(transcriptionRequest({ body: new Uint8Array(64) }))).status).toBe(400);
  });

  it("refuses a cross-site request and lets the guard refuse first", async () => {
    const model = mockTranscriptionModel();
    const guarded = createTranscriptionHandler({ model, guard: () => new Response("slow down", { status: 429 }) });
    expect((await guarded(transcriptionRequest())).status).toBe(429);
    const handler = createTranscriptionHandler({ model });
    const res = await handler(
      transcriptionRequest({ url: "https://shop.example/api/transcribe", headers: { origin: "https://evil.example" } }),
    );
    expect(res.status).toBe(403);
    expect(model.calls).toHaveLength(0);
  });

  it("answers voice_failed and logs the provider's message and request id, never the text (R-RED-9)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createTranscriptionHandler({ model: mockTranscriptionModel([{ error: "Provider overloaded", requestId: "req_42" }]) });
    const res = await handler(transcriptionRequest());
    expect(res.status).toBe(502);
    expect(await body(res)).toEqual({ error: "voice_failed" });
    expect(String(error.mock.calls[0]?.[0])).toMatch(/Provider overloaded.*req_42/);
  });

  it("answers a key the provider refuses as provider_auth (424), and its usage limit as provider_limit (429)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = (statusCode: number, responseBody: string) =>
      ({
        ...mockTranscriptionModel(),
        async doGenerate() {
          throw new APICallError({
            message: "refused",
            url: "https://api.openai.com/v1/audio/transcriptions",
            requestBodyValues: {},
            statusCode,
            responseBody,
          });
        },
      }) as unknown as ReturnType<typeof mockTranscriptionModel>;
    const refused = await createTranscriptionHandler({ model: failing(401, '{"error":{"code":"invalid_api_key"}}') })(
      transcriptionRequest(),
    );
    expect(refused.status).toBe(424);
    expect(await body(refused)).toEqual({ error: "provider_auth" });
    const limited = await createTranscriptionHandler({ model: failing(429, '{"error":{"code":"insufficient_quota"}}') })(
      transcriptionRequest(),
    );
    expect(limited.status).toBe(429);
    expect(await body(limited)).toEqual({ error: "provider_limit" });
  });

  it("puts one span per phrase with sizes, never the audio or its text (R-RED-9)", async () => {
    const spans: unknown[] = [];
    const handler = createTranscriptionHandler({
      model: mockTranscriptionModel(["secret words"]),
      observability: {
        voiceSpan: (info, fn) => {
          spans.push(info);
          return fn();
        },
        flush: async () => {},
      },
    });
    await handler(transcriptionRequest({ seconds: 1 }));
    expect(spans).toEqual([expect.objectContaining({ operation: "transcription", durationMs: 1000, bytes: expect.any(Number) })]);
    expect(JSON.stringify(spans)).not.toContain("secret words");
  });

  it("hands the app's registered AI SDK integrations no transcript (R-RED-8, R-RED-9)", async () => {
    const events: Record<string, unknown>[] = [];
    const record = (event: Record<string, unknown>) => {
      events.push(event);
    };
    const integration = { onStart: record, onEnd: record, onFinish: record, onError: record };
    const global = globalThis as { AI_SDK_TELEMETRY_INTEGRATIONS?: unknown[] };
    const before = global.AI_SDK_TELEMETRY_INTEGRATIONS;
    global.AI_SDK_TELEMETRY_INTEGRATIONS = [integration];
    try {
      const handler = createTranscriptionHandler({ model: mockTranscriptionModel(["my card is 4242"]) });
      expect((await handler(transcriptionRequest())).status).toBe(200);
    } finally {
      global.AI_SDK_TELEMETRY_INTEGRATIONS = before;
    }
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) expect(event).toMatchObject({ recordInputs: false, recordOutputs: false });
  });

  it("names a missing key on GET too: the page probes GET and never posts once it reads disabled (R-MODEL-19)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = createTranscriptionHandler({ env: {} });
    await handler(new Request("http://localhost/api/transcribe"));
    await handler(new Request("http://localhost/api/transcribe"));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/OPENAI_API_KEY/);
  });

  it("asks beforeProvider only for a phrase that passed every check, and lets it refuse", async () => {
    const model = mockTranscriptionModel();
    const seen: unknown[] = [];
    const handler = createTranscriptionHandler({
      model,
      maxDurationMs: 1000,
      beforeProvider: (_req, phrase) => {
        seen.push(phrase);
        return seen.length > 1 ? Response.json({ error: "unavailable" }, { status: 503 }) : undefined;
      },
    });
    expect((await handler(transcriptionRequest({ seconds: 2 }))).status).toBe(413); // refused first: not asked
    expect(seen).toHaveLength(0);
    expect((await handler(transcriptionRequest({ seconds: 1, language: "en" }))).status).toBe(200);
    expect(seen[0]).toMatchObject({ durationMs: 1000, language: "en", bytes: expect.any(Number) });
    expect((await handler(transcriptionRequest({ seconds: 1 }))).status).toBe(503);
    expect(model.calls).toHaveLength(1);
  });

  it("masks a provider key the provider echoes before the span and the log see it", async () => {
    const key = "gsk_0123456789abcdefghijklmnopqrstuv";
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const ended: unknown[] = [];
    const handler = createTranscriptionHandler({
      env: { GROQ_API_KEY: key },
      model: mockTranscriptionModel([{ error: `Invalid API key: ${key}` }]),
      observability: {
        voiceSpan: async (_info, fn) => {
          try {
            return await fn();
          } catch (err) {
            ended.push(err);
            throw err;
          }
        },
        flush: async () => {},
      },
    });
    expect((await handler(transcriptionRequest())).status).toBe(502);
    expect(String((ended[0] as Error).message)).not.toContain(key);
    expect(String((ended[0] as Error).message)).toContain("[REDACTED]");
    expect(String(error.mock.calls[0]?.[0])).not.toContain(key);
  });

  it("throws at start on a malformed model id", () => {
    expect(() => createTranscriptionHandler({ model: "no-provider" as never, env: {} })).toThrow();
  });
});

describe("readWavHeader", () => {
  it("reads a PCM WAV's format and duration", () => {
    expect(readWavHeader(wavPhrase(1.5, 16_000))).toEqual({ sampleRate: 16_000, channels: 1, bitsPerSample: 16, durationMs: 1500 });
  });

  it("answers null for anything else", () => {
    expect(readWavHeader(new Uint8Array(10))).toBeNull();
    expect(readWavHeader(new TextEncoder().encode("RIFF....WAVEjunk"))).toBeNull();
  });
});
