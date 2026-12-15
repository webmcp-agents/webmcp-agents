/**
 * The cascade engine on its own (9.3, 9.4, 9.5; R-VOICE-2, R-VOICE-5, R-VOICE-6, R-VOICE-7): `mockTranscriber` and
 * `mockSpeaker` for the ears and the mouth, and a hand-made `VoiceContext` whose `send` streams scripted replies. No
 * microphone, no audio, no model, no network. The same engine over the chat's real session is
 * `cascade.chat.browser.test.tsx`.
 */
import type { Translate } from "../../src/chat";
import type { VoiceContext, VoiceReply, VoiceReplyEnd, VoiceToolEvent } from "../../src";
import { mockSpeaker, mockTranscriber } from "../../src/testing";
import { describe, expect, it } from "vitest";
import { createAsyncQueue } from "../../src/voice/audio/queue";
import { createCascadeVoice } from "../../src/voice/cascade";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 2000, what = "condition"): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${what}`);
    await sleep(5);
  }
}

/** One scripted reply: its deltas, a pause between them, and a hook before each (to hold it, or to check something). */
interface ReplyScript {
  deltas: string[];
  delayMs?: number;
  before?: (index: number) => Promise<void> | void;
  /** How the reply ends when nobody interrupts it (default `stop`): `aborted` is the chat's Stop or a restore. */
  end?: VoiceReplyEnd;
}

/** A `VoiceContext` whose turns play `replies` in order; what it was sent and every interrupt are recorded. */
function fakeContext(replies: ReplyScript[], translateKey?: (key: string, values?: Record<string, unknown>) => string) {
  const sent: string[] = [];
  const interrupts: string[] = [];
  const ends: VoiceReplyEnd[] = [];
  const toolListeners = new Set<(e: VoiceToolEvent) => void>();
  const translate = Object.assign((key: string, values?: Record<string, unknown>) => translateKey?.(key, values) ?? "", {
    locale: "en",
    messages: {},
    format: { number: String, percent: String, bytes: String },
  }) as unknown as Translate;

  const send = (text: string): VoiceReply => {
    sent.push(text);
    const script = replies.shift() ?? { deltas: [] };
    let interrupted = false;
    let resolve!: (end: VoiceReplyEnd) => void;
    const done = new Promise<VoiceReplyEnd>((r) => {
      resolve = r;
    });
    const words = createAsyncQueue<string>();
    void (async () => {
      for (const [i, delta] of script.deltas.entries()) {
        await script.before?.(i);
        if (interrupted) break;
        await sleep(script.delayMs ?? 5);
        if (interrupted) break;
        words.push(delta);
      }
      words.end();
      const end: VoiceReplyEnd = interrupted ? { reason: "interrupted" } : (script.end ?? { reason: "stop" });
      ends.push(end);
      resolve(end);
    })();
    return {
      text: words,
      done,
      interrupt() {
        if (interrupted) return;
        interrupted = true;
        interrupts.push(text);
        words.end();
      },
    };
  };

  const context: VoiceContext = {
    language: "en",
    tools: [],
    onToolsChange: () => () => {},
    messages: [],
    callTool: async () => ({ content: [{ type: "text", text: "unused" }] }),
    onToolEvent(listener) {
      toolListeners.add(listener);
      return () => toolListeners.delete(listener);
    },
    send,
    transcript: { user() {}, agent() {}, endReply() {} },
    translate,
  };
  return {
    context,
    sent,
    interrupts,
    ends,
    emit: (event: VoiceToolEvent) => {
      for (const listener of [...toolListeners]) listener(event);
    },
  };
}

/** A transcriber whose microphone gives the frames a test pushes (the mock's own microphone is silent). */
function loudTranscriber() {
  const transcriber = mockTranscriber([]);
  const frames = createAsyncQueue<Float32Array>();
  let stops = 0;
  Object.defineProperty(transcriber, "openMicrophone", {
    value: async () => ({ frames, level: () => 0.4, stop: () => (stops++, frames.end()) }),
  });
  const tone = (amplitude: number): Float32Array => Float32Array.from({ length: 512 }, (_, i) => amplitude * Math.sin(i / 3));
  return {
    transcriber,
    /** Push `ms` of a loud tone (speech to the energy detector), one 32 ms frame every 32 ms of real time. */
    async speak(ms: number) {
      for (let t = 0; t < ms; t += 32) {
        frames.push(tone(0.5));
        await sleep(32);
      }
    },
    /** Push `ms` of silence. */
    async quiet(ms: number) {
      for (let t = 0; t < ms; t += 32) {
        frames.push(new Float32Array(512));
        await sleep(32);
      }
    },
    get stops() {
      return stops;
    },
  };
}

describe("createCascadeVoice", () => {
  it("sends a finished phrase as the person's message and speaks the reply's first sentence while the rest still streams", async () => {
    const transcriber = mockTranscriber(["what is in my cart"]);
    const speaker = mockSpeaker();
    let spokenBeforeEnd = false;
    const { context, sent } = fakeContext([
      {
        deltas: ["You have ", "two mugs. ", "They ship ", "tomorrow. ", "Anything else?"],
        before: async (i) => {
          // before the reply's last piece arrives, its first sentence is already being spoken
          if (i === 4) {
            await until(() => (speaker.speeches[0]?.sentences.length ?? 0) >= 1, 2000, "the first sentence");
            spokenBeforeEnd = true;
          }
        },
      },
    ]);
    const voice = createCascadeVoice({ transcriber, speaker });
    const session = voice.start(context);
    await until(() => speaker.speeches[0]?.sentences.length === 3, 3000, "all three sentences");
    expect(sent).toEqual(["what is in my cart"]);
    expect(spokenBeforeEnd).toBe(true);
    expect(speaker.speeches[0]!.sentences).toEqual(["You have two mugs.", "They ship tomorrow.", "Anything else?"]);
    expect(speaker.speeches[0]!.language).toBe("en");
    await until(() => session.snapshot().state === "listening", 2000, "listening again");
    session.end();
  });

  it("goes listening → thinking → speaking → listening for a turn", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 30 });
    const { context } = fakeContext([{ deltas: ["Hello there."], delayMs: 40 }]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    const states: string[] = [session.snapshot().state];
    session.subscribe(() => {
      const state = session.snapshot().state;
      if (states.at(-1) !== state) states.push(state);
    });
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("hi");
    await until(() => states.includes("speaking") && session.snapshot().state === "listening", 2000, "a whole turn");
    expect(states).toEqual(["connecting", "listening", "thinking", "speaking", "listening"]);
    session.end();
  });

  it("starts nothing on silence or a blank phrase", async () => {
    const transcriber = mockTranscriber([]);
    const { context, sent } = fakeContext([]);
    const session = createCascadeVoice({ transcriber, speaker: mockSpeaker() }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say({ final: "   " }, { partials: [" "], final: "" });
    await sleep(80);
    expect(sent).toEqual([]);
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("stops at once when the person talks over it: the unspoken sentences never play, and it listens", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 60 });
    const { context, sent, interrupts } = fakeContext([
      { deltas: ["First sentence here. ", "Second one now. ", "Third never heard."], delayMs: 50 },
      { deltas: ["Okay."] },
    ]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("tell me three things");
    await until(() => session.snapshot().state === "speaking", 2000, "speaking");
    // the person starts talking: a partial transcript while the agent speaks
    transcriber.say({ partials: ["wait"], final: "wait a second" });
    await until(() => interrupts.length === 1, 1000, "the interrupt");
    expect(interrupts).toEqual(["tell me three things"]);
    const playback = speaker.playbacks[0]!;
    expect(playback.stops).toBeGreaterThanOrEqual(1);
    await until(() => sent.length === 2, 1000, "the new phrase");
    expect(sent[1]).toBe("wait a second");
    await until(() => session.snapshot().state === "listening", 2000, "listening again");
    const spoken = playback.played.map((c) => c.text);
    expect(spoken).not.toContain("Third never heard.");
    expect(speaker.speeches[0]!.interrupted || !speaker.speeches[0]!.sentences.includes("Third never heard.")).toBe(true);
    session.end();
  });

  it("treats speech its detector hears during playback as a barge-in, and ignores a short noise", async () => {
    const mic = loudTranscriber();
    // long enough to still be speaking after the click, its 600 ms of quiet and the person's first 120 ms of speech
    const speaker = mockSpeaker({ sentenceMs: 1000 });
    const { context, interrupts } = fakeContext([{ deltas: ["A long sentence that is still playing. ", "And another."] }]);
    const session = createCascadeVoice({ transcriber: mic.transcriber, speaker, bargeInMs: 120 }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    mic.transcriber.say("talk to me");
    await until(() => session.snapshot().state === "speaking", 2000, "speaking");
    // a click: shorter than bargeInMs, then quiet
    await mic.speak(64);
    await mic.quiet(600);
    expect(interrupts).toEqual([]);
    expect(session.snapshot().state).toBe("speaking");
    // the person talks
    await mic.speak(320);
    await until(() => interrupts.length === 1, 1000, "the barge-in");
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("says once that a gated tool needs a click, in the chat's words, and nothing it hears confirms it", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker();
    let parked!: () => void;
    const hold = new Promise<void>((r) => {
      parked = r;
    });
    const { context, sent, emit } = fakeContext(
      [
        // the run is waiting on the tool: its words stop until the tool answers
        { deltas: ["Placing it now. ", "Done."], before: (i) => (i === 1 ? hold : undefined) },
        { deltas: ["You need to click Confirm."] },
      ],
      (key, values) => (key === "voice.mode.needsClick" ? `${values?.tool} needs your click.` : ""),
    );
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("place the order");
    await until(() => sent.length === 1, 1000, "the turn");
    const park: VoiceToolEvent = {
      type: "park",
      id: "c1",
      name: "place_order",
      prompt: 'Click "Place order" to confirm',
      confirmable: true,
    };
    emit(park);
    emit(park); // the same park again (a re-render): said once
    emit({ type: "park", id: "c2", name: "pay_later", prompt: "Waiting for you", confirmable: false }); // not a gate: not said
    await until(() => speaker.speeches.some((s) => s.sentences.includes("place order needs your click.")), 2000, "the line");
    transcriber.say("yes, confirm");
    await until(() => sent.length === 2, 1000, "the second turn");
    // the words went to the conversation as a message; the engine has no way to confirm, and did not
    expect(sent).toEqual(["place the order", "yes, confirm"]);
    const lines = speaker.speeches.flatMap((s) => s.sentences).filter((s) => s.includes("needs your click"));
    expect(lines).toEqual(["place order needs your click."]);
    parked();
    session.end();
  });

  it("falls back to English for the needs-a-click line when the catalog has no such key", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker();
    const { context, emit } = fakeContext([]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    emit({ type: "park", id: "c1", name: "place_order", prompt: "", confirmable: true });
    // the mock fills `text` as playback reads the line
    await until(() => (speaker.speeches[0]?.text ?? "") !== "", 1000, "the line");
    expect(speaker.speeches[0]!.text).toMatch(/^place order is waiting for you\. Click Confirm/);
    session.end();
  });

  it("hears nothing while muted and stays open", async () => {
    const transcriber = mockTranscriber([]);
    const { context, sent } = fakeContext([{ deltas: ["Hi."] }]);
    const session = createCascadeVoice({ transcriber, speaker: mockSpeaker() }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    session.mute();
    expect(session.snapshot().muted).toBe(true);
    expect(session.level()).toBe(0);
    transcriber.say("secret words");
    await sleep(60);
    expect(sent).toEqual([]);
    expect(session.snapshot().state).toBe("listening");
    session.mute(false);
    transcriber.say("hello");
    await until(() => sent.length === 1, 1000, "heard after unmuting");
    expect(sent).toEqual(["hello"]);
    session.end();
  });

  it("releases the microphone and stops playback on end, and cuts the reply under way", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 200 });
    const { context, interrupts } = fakeContext([{ deltas: ["A reply that is playing.", " More."], delayMs: 30 }]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    await until(() => transcriber.microphoneOpen, 1000, "the microphone");
    transcriber.say("go");
    await until(() => session.snapshot().state === "speaking", 2000, "speaking");
    session.end();
    expect(await session.ended).toEqual({ reason: "user" });
    expect(session.snapshot()).toMatchObject({ state: "ended", end: { reason: "user" } });
    expect(transcriber.microphoneOpen).toBe(false);
    expect(speaker.playbacks[0]!.closed).toBe(true);
    expect(interrupts).toEqual(["go"]);
    expect(transcriber.listens[0]!.signal.aborted).toBe(true);
    // ending again changes nothing
    session.end("closed");
    expect((await session.ended).reason).toBe("user");
  });

  it("ends after the idle limit with nobody speaking", async () => {
    const transcriber = mockTranscriber([]);
    const { context } = fakeContext([]);
    const session = createCascadeVoice({ transcriber, speaker: mockSpeaker(), idleMs: 80 }).start(context);
    expect(await session.ended).toEqual({ reason: "idle" });
    expect(transcriber.microphoneOpen).toBe(false);
  });

  it("ends at the maximum length after the reply under way", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 20 });
    const { context, ends } = fakeContext([{ deltas: ["One. ", "Two. ", "Three."], delayMs: 60 }]);
    const session = createCascadeVoice({ transcriber, speaker, maxDurationMs: 100 }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("count");
    const end = await session.ended;
    expect(end).toEqual({ reason: "max-duration" });
    // the reply was not cut: it finished first
    expect(ends).toEqual([{ reason: "stop" }]);
    expect(speaker.speeches[0]!.sentences).toEqual(["One.", "Two.", "Three."]);
  });

  it("asks once for everything both pieces download: status sums them, downloads() lists them, prepare fetches both", async () => {
    const transcriber = mockTranscriber([], {
      id: "local-transcriber",
      label: "Whisper base",
      status: { state: "needs-download", bytes: 77_000_000 },
    });
    const speaker = mockSpeaker({ id: "local-speaker", label: "Supertonic 3", status: { state: "needs-download", bytes: 398_000_000 } });
    const voice = createCascadeVoice({ transcriber, speaker });
    expect(voice.status!()).toEqual({ state: "needs-download", bytes: 475_000_000 });
    expect(voice.status!()).toBe(voice.status!()); // the same object until something changes
    expect(voice.downloads().map((d) => [d.label, d.bytes])).toEqual([
      ["Whisper base", 77_000_000],
      ["Supertonic 3", 398_000_000],
    ]);
    const changes: string[] = [];
    const off = voice.subscribe!(() => changes.push(voice.status!().state));
    await voice.prepare!();
    off();
    expect(transcriber.prepares).toBe(1);
    expect(speaker.prepares).toBe(1);
    expect(voice.status!()).toEqual({ state: "ready" });
    expect(voice.downloads()).toEqual([]);
    expect(changes).toContain("downloading");
    voice.setLanguage!("ar");
    expect(transcriber.language).toBe("ar");
    expect(speaker.language).toBe("ar");
  });

  it("reports a piece that cannot run here as unavailable, with its reason and code", () => {
    const transcriber = mockTranscriber([], {
      status: { state: "unavailable", reason: "No Arabic model.", code: "voice_language_unsupported" },
    });
    const voice = createCascadeVoice({ transcriber, speaker: mockSpeaker() });
    expect(voice.status!()).toEqual({ state: "unavailable", reason: "No Arabic model.", code: "voice_language_unsupported" });
  });

  it("ends with the microphone's code when it cannot open, and releases what it opened", async () => {
    const transcriber = mockTranscriber([]);
    Object.defineProperty(transcriber, "openMicrophone", {
      value: () => Promise.reject(Object.assign(new Error("Permission denied"), { name: "NotAllowedError", code: "microphone_blocked" })),
    });
    const speaker = mockSpeaker();
    const { context, sent } = fakeContext([]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    expect(session.snapshot().state).toBe("connecting");
    const end = await session.ended;
    expect(end).toMatchObject({ reason: "error", code: "microphone_blocked" });
    expect(speaker.playbacks[0]!.closed).toBe(true);
    expect(sent).toEqual([]);
  });

  // ---------- review fixes ----------

  it("cuts a reply the run already finished when the person talks over its playback (the reply is told: interrupt)", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 300 });
    const { context, interrupts, ends } = fakeContext([
      { deltas: ["One long sentence. ", "Another long sentence."], delayMs: 1 },
      { deltas: ["Okay."] },
    ]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("talk");
    // the model is faster than the voice: the run is over while the first sentence still plays
    await until(() => ends.length === 1 && session.snapshot().state === "speaking", 2000, "a finished run still speaking");
    transcriber.say({ partials: ["hold on"], final: "hold on" });
    await until(() => interrupts.length === 1, 1000, "the cut");
    expect(interrupts).toEqual(["talk"]);
    session.end();
  });

  it("stops speaking at once when the run is stopped, and never says the half-written last words", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 400 });
    const { context } = fakeContext([{ deltas: ["It is ready. ", "It ships tom"], delayMs: 5, end: { reason: "aborted" } }]);
    const session = createCascadeVoice({ transcriber, speaker }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("status");
    await until(() => speaker.playbacks[0]!.stops >= 1, 2000, "playback stopped");
    await until(() => session.snapshot().state === "listening", 2000, "listening again");
    const said = speaker.speeches.flatMap((s) => s.sentences);
    expect(said).not.toContain("It ships tom");
    session.end();
  });

  it("does not take a final phrase heard while it speaks as a turn when barge-in is off, nor its own words coming back", async () => {
    const transcriber = mockTranscriber([], { partials: false });
    const speaker = mockSpeaker({ sentenceMs: 400 });
    const { context, sent, interrupts } = fakeContext([{ deltas: ["Your blue mug is in the cart. ", "Anything else?"] }]);
    const session = createCascadeVoice({ transcriber, speaker, bargeIn: false }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    transcriber.say("add the blue mug");
    await until(() => session.snapshot().state === "speaking", 2000, "speaking");
    transcriber.say("something else entirely");
    await sleep(80);
    expect(sent).toEqual(["add the blue mug"]);
    expect(interrupts).toEqual([]);
    session.end();

    // barge-in on: the agent's own sentence heard back is not the person, and a final with no speech heard is not either
    const t2 = mockTranscriber([], { partials: false });
    const s2 = mockSpeaker({ sentenceMs: 400 });
    const c2 = fakeContext([{ deltas: ["Your blue mug is in the cart. ", "Anything else?"] }]);
    const second = createCascadeVoice({ transcriber: t2, speaker: s2 }).start(c2.context);
    await until(() => second.snapshot().state === "listening", 1000, "listening");
    t2.say("add the blue mug");
    await until(() => second.snapshot().state === "speaking", 2000, "speaking");
    t2.say("your blue mug is in the cart");
    t2.say("a cough heard as words");
    await sleep(80);
    expect(c2.sent).toEqual(["add the blue mug"]);
    expect(c2.interrupts).toEqual([]);
    second.end();
  });

  it("asks nothing for a model already on the device: it is not listed, not counted, and models() says cached", () => {
    const transcriber = mockTranscriber([], {
      id: "local-transcriber",
      label: "Whisper base",
      status: { state: "needs-download", bytes: 77_000_000 },
      models: [{ id: "whisper-base", label: "Whisper base", brief: "", bytes: 77_000_000, cached: true, selected: true }],
    });
    const speaker = mockSpeaker({ id: "local-speaker", label: "Supertonic 3", status: { state: "needs-download", bytes: 398_000_000 } });
    const voice = createCascadeVoice({ transcriber, speaker });
    expect(voice.status!()).toEqual({ state: "needs-download", bytes: 398_000_000 });
    expect(voice.downloads().map((d) => d.label)).toEqual(["Supertonic 3"]);
    expect(voice.models!()).toMatchObject([{ selected: true, cached: false, bytes: 398_000_000 }]);

    // both on the device: still to load, but nothing to ask
    const cachedSpeaker = mockSpeaker({
      status: { state: "needs-download", bytes: 398_000_000 },
      models: [{ id: "supertonic", label: "Supertonic 3", brief: "", cached: true, selected: true }],
    });
    const both = createCascadeVoice({ transcriber, speaker: cachedSpeaker });
    expect(both.status!()).toEqual({ state: "needs-download" });
    expect(both.downloads()).toEqual([]);
    expect(both.models!()).toMatchObject([{ selected: true, cached: true }]);
  });

  it("releases the barge-in model it built when the session ends, and runs on when building it fails", async () => {
    let disposed = 0;
    const transcriber = mockTranscriber([]);
    const { context } = fakeContext([]);
    const session = createCascadeVoice({
      transcriber,
      speaker: mockSpeaker(),
      vad: async () => ({ frameSize: 512, score: () => 0, reset() {}, dispose: () => void disposed++ }),
    }).start(context);
    await until(() => session.snapshot().state === "listening", 1000, "listening");
    await sleep(20);
    session.end();
    await session.ended;
    expect(disposed).toBe(1);

    const mic = loudTranscriber();
    const failing = fakeContext([{ deltas: ["Hi."] }]);
    const second = createCascadeVoice({
      transcriber: mic.transcriber,
      speaker: mockSpeaker(),
      vad: () => Promise.reject(new Error("no model")),
    }).start(failing.context);
    await until(() => second.snapshot().state === "listening", 1000, "listening");
    await mic.speak(96);
    mic.transcriber.say("hello");
    await until(() => failing.sent.length === 1, 1000, "a turn without a detector");
    second.end();
    expect((await second.ended).reason).toBe("user");
  });

  it("needs a transcriber and a speaker", () => {
    expect(() => createCascadeVoice({ transcriber: undefined as never, speaker: mockSpeaker() })).toThrow(TypeError);
  });
});
