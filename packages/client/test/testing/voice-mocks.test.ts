import type { ToolOutput, VoiceContext, VoiceReplyEnd, VoiceToolEvent } from "../../src";
import type { Translate } from "../../src/chat";
import { describe, expect, test, vi } from "vitest";
import { mockSpeaker, mockTranscriber, mockVoice } from "../../src/testing";

const ok = (text: string): ToolOutput => ({ content: [{ type: "text", text }] });

/** Reads `listen` until its first final chunk, then stops it. */
async function dictate(transcriber: ReturnType<typeof mockTranscriber>, language = "en") {
  const controller = new AbortController();
  const mic = await transcriber.openMicrophone!({ signal: controller.signal });
  const chunks: { text: string; final: boolean }[] = [];
  for await (const chunk of transcriber.listen({ audio: mic.frames, language, signal: controller.signal })) {
    chunks.push(chunk);
    if (chunk.final) controller.abort();
  }
  return { chunks, mic };
}

/** A `VoiceContext` that records what a session writes, and answers tool calls with `ok`. */
function fakeContext(overrides: Partial<VoiceContext> = {}) {
  const writes: string[] = [];
  const toolListeners = new Set<(event: VoiceToolEvent) => void>();
  const callTool = vi.fn(async ({ name }: { name: string }) => {
    for (const listener of toolListeners) listener({ type: "start", id: "c1", name });
    const output = ok(`ran ${name}`);
    for (const listener of toolListeners) listener({ type: "done", id: "c1", name, output });
    return output;
  });
  const context: VoiceContext = {
    language: "en",
    tools: [{ name: "add_to_cart", description: "Adds a product to the cart.", inputSchema: {} }],
    onToolsChange: () => () => {},
    messages: [],
    callTool,
    onToolEvent(listener) {
      toolListeners.add(listener);
      return () => toolListeners.delete(listener);
    },
    send: () => {
      throw new Error("not a cascade");
    },
    transcript: {
      user: (text, options) => writes.push(`user${options?.final ? "" : "~"}: ${text}`),
      agent: (delta) => writes.push(`agent: ${delta}`),
      endReply: (options) => writes.push(`end${options?.interrupted ? " (interrupted)" : ""}`),
    },
    translate: Object.assign(() => "", { locale: "en" }) as unknown as Translate,
    ...overrides,
  };
  return { context, writes, callTool };
}

describe("mockTranscriber", () => {
  test("dictation: partial text word by word, then the final text, and no real microphone", async () => {
    const transcriber = mockTranscriber(["add two mugs"]);
    const { chunks, mic } = await dictate(transcriber);
    expect(chunks).toEqual([
      { text: "add", final: false },
      { text: "add two", final: false },
      { text: "add two mugs", final: true },
    ]);
    expect(transcriber.microphoneOpens).toBe(1);
    expect(transcriber.listens[0]).toMatchObject({ language: "en", chunks });
    expect(mic.level()).toBe(0);
    expect(transcriber.microphoneOpen).toBe(false);
  });

  test("exact chunks, and phrases queued while it listens", async () => {
    const transcriber = mockTranscriber([{ partials: ["check my"], final: "Check my order." }]);
    expect((await dictate(transcriber)).chunks).toEqual([
      { text: "check my", final: false },
      { text: "Check my order.", final: true },
    ]);
    transcriber.say("hello");
    expect((await dictate(transcriber)).chunks.at(-1)).toEqual({ text: "hello", final: true });
  });

  test("a status change: needs-download, then prepare() reports progress up to ready", async () => {
    const transcriber = mockTranscriber([], { status: { state: "needs-download", bytes: 77_000_000 }, download: [0.25, 0.75] });
    const seen: string[] = [];
    transcriber.subscribe!(() => seen.push(transcriber.status!().state));
    expect(transcriber.status!()).toEqual({ state: "needs-download", bytes: 77_000_000 });
    await transcriber.prepare!();
    expect(transcriber.statuses.slice(1)).toEqual([
      { state: "downloading", progress: 0.25 },
      { state: "downloading", progress: 0.75 },
      { state: "loading" },
      { state: "ready" },
    ]);
    expect(seen).toEqual(["downloading", "downloading", "loading", "ready"]);
    transcriber.setStatus({ state: "unavailable", reason: "No Arabic here.", code: "unknown" });
    expect(transcriber.status!().state).toBe("unavailable");
  });

  test("a cancelled download returns to where it was", async () => {
    const transcriber = mockTranscriber([], { status: { state: "needs-download" }, stepMs: 50 });
    const controller = new AbortController();
    const done = transcriber.prepare!(controller.signal);
    controller.abort();
    await expect(done).rejects.toMatchObject({ name: "AbortError" });
    expect(transcriber.status!()).toEqual({ state: "needs-download" });
  });
});

