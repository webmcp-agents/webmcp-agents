import { describe, expect, expectTypeOf, test } from "vitest";
import type {
  AdapterStatus,
  ModelChoice,
  Speaker,
  SpeechChunk,
  Transcriber,
  TranscriptChunk,
  VoiceContext,
  VoiceEngine,
  VoiceEnd,
  VoiceSession,
  VoiceSessionSnapshot,
} from "../src/index";

// The smallest objects that satisfy each contract: everything but the one method (and the id) is optional, so a new
// model or provider is one factory (D27).

async function* none<T>(): AsyncIterable<T> {}

describe("voice contracts", () => {
  test("a minimal transcriber, speaker and engine type-check", async () => {
    const transcriber: Transcriber = { id: "t", languages: "any", listen: () => none<TranscriptChunk>() };
    const speaker: Speaker = { id: "s", languages: ["en"], speak: () => none<SpeechChunk>() };
    const snapshot: VoiceSessionSnapshot = { state: "ended", muted: false, end: { reason: "user" } };
    const session: VoiceSession = {
      snapshot: () => snapshot,
      subscribe: () => () => {},
      level: () => 0,
      mute: () => {},
      end: () => {},
      ended: Promise.resolve<VoiceEnd>({ reason: "user" }),
    };
    const engine: VoiceEngine = { id: "e", start: (_context: VoiceContext) => session };

    expect(transcriber.id).toBe("t");
    expect(speaker.languages).toEqual(["en"]);
    expect(engine.id).toBe("e");
    expect(await session.ended).toEqual({ reason: "user" });
  });

  test("speech reuses the adapter's status and model choice", () => {
    expectTypeOf<ReturnType<NonNullable<Transcriber["status"]>>>().toEqualTypeOf<AdapterStatus>();
    expectTypeOf<ReturnType<NonNullable<Speaker["models"]>>>().toEqualTypeOf<readonly ModelChoice[]>();
    expectTypeOf<ReturnType<NonNullable<VoiceEngine["downloads"]>>>().toEqualTypeOf<readonly ModelChoice[]>();
  });

  test("the session's methods carry what the chat needs", () => {
    expectTypeOf<VoiceSession["end"]>().parameter(0).toEqualTypeOf<"user" | "closed" | undefined>();
    expectTypeOf<VoiceSessionSnapshot["state"]>().toEqualTypeOf<"connecting" | "listening" | "thinking" | "speaking" | "ended">();
    expectTypeOf<VoiceContext["callTool"]>().returns.resolves.toHaveProperty("content");
    expectTypeOf<ReturnType<VoiceContext["send"]>["done"]>().resolves.toHaveProperty("reason");
  });
});
