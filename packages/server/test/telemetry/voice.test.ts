/**
 * Voice endpoints' spans (group 7, R-RED-9): one span per transcribed phrase with the model, provider, audio size and
 * duration, never the audio or any text of it.
 */
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { createWebMCPAgentServer } from "../../src";
import { mockSpeechModel, mockTranscriptionModel, speechRequest, transcriptionRequest } from "../../src/testing";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineObservability, type ObservabilityConfig } from "../../src/observability";

const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
const WORDS = "my card is 4242 4242 4242 4242";

/** The agent server's transcription route on `model`, exporting through the layer. */
const transcriber = (model: ReturnType<typeof mockTranscriptionModel>, observability: ReturnType<typeof defineObservability>) => {
  const server = createWebMCPAgentServer({ env: {}, session: false, telemetry: observability, voice: { transcription: { model } } });
  return (req: Request) => server.fetch(req);
};
/** The agent server's speech route on `model`, exporting through the layer. */
const speaker = (model: ReturnType<typeof mockSpeechModel>, observability: ReturnType<typeof defineObservability>) => {
  const server = createWebMCPAgentServer({ env: {}, session: false, telemetry: observability, voice: { speech: { model } } });
  return (req: Request) => server.fetch(req);
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** A layer exporting to memory, already built (the first request of a fresh layer only starts it). */
async function layer(env: Record<string, string> = {}, config: Omit<ObservabilityConfig, "exporters" | "env"> = {}) {
  const memory = new InMemorySpanExporter();
  const observability = defineObservability({ ...config, exporters: [memory], env });
  await observability.voiceSpan(
    { operation: "transcription", model: "warm/up", provider: "warm" },
    async () => null,
    new Request("http://localhost/api/transcribe"),
  );
  await observability.flush();
  memory.reset();
  return { memory, observability };
}

describe("voiceSpan", () => {
  test("a transcribed phrase: model, provider, bytes and duration, in the page's trace", async () => {
    const { memory, observability } = await layer();
    const handler = transcriber(mockTranscriptionModel([WORDS]), observability);
    const res = await handler(transcriptionRequest({ seconds: 2, headers: { traceparent: TRACEPARENT } }));
    expect(res.status).toBe(200);
    await observability.flush();
    const [span] = memory.getFinishedSpans();
    expect(span?.name).toBe("transcription mock/mock-transcription");
    expect(span?.spanContext().traceId).toBe("0af7651916cd43dd8448eb211c80319c");
    expect(span?.attributes).toMatchObject({
      "gen_ai.operation.name": "transcription",
      "gen_ai.request.model": "mock/mock-transcription",
      "gen_ai.provider.name": "mock",
      "webmcp.voice.audio.duration_ms": 2000,
    });
    expect(span?.attributes["webmcp.voice.audio.bytes"]).toBeGreaterThan(0);
  });

  test("never records the audio or the transcript (R-RED-9)", async () => {
    const { memory, observability } = await layer();
    const handler = transcriber(mockTranscriptionModel([WORDS]), observability);
    await handler(transcriptionRequest({ headers: { traceparent: TRACEPARENT } }));
    await observability.flush();
    const dump = JSON.stringify(memory.getFinishedSpans().map((s) => ({ attributes: s.attributes, events: s.events, name: s.name })));
    expect(dump).not.toContain("4242");
    expect(dump).not.toContain("RIFF");
  });

  test("a provider failure ends the span as an error; the endpoint still answers", async () => {
    const { memory, observability } = await layer();
    const handler = transcriber(mockTranscriptionModel([{ error: "overloaded" }]), observability);
    const res = await handler(transcriptionRequest({ headers: { traceparent: TRACEPARENT } }));
    expect(res.status).toBe(502);
    await observability.flush();
    expect(memory.getFinishedSpans()[0]?.status.code).toBe(2);
  });

  test("a provider error that echoes its key reaches the span masked (a Groq key core's redactor does not know)", async () => {
    const key = "gsk_0123456789abcdefghijklmnopqrstuv";
    const { memory, observability } = await layer({ GROQ_API_KEY: key });
    await expect(
      observability.voiceSpan(
        { operation: "transcription", model: "groq/whisper-large-v3-turbo", provider: "groq" },
        async () => {
          throw new Error(`Invalid API key: ${key}`);
        },
        new Request("http://localhost/api/transcribe", { headers: { traceparent: TRACEPARENT } }),
      ),
    ).rejects.toThrow(key); // the endpoint's own error is untouched; only what the span records is masked
    await observability.flush();
    const [span] = memory.getFinishedSpans();
    expect(span?.status.code).toBe(2);
    const dump = JSON.stringify({ status: span?.status, events: span?.events, attributes: span?.attributes });
    expect(dump).not.toContain(key);
  });

  // the layer's sampler decides, as for a chat request: a page that sends its flag unset (it records no run span)
  // still gets the server's spans in a trace of their own, so "unsampled" is the layer saying no
  test("an unsampled request records nothing and still answers", async () => {
    const { memory, observability } = await layer({}, { sampling: { type: "never" } });
    const handler = transcriber(mockTranscriptionModel(["ok"]), observability);
    const res = await handler(transcriptionRequest({ headers: { traceparent: TRACEPARENT } }));
    expect(res.status).toBe(200);
    await observability.flush();
    expect(memory.getFinishedSpans()).toHaveLength(0);
  });

  test("a spoken sentence: model, provider and character count, never the text or the audio (R-RED-9)", async () => {
    const { memory, observability } = await layer();
    const handler = speaker(mockSpeechModel(), observability);
    const sentence = "Your card ending 4242 is charged.";
    const res = await handler(speechRequest({ text: sentence, headers: { traceparent: TRACEPARENT } }));
    expect(res.status).toBe(200);
    await observability.flush();
    const [span] = memory.getFinishedSpans();
    expect(span?.name).toBe("speech mock/mock-speech");
    expect(span?.attributes).toMatchObject({
      "gen_ai.operation.name": "speech",
      "gen_ai.request.model": "mock/mock-speech",
      "gen_ai.provider.name": "mock",
      "webmcp.voice.characters": [...sentence].length,
    });
    const dump = JSON.stringify(memory.getFinishedSpans().map((s) => ({ attributes: s.attributes, events: s.events, name: s.name })));
    expect(dump).not.toContain("4242");
    expect(dump).not.toContain("charged");
    expect(dump).not.toContain("RIFF");
  });
});
