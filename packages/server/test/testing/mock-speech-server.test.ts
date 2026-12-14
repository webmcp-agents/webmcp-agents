import { describe, expect, it } from "vitest";
import {
  mockSpeechModel,
  mockSpeechServer,
  mockTranscriptionModel,
  speechRequest,
  transcriptionRequest,
  wavPhrase,
} from "../../src/testing/mock-speech-server";

describe("mockSpeechServer", () => {
  it("answers each phrase from the script, the last repeating", async () => {
    const server = mockSpeechServer({ transcripts: ["one", "two"] });
    const texts: unknown[] = [];
    for (let i = 0; i < 3; i++)
      texts.push(
        (
          await (
            await server.fetch("/api/agents/transcribe", { method: "POST", headers: { "content-type": "audio/wav" }, body: wavPhrase(0.5) })
          ).json()
        ).text,
      );
    expect(texts).toEqual(["one", "two", "two"]);
    expect(server.transcriptionModel.calls).toHaveLength(3);
  });

  it("records sizes and headers, never the audio", async () => {
    const server = mockSpeechServer();
    await server.fetch(transcriptionRequest({ seconds: 1, language: "ar" }));
    const [request] = server.requests;
    expect(request).toMatchObject({ method: "POST", status: 200, bytes: 44 + 32_000 });
    expect(request?.headers["x-web-agents-language"]).toBe("ar");
    expect(JSON.stringify(server.requests)).not.toContain("RIFF");
  });

  it("answers 404 off its route and applies the handler's limits", async () => {
    const server = mockSpeechServer({ transcription: { maxDurationMs: 500 } });
    expect((await server.fetch("/api/other")).status).toBe(404);
    const res = await server.fetch(transcriptionRequest({ seconds: 1 }));
    expect(res.status).toBe(413);
  });

  it("holds a response until released (a slow provider)", async () => {
    const server = mockSpeechServer({ transcripts: ["late"] });
    const hold = server.hold();
    let done = false;
    const pending = server.fetch(transcriptionRequest()).then((r) => {
      done = true;
      return r.json();
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    hold.release();
    expect(await pending).toMatchObject({ text: "late" });
  });
});

describe("mockTranscriptionModel", () => {
  it("throws a scripted provider failure with its request id", async () => {
    const model = mockTranscriptionModel([{ error: "overloaded", requestId: "req_1" }]);
    const generate = (model as unknown as { doGenerate(o: unknown): Promise<unknown> }).doGenerate;
    await expect(generate({ audio: new Uint8Array(4), mediaType: "audio/wav" })).rejects.toMatchObject({
      message: "overloaded",
      responseHeaders: { "x-request-id": "req_1" },
    });
  });
});

describe("mockSpeechServer: the speech route", () => {
  it("answers one sentence's audio and records what the model was asked to say", async () => {
    const server = mockSpeechServer();
    const res = await server.fetch(speechRequest({ text: "Your order is placed.", language: "es" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("audio/wav");
    expect(server.speechModel.calls).toEqual([expect.objectContaining({ text: "Your order is placed.", language: "es" })]);
    expect(server.requests[0]).toMatchObject({ method: "POST", status: 200 });
  });

  it("applies the speech handler's limits before the model is called", async () => {
    const server = mockSpeechServer({ speechOptions: { maxChars: 5 } });
    expect((await server.fetch(speechRequest({ text: "Far too long." }))).status).toBe(413);
    expect(server.speechModel.calls).toHaveLength(0);
  });
});

describe("mockSpeechModel", () => {
  it("throws a scripted provider failure with its status and request id", async () => {
    const model = mockSpeechModel([{ error: "Rate limit reached", status: 429, requestId: "req_2" }]);
    const generate = (model as unknown as { doGenerate(o: unknown): Promise<unknown> }).doGenerate;
    await expect(generate({ text: "Hi." })).rejects.toMatchObject({
      message: "Rate limit reached",
      statusCode: 429,
      responseHeaders: { "x-request-id": "req_2" },
    });
  });
});