describe("mockSpeaker", () => {
  test("recorded speech: the text it was asked to say, sentence by sentence", async () => {
    const speaker = mockSpeaker();
    const chunks = [];
    for await (const chunk of speaker.speak({
      text: "Your order is placed. Thanks!",
      language: "en",
      signal: new AbortController().signal,
    }))
      chunks.push(chunk);
    expect(chunks.map((c) => c.text)).toEqual(["Your order is placed.", "Thanks!"]);
    expect(chunks[0]!.sampleRate).toBe(24_000);
    expect(speaker.spoken).toEqual(["Your order is placed. Thanks!"]);
    expect(speaker.speeches[0]).toMatchObject({ language: "en", interrupted: false });
  });

  test("sentences that stream in, and a playback that needs no audio context", async () => {
    const speaker = mockSpeaker();
    async function* reply() {
      yield "First.";
      yield "Second.";
    }
    const playback = speaker.createPlayback!();
    await playback.play(speaker.speak({ text: reply(), language: "es", signal: new AbortController().signal }));
    expect(speaker.playbacks[0]!.played.map((c) => c.text)).toEqual(["First.", "Second."]);
    expect(speaker.spoken).toEqual(["First. Second."]);
    expect(playback.playing()).toBe(false);
  });

  test("stopping mid-speech abandons the rest", async () => {
    // A long step and an abort right after the first sentence: no fixed sleep for a slow runner to lose the race on
    const speaker = mockSpeaker({ stepMs: 200 });
    const controller = new AbortController();
    const playback = speaker.createPlayback!();
    const done = playback.play(speaker.speak({ text: "One. Two. Three.", language: "en", signal: controller.signal }), controller.signal);
    while (!speaker.speeches[0]?.sentences.length) await new Promise((resolve) => setTimeout(resolve, 5));
    controller.abort();
    await done;
    expect(speaker.speeches[0]!.interrupted).toBe(true);
    expect(speaker.speeches[0]!.sentences.length).toBeLessThan(3);
  });
});

describe("mockVoice", () => {
  test("a hosted turn: the person's words, a page tool through the chat, the reply", async () => {
    const voice = mockVoice([{ say: "add the blue mug" }, { tool: "add_to_cart", input: { sku: "mug-blue" } }, { reply: "Added it." }]);
    const { context, writes, callTool } = fakeContext();
    const session = voice.start(context);
    expect(session.snapshot()).toEqual({ state: "connecting", muted: false });
    await voice.lastSession!.played;
    expect(writes).toEqual(["user~: add the blue", "user: add the blue mug", "agent: Added ", "agent: it.", "end"]);
    expect(callTool).toHaveBeenCalledWith({ name: "add_to_cart", input: { sku: "mug-blue" } });
    expect(voice.lastSession!.toolResults).toEqual([{ name: "add_to_cart", output: ok("ran add_to_cart") }]);
    expect(voice.lastSession!.toolEvents.map((e) => e.type)).toEqual(["start", "done"]);
    expect(voice.lastSession!.states).toEqual(["connecting", "listening", "thinking", "speaking", "listening"]);
    expect(session.level()).toBe(0.5);
    session.end();
    expect(await session.ended).toEqual({ reason: "user" });
    expect(session.snapshot()).toMatchObject({ state: "ended", end: { reason: "user" } });
  });

  test("a cascade turn goes through context.send and streams the reply", async () => {
    const done: VoiceReplyEnd = { reason: "stop" };
    const send = vi.fn((_text: string) => ({
      text: (async function* () {
        yield "Two mugs ";
        yield "added.";
      })(),
      done: Promise.resolve(done),
      interrupt: vi.fn(),
    }));
    const voice = mockVoice([{ say: "add two mugs" }], { mode: "cascade" });
    const { context } = fakeContext({ send });
    voice.start(context);
    await voice.lastSession!.played;
    expect(send).toHaveBeenCalledWith("add two mugs");
    expect(voice.lastSession!.replyTexts).toEqual(["Two mugs added."]);
    expect(voice.lastSession!.replies).toEqual([done]);
  });

  test("muted, nothing is heard; a scripted end carries its reason", async () => {
    const voice = mockVoice([{ wait: 10 }, { say: "hello" }, { end: "idle" }]);
    const { context, writes } = fakeContext();
    const session = voice.start(context);
    session.mute();
    expect(session.level()).toBe(0);
    await voice.lastSession!.played;
    expect(writes).toEqual([]);
    expect(voice.lastSession!.unheard).toEqual(["hello"]);
    expect(await session.ended).toEqual({ reason: "idle" });
  });

  test("barge-in cuts the reply before it after its first word", async () => {
    const voice = mockVoice([{ reply: "This is a long answer." }, { bargeIn: true }, { reply: "Yes?" }]);
    const { context, writes } = fakeContext();
    const session = voice.start(context);
    await voice.lastSession!.played;
    expect(writes).toEqual(["agent: This ", "end (interrupted)", "agent: Yes?", "end"]);
    session.end("closed");
    expect((await session.ended).reason).toBe("closed");
  });
});
