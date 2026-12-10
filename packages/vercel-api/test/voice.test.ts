import { mockSpeechModel, mockTranscriptionModel, speechRequest, transcriptionRequest } from "@webmcp-agents/testing/chat";
import { describe, expect, it, vi } from "vitest";
import { createVercelSpeechRoute, createVercelTranscriptionRoute } from "../src/index";

const URL_ = "https://demo.example/api/transcribe";
const phrase = (headers: Record<string, string> = {}, seconds = 1) =>
  transcriptionRequest({ url: URL_, seconds, headers: { origin: "https://demo.example", "x-forwarded-for": "1.2.3.4", ...headers } });

describe("createVercelTranscriptionRoute", () => {
  it("transcribes a same-origin phrase", async () => {
    const route = createVercelTranscriptionRoute({ app: "test", env: {}, model: mockTranscriptionModel(["hello"]) });
    const res = await route.POST(phrase());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "hello", durationMs: 1000 });
  });

  it("refuses a phrase from another origin before the provider is called", async () => {
    const model = mockTranscriptionModel();
    const route = createVercelTranscriptionRoute({ app: "test", env: {}, model });
    const res = await route.POST(phrase({ origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(model.calls).toHaveLength(0);
  });

  it("limits phrases per IP per minute (VOICE_RATE_LIMIT_PER_MINUTE)", async () => {
    const route = createVercelTranscriptionRoute({
      app: "rate",
      env: { VOICE_RATE_LIMIT_PER_MINUTE: "2" },
      model: mockTranscriptionModel(),
    });
    expect((await route.POST(phrase())).status).toBe(200);
    expect((await route.POST(phrase())).status).toBe(200);
    expect((await route.POST(phrase())).status).toBe(429);
    // another IP has its own bucket
    expect((await route.POST(phrase({ "x-forwarded-for": "5.6.7.8" }))).status).toBe(200);
  });

  it("stops at the global daily budget (VOICE_RATE_LIMIT_GLOBAL_DAILY)", async () => {
    const route = createVercelTranscriptionRoute({
      app: "budget",
      env: { VOICE_RATE_LIMIT_GLOBAL_DAILY: "1" },
      model: mockTranscriptionModel(),
    });
    expect((await route.POST(phrase())).status).toBe(200);
    const refused = await route.POST(phrase({ "x-forwarded-for": "9.9.9.9" }));
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({ error: "unavailable" });
  });

  it("spends the daily budget only on phrases the provider is called for", async () => {
    const route = createVercelTranscriptionRoute({
      app: "budget-refused",
      env: { VOICE_RATE_LIMIT_GLOBAL_DAILY: "1", WEB_AGENTS_TRANSCRIPTION_MAX_SECONDS: "1" },
      model: mockTranscriptionModel(),
    });
    // a same-origin script sending what the handler refuses anyway (too long, not a WAV) drains nothing
    for (let i = 0; i < 3; i++) expect((await route.POST(phrase({ "x-forwarded-for": `10.0.0.${i}` }, 2))).status).toBe(413);
    expect((await route.POST(phrase({ "content-type": "text/plain" }))).status).toBe(415);
    expect((await route.POST(phrase())).status).toBe(200);
    expect((await route.POST(phrase({ "x-forwarded-for": "9.9.9.9" }))).status).toBe(503);
  });

  it("caps a phrase's length with WEB_AGENTS_TRANSCRIPTION_MAX_SECONDS", async () => {
    const route = createVercelTranscriptionRoute({
      app: "len",
      env: { WEB_AGENTS_TRANSCRIPTION_MAX_SECONDS: "1" },
      model: mockTranscriptionModel(),
    });
    const res = await route.POST(phrase({}, 2));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "voice_too_long" });
  });

  it("answers GET with whether it is set up, naming no key (R-MODEL-19)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const route = createVercelTranscriptionRoute({ app: "get", env: {} });
    const res = await route.GET(new Request(URL_));
    const body = await res.json();
    expect(body).toMatchObject({ enabled: false });
    expect(JSON.stringify(body)).not.toMatch(/API_KEY/);
    vi.restoreAllMocks();
  });
});

const SPEECH_URL = "https://demo.example/api/speech";
const sentence = (headers: Record<string, string> = {}, text = "Your order is placed.") =>
  speechRequest({ url: SPEECH_URL, text, headers: { origin: "https://demo.example", "x-forwarded-for": "1.2.3.4", ...headers } });

describe("createVercelSpeechRoute", () => {
  it("speaks a same-origin sentence", async () => {
    const model = mockSpeechModel();
    const route = createVercelSpeechRoute({ app: "speech", env: {}, model });
    const res = await route.POST(sentence());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("audio/wav");
    expect(model.calls).toHaveLength(1);
  });

  it("refuses a sentence from another origin before the provider is called", async () => {
    const model = mockSpeechModel();
    const route = createVercelSpeechRoute({ app: "speech-origin", env: {}, model });
    expect((await route.POST(sentence({ origin: "https://evil.example" }))).status).toBe(403);
    expect(model.calls).toHaveLength(0);
  });

  it("limits sentences per IP per minute (SPEECH_RATE_LIMIT_PER_MINUTE)", async () => {
    const route = createVercelSpeechRoute({ app: "speech-rate", env: { SPEECH_RATE_LIMIT_PER_MINUTE: "1" }, model: mockSpeechModel() });
    expect((await route.POST(sentence())).status).toBe(200);
    expect((await route.POST(sentence())).status).toBe(429);
  });

  it("spends the daily budget only on sentences the provider is called for", async () => {
    const model = mockSpeechModel();
    const route = createVercelSpeechRoute({
      app: "speech-budget",
      env: { SPEECH_RATE_LIMIT_GLOBAL_DAILY: "1", WEB_AGENTS_SPEECH_MAX_CHARS: "10" },
      model,
    });
    // what the handler refuses anyway (too long, not JSON) drains nothing
    for (let i = 0; i < 3; i++) expect((await route.POST(sentence({ "x-forwarded-for": `10.0.1.${i}` }))).status).toBe(413);
    expect((await route.POST(sentence({ "content-type": "text/plain" }, "Hi."))).status).toBe(415);
    expect((await route.POST(sentence({}, "Hi."))).status).toBe(200);
    const refused = await route.POST(sentence({ "x-forwarded-for": "9.9.9.9" }, "Hi."));
    expect(refused.status).toBe(503);
    expect(model.calls).toHaveLength(1);
  });
});
