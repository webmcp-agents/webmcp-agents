import type { Experimental_RealtimeServerEvent } from "ai";
import { describe, expect, it, vi } from "vitest";
import { MicrophoneError } from "../../src/voice/audio";
import { BRIDGE_LIMITS, CALL_PAGE_TOOL, PAGE_TOOLS } from "../../src/voice/bridge";
import { confirmationLine, realtimeEngine, TRANSCRIPT_WAIT_MS } from "../../src/voice/realtime";
import { END_CALL } from "../../src/voice/bridge";
import { END_CALL_WAIT_MS, pcm16Levels, TOOL_FOLLOW_UP_MS } from "../../src/voice/realtime/realtime-voice";
import { endpointInfo, fakeModel, scriptedConnections, scriptedMicrophones, settle } from "./realtime-fakes";
import { fakeContext } from "./voice-context";

const ev = (event: Record<string, unknown>) => ({ raw: {}, ...event }) as Experimental_RealtimeServerEvent;

/** An engine on scripted pieces, and one session started on `page`. */
async function started(page = fakeContext({ tools: ["view_cart", "add_to_cart"], language: "es-ES", agentId: "shopper" }), info?: unknown) {
  const connections = scriptedConnections();
  const mics = scriptedMicrophones();
  const endpoint = endpointInfo(info);
  const voice = realtimeEngine({
    model: fakeModel(),
    fetch: endpoint.fetch,
    connection: connections.create,
    openMicrophone: mics.open,
  });
  const session = voice.start(page.context);
  await settle();
  return { voice, session, page, conn: connections.last!, connections, mic: mics.opened[0]!, mics, endpoint };
}

describe("realtimeEngine (D34, R-VOICE-4, R-VOICE-8)", () => {
  it("asks the endpoint for the credential with the agent's id and the page's tools, never instructions", async () => {
    const { session, conn, mics, endpoint } = await started();
    expect(endpoint.urls).toEqual(["/api/agents"]);
    expect(conn.options.api).toEqual({ token: "/api/agents/realtime?agent=shopper&language=es" });
    const config = conn.options.sessionConfig!;
    expect(config.instructions).toBeUndefined();
    expect(config.voice).toBeUndefined();
    expect(config.tools?.map((t) => t.name)).toEqual(["view_cart", "add_to_cart"]);
    // the language is a hint for the reply (in the URL); transcription is the server's (its model and prompt, set when
    // it minted the credential): the page's update must not replace it
    expect(config.inputAudioTranscription).toBeUndefined();
    expect(config.outputAudioTranscription).toBeUndefined();
    expect(mics.requests[0]).toMatchObject({ sampleRate: 24_000, frameSize: 960 });
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("keeps what the person said while the socket connected, and sends it once it is open", async () => {
    const connections = scriptedConnections(false);
    const mics = scriptedMicrophones();
    const voice = realtimeEngine({
      model: fakeModel(),
      fetch: endpointInfo().fetch,
      connection: connections.create,
      openMicrophone: mics.open,
    });
    const session = voice.start(fakeContext().context);
    await settle();
    const mic = mics.opened[0]!;
    const conn = connections.last!;
    for (let i = 0; i < 3; i++) mic.push(new Float32Array(960).fill(0.1 * (i + 1)));
    await settle();
    expect(conn.audio).toEqual([]);
    conn.status("connected");
    expect(conn.audio).toHaveLength(3);
    mic.push(new Float32Array(960));
    await settle();
    expect(conn.audio).toHaveLength(4);
    session.end();
  });

  it("puts the person's words before the reply that answers them; a tool call runs at once", async () => {
    const { session, conn, page } = await started();
    conn.emit(ev({ type: "speech-started" }));
    conn.emit(ev({ type: "speech-stopped" }));
    // the provider answers, and calls a tool, before it has transcribed the question
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Miro. " }));
    const call = conn.toolCall("view_cart", {});
    await call;
    // the tool did not wait for the transcript (its follow-up must not lose its slot to a new turn); the chat's
    // bridge places a late transcript before the call's card
    expect(page.calls.map((c) => c.name)).toEqual(["view_cart"]);
    expect(page.transcript).toEqual([]);
    conn.emit(ev({ type: "input-transcription-completed", itemId: "i1", transcript: "¿Qué hay en mi carrito?" }));
    expect(page.transcript.slice(0, 2)).toEqual([
      { side: "user", text: "¿Qué hay en mi carrito?", final: true },
      { side: "agent", text: "Miro. " },
    ]);
    session.end();
  });

  it("stops waiting for a transcript that does not come", async () => {
    // started on real timers (settle waits on them), then the transcript wait on fake ones
    const { session, conn, page } = await started();
    vi.useFakeTimers();
    try {
      conn.emit(ev({ type: "speech-stopped" }));
      conn.emit(ev({ type: "response-created", responseId: "r1" }));
      conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Hola." }));
      expect(page.transcript).toEqual([]);
      await vi.advanceTimersByTimeAsync(TRANSCRIPT_WAIT_MS);
      expect(page.transcript).toEqual([{ side: "agent", text: "Hola." }]);
      // none ever came: the next turn's reply does not wait at all
      conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
      conn.emit(ev({ type: "speech-stopped" }));
      conn.emit(ev({ type: "response-created", responseId: "r2" }));
      conn.emit(ev({ type: "audio-transcript-delta", responseId: "r2", itemId: "o2", delta: "Sí." }));
      expect(page.transcript.at(-1)).toEqual({ side: "agent", text: "Sí." });
      session.end();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops instructions, tools and voice from the app's own session settings", async () => {
    const connections = scriptedConnections();
    const voice = realtimeEngine({
      model: fakeModel(),
      fetch: endpointInfo().fetch,
      connection: connections.create,
      openMicrophone: scriptedMicrophones().open,
      sessionConfig: { instructions: "page text", voice: "x", turnDetection: { type: "semantic-vad" } } as never,
    });
    const session = voice.start(fakeContext().context);
    await settle();
    const config = connections.last!.options.sessionConfig!;
    expect(config.instructions).toBeUndefined();
    expect(config.voice).toBeUndefined();
    expect(config.turnDetection).toEqual({ type: "semantic-vad" });
    session.end();
  });

  it("writes both sides' words into the conversation", async () => {
    const { session, conn, page } = await started();
    conn.emit(ev({ type: "speech-started" }));
    conn.emit(ev({ type: "speech-stopped" }));
    expect(session.snapshot().state).toBe("thinking");
    conn.emit(ev({ type: "input-transcription-completed", itemId: "i1", transcript: " ¿Qué hay en mi carrito? " }));
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Dos " }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "tazas." }));
    conn.playing(true);
    expect(session.snapshot().state).toBe("speaking");
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    // the reply stays open while its audio plays
    expect(page.transcript.at(-1)).toEqual({ side: "agent", text: "tazas." });
    conn.playing(false);
    expect(page.transcript).toEqual([
      { side: "user", text: "¿Qué hay en mi carrito?", final: true },
      { side: "agent", text: "Dos " },
      { side: "agent", text: "tazas." },
      { side: "end" },
    ]);
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("gives the model a page_tools listing longer than the text cap whole, as valid JSON; other results stay capped", async () => {
    const names = Array.from({ length: BRIDGE_LIMITS.tools + 2 }, (_, i) => `a_page_tool_with_a_rather_long_name_${i}`);
    const long = "x".repeat(BRIDGE_LIMITS.text + 500);
    const page = fakeContext({ tools: names, run: () => ({ content: [{ type: "text", text: long }] }) });
    const { conn } = await started(page);
    const listed = (await conn.toolCall(PAGE_TOOLS, {}, "call_1")) as string;
    expect(listed.length).toBeGreaterThan(BRIDGE_LIMITS.text);
    const body = JSON.parse(listed) as { tools: unknown[]; omitted?: number };
    expect(body.tools).toHaveLength(BRIDGE_LIMITS.tools);
    expect(body.omitted).toBe(2);
    const result = (await conn.toolCall(names[0]!, {}, "call_2")) as string;
    expect(result.length).toBeLessThan(long.length);
    expect(result.endsWith("…(truncated)")).toBe(true);
  });

  it("runs tool calls through the chat, direct and through the bridge", async () => {
    const { session, conn, page } = await started();
    const direct = conn.toolCall("add_to_cart", { qty: 2 }, "call_1");
    expect(session.snapshot().state).toBe("thinking");
    expect(await direct).toBe('Ran add_to_cart with {"qty":2}');
    page.register("place_order");
    const listed = (await conn.toolCall(PAGE_TOOLS, {}, "call_2")) as string;
    expect(JSON.parse(listed).tools.map((t: { name: string }) => t.name)).toContain("place_order");
    expect(await conn.toolCall(CALL_PAGE_TOOL, { name: "place_order", arguments: {} }, "call_3")).toBe("Ran place_order with {}");
    expect(await conn.toolCall("gone_tool", {}, "call_4")).toMatch(/^Error \[unavailable\]/);
    expect(page.ran.map((c) => [c.id, c.name])).toEqual([
      ["call_1", "add_to_cart"],
      ["call_3", "place_order"],
    ]);
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("says a parked confirmation needs a click; nothing it hears confirms it (R-VOICE-5)", async () => {
    let release!: () => void;
    const page = fakeContext({
      tools: ["place_order"],
      run: () => new Promise((resolve) => (release = () => resolve({ content: [{ type: "text", text: "Order placed." }] }))),
    });
    const { session, conn } = await started(page);
    const call = conn.toolCall("place_order", {}, "call_9");
    await settle();
    page.emit({ type: "park", id: "call_9", name: "place_order", prompt: "Place the order for $42?", confirmable: true });
    page.emit({ type: "park", id: "call_9", name: "place_order", prompt: "Place the order for $42?", confirmable: true });
    page.emit({ type: "park", id: "someone_elses", name: "x", prompt: "Not ours", confirmable: true });
    expect(conn.said).toEqual([confirmationLine("Place the order for $42?", "en")]);
    // the person says yes: the call keeps waiting for the click
    conn.emit(ev({ type: "input-transcription-completed", itemId: "i2", transcript: "Sí, confirma" }));
    let settled = false;
    void call.then(() => (settled = true));
    await settle();
    expect(settled).toBe(false);
    release();
    expect(await call).toBe("Order placed.");
    session.end();
  });

  it("names the person's language in the confirmation line, not one the model guesses (an English page, Arabic speech)", async () => {
    const page = fakeContext({ tools: ["place_order"], run: () => new Promise(() => {}) });
    const { session, conn } = await started(page);
    conn.emit(ev({ type: "input-transcription-completed", itemId: "i1", transcript: "أكمل الطلب من فضلك" }));
    void conn.toolCall("place_order", {}, "call_ar");
    await settle();
    page.emit({ type: "park", id: "call_ar", name: "place_order", prompt: "Place the order?", confirmable: true });
    expect(conn.said).toEqual([confirmationLine("Place the order?", "ar")]);
    expect(conn.said[0]).toContain('"ar"');
    session.end();
  });

  it("waits for the reply under way before it says the confirmation line", async () => {
    const page = fakeContext({ tools: ["place_order"], run: () => new Promise(() => {}) });
    const { session, conn } = await started(page);
    void conn.toolCall("place_order", {}, "call_1");
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    page.emit({ type: "park", id: "call_1", name: "place_order", prompt: "Confirm?", confirmable: true });
    expect(conn.said).toEqual([]);
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    expect(conn.said).toEqual([confirmationLine("Confirm?", "en")]);
    session.end();
  });

  it("on barge-in, ends the reply as interrupted and drops its late words (R-VOICE-6)", async () => {
    const { session, conn, page } = await started();
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Tu carrito tiene" }));
    conn.playing(true);
    conn.emit(ev({ type: "speech-started" }));
    conn.playing(false);
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: " dos tazas" }));
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "cancelled" }));
    expect(page.transcript).toEqual([
      { side: "agent", text: "Tu carrito tiene" },
      { side: "end", interrupted: true },
    ]);
    // the response is cancelled at the provider (its late audio is dropped by the connection), once
    conn.emit(ev({ type: "speech-started" }));
    expect(conn.cancelled).toEqual(["r1"]);
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("cancels nothing when the person talks with no response open", async () => {
    const { session, conn } = await started();
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    conn.emit(ev({ type: "speech-started" }));
    expect(conn.cancelled).toEqual([]);
    session.end();
  });

  it("closes a response that was only a tool call, so the next words go after the person's (R-VOICE-3)", async () => {
    let finish!: () => void;
    const page = fakeContext({
      tools: ["view_cart"],
      run: () => new Promise((resolve) => (finish = () => resolve({ content: [{ type: "text", text: "Two mugs." }] }))),
    });
    const { session, conn } = await started(page);
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    const call = conn.toolCall("view_cart", {}, "call_1");
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    // the function-call response closed its message, though it said nothing
    expect(page.transcript).toEqual([{ side: "end" }]);
    conn.emit(ev({ type: "input-transcription-completed", itemId: "i2", transcript: "And the price?" }));
    finish();
    await call;
    conn.emit(ev({ type: "response-created", responseId: "r2" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r2", itemId: "o2", delta: "Twelve euros." }));
    conn.emit(ev({ type: "response-done", responseId: "r2", status: "completed" }));
    expect(page.transcript).toEqual([
      { side: "end" },
      { side: "user", text: "And the price?", final: true },
      { side: "agent", text: "Twelve euros." },
      { side: "end" },
    ]);
    session.end();
  });

  it("leaves out of its session.update every setting the server fixed at mint time", async () => {
    const connections = scriptedConnections();
    const voice = realtimeEngine({
      model: fakeModel(),
      fetch: endpointInfo({ enabled: true, allowlist: null, fixed: ["inputAudioTranscription", "turnDetection"] }).fetch,
      connection: connections.create,
      openMicrophone: scriptedMicrophones().open,
      sessionConfig: { turnDetection: { type: "semantic-vad" }, outputAudioFormat: { type: "audio/pcm", rate: 24_000 } } as never,
    });
    const session = voice.start(fakeContext({ tools: ["view_cart"] }).context);
    await settle();
    const config = connections.last!.options.sessionConfig!;
    expect(config.inputAudioTranscription).toBeUndefined();
    expect(config.turnDetection).toBeUndefined();
    expect(config.outputAudioFormat).toEqual({ type: "audio/pcm", rate: 24_000 });
    expect(config.tools?.map((t) => t.name)).toEqual(["view_cart"]);
    session.end();
  });

  it("sends the microphone's frames while connected and unmuted; the level reads 0 while muted", async () => {
    const { session, conn, mic } = await started();
    mic.push(new Float32Array([0, 0.5, -0.5]));
    await settle();
    expect(conn.audio).toHaveLength(1);
    expect(session.level()).toBe(0.4);
    session.mute();
    expect(session.snapshot().muted).toBe(true);
    expect(session.level()).toBe(0);
    mic.push(new Float32Array([0.1]));
    await settle();
    expect(conn.audio).toHaveLength(1);
    session.mute(false);
    mic.push(new Float32Array([0.1]));
    await settle();
    expect(conn.audio).toHaveLength(2);
    session.end();
  });

  it("ends with disconnected when the connection drops, keeping the conversation and releasing the microphone (R-VOICE-11)", async () => {
    const { session, conn, mic, page } = await started();
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Un momento" }));
    conn.status("disconnected");
    expect(await session.ended).toMatchObject({ reason: "disconnected" });
    expect(session.snapshot()).toMatchObject({ state: "ended", end: { reason: "disconnected" } });
    expect(mic.stopped).toBe(true);
    expect(page.transcript).toEqual([
      { side: "agent", text: "Un momento" },
      { side: "end", interrupted: true },
    ]);
  });

  it("lets a tool already running finish on the page when the connection drops", async () => {
    let release!: () => void;
    const page = fakeContext({
      tools: ["view_cart"],
      run: () => new Promise((resolve) => (release = () => resolve({ content: [{ type: "text", text: "2 mugs" }] }))),
    });
    const { session, conn } = await started(page);
    const call = conn.toolCall("view_cart", {});
    conn.status("disconnected");
    await session.ended;
    release();
    await call;
    expect(page.ran.map((c) => c.name)).toEqual(["view_cart"]);
  });

  it("ends with the person's reason, releasing the microphone and the connection", async () => {
    const { session, conn, mic } = await started();
    const listener = vi.fn();
    session.subscribe(listener);
    session.end();
    session.end("closed");
    expect(await session.ended).toEqual({ reason: "user" });
    expect(mic.stopped).toBe(true);
    expect(conn.disconnects).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("fails to start with voice_not_configured when the endpoint has no key, and releases the microphone", async () => {
    const { session, mic, connections } = await started(fakeContext(), { enabled: false });
    expect(await session.ended).toMatchObject({ reason: "error", code: "voice_not_configured" });
    expect(mic.stopped).toBe(true);
    expect(connections.made).toHaveLength(0);
  });

  it("fails to start with the microphone's own code", async () => {
    const mics = scriptedMicrophones(new MicrophoneError("blocked", "microphone_blocked"));
    const voice = realtimeEngine({
      model: fakeModel(),
      fetch: endpointInfo().fetch,
      connection: scriptedConnections().create,
      openMicrophone: mics.open,
    });
    const session = voice.start(fakeContext().context);
    expect(await session.ended).toMatchObject({ reason: "error", code: "microphone_blocked" });
  });

  it("fails to start when the credential request fails, with its status's code", async () => {
    const connections = scriptedConnections(false);
    const mics = scriptedMicrophones();
    const voice = realtimeEngine({
      model: fakeModel(),
      fetch: endpointInfo().fetch,
      connection: connections.create,
      openMicrophone: mics.open,
    });
    const session = voice.start(fakeContext().context);
    await settle();
    connections.last!.options.onError?.(new Error("Failed to fetch realtime setup: 429"));
    connections.last!.status("error");
    expect(await session.ended).toMatchObject({ reason: "error", code: "rate_limited" });
    expect(mics.opened[0]!.stopped).toBe(true);
  });

  it("ends with provider_auth when the server's key is refused (the credential answered 424)", async () => {
    const connections = scriptedConnections(false);
    const mics = scriptedMicrophones();
    const voice = realtimeEngine({
      model: fakeModel(),
      fetch: endpointInfo().fetch,
      connection: connections.create,
      openMicrophone: mics.open,
    });
    const session = voice.start(fakeContext().context);
    await settle();
    connections.last!.options.onError?.(new Error("Failed to fetch realtime setup: 424"));
    connections.last!.status("error");
    expect(await session.ended).toMatchObject({ reason: "error", code: "provider_auth" });
  });

  it("reports not configured as its status once the endpoint says so", async () => {
    const voice = realtimeEngine({ model: fakeModel(), fetch: endpointInfo({ enabled: false }).fetch });
    expect(voice.status?.()).toEqual({ state: "ready" });
    const changed = vi.fn();
    voice.subscribe?.(changed);
    await settle();
    expect(changed).toHaveBeenCalled();
    expect(voice.status?.()).toMatchObject({ state: "unavailable", code: "voice_not_configured" });
  });

  it("refuses a model that cannot connect with a short-lived credential", () => {
    expect(() => realtimeEngine({ model: fakeModel({ capabilities: { conversation: "continuous", transports: ["websocket"] } }) })).toThrow(
      TypeError,
    );
    expect(() => realtimeEngine({ model: fakeModel({ getWebSocketConfig: undefined }) })).toThrow(/short-lived credential/);
  });
});

describe("the agent's output level", () => {
  /** `ms` of PCM16 at 24 kHz, as base64: a square wave at `amplitude` (0–1). */
  const pcm = (ms: number, amplitude: number): string => {
    const samples = Math.round((24_000 * ms) / 1000);
    const bytes = new Uint8Array(samples * 2);
    for (let i = 0; i < samples; i++) {
      const v = Math.round((i % 2 ? 1 : -1) * amplitude * 0x7fff) & 0xffff;
      bytes[i * 2] = v & 0xff;
      bytes[i * 2 + 1] = v >> 8;
    }
    return btoa(String.fromCharCode(...bytes));
  };

  it("measures each 40 ms of the agent's audio", () => {
    const levels = pcm16Levels(pcm(120, 0.5), 24_000);
    expect(levels).toHaveLength(3);
    expect(levels.every((l) => l > 0.8)).toBe(true);
    expect(pcm16Levels(pcm(40, 0), 24_000)).toEqual([0]);
  });

  it("reads 0 until the audio plays, then follows it, and 0 again once it stops", async () => {
    const { session, conn } = await started();
    conn.options.onAudio?.(pcm(400, 0.5));
    expect(session.outputLevel?.()).toBe(0);
    conn.playing(true);
    expect(session.outputLevel?.()).toBeGreaterThan(0.8);
    conn.playing(false);
    expect(session.outputLevel?.()).toBe(0);
    session.end();
  });
});

describe("a tool's follow-up", () => {
  it("asks for it again when a noise turn's reply held the slot, and not when the SDK's own request went through", async () => {
    const { session, conn } = await started();
    // the model calls a tool; while it runs, a noise turn opens a reply of its own
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    const call = conn.toolCall("view_cart", {}, "call_1");
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    conn.emit(ev({ type: "response-created", responseId: "noise" }));
    await call;
    // the SDK's follow-up was refused (a reply was open); the noise reply ends, and none follows
    vi.useFakeTimers();
    try {
      conn.emit(ev({ type: "response-done", responseId: "noise", status: "completed" }));
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS);
      expect(conn.responds).toBe(1);
      // the next tool's follow-up arrives on its own: nothing more is asked
      conn.emit(ev({ type: "response-created", responseId: "r2" }));
      const next = conn.toolCall("get_cart", {}, "call_2");
      await vi.advanceTimersByTimeAsync(0);
      await next;
      conn.emit(ev({ type: "response-done", responseId: "r2", status: "completed" }));
      conn.emit(ev({ type: "response-created", responseId: "r3" }));
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 2);
      expect(conn.responds).toBe(1);
    } finally {
      vi.useRealTimers();
    }
    session.end();
  });

  it("asks for it when the tool answers after its reply ended and the SDK never asks (a call of that reply still waits)", async () => {
    // the session from the report: a question waited in the chat, so the SDK never sent another follow-up, and the
    // agent stopped after every tool until the person spoke again
    let release!: () => void;
    const page = fakeContext({
      tools: ["go_to"],
      run: () =>
        new Promise((resolve) => {
          release = () => resolve({ content: [{ type: "text", text: "On the checkout page." }] });
        }),
    });
    const { session, conn } = await started(page);
    vi.useFakeTimers();
    try {
      conn.emit(ev({ type: "response-created", responseId: "r1" }));
      const call = conn.toolCall("go_to", { page: "checkout" }, "call_go");
      // the reply that called it ends while the cursor still moves
      conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 2);
      expect(conn.responds).toBe(0);
      release();
      await call;
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS);
      expect(conn.responds).toBe(1);
      // the follow-up starts: nothing more is asked
      conn.emit(ev({ type: "response-created", responseId: "r2" }));
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 2);
      expect(conn.responds).toBe(1);
    } finally {
      vi.useRealTimers();
    }
    session.end();
  });

  it("does not ask when the SDK's own follow-up starts in time", async () => {
    const { session, conn } = await started();
    vi.useFakeTimers();
    try {
      conn.emit(ev({ type: "response-created", responseId: "r1" }));
      conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
      await conn.toolCall("view_cart", {}, "call_1");
      conn.emit(ev({ type: "response-created", responseId: "r2" }));
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 2);
      expect(conn.responds).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    session.end();
  });
});

describe("end_call", () => {
  it("hangs up once the goodbye has been said, with no result and no follow-up", async () => {
    const { session, conn, page, mic } = await started();
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Goodbye!" }));
    conn.playing(true);
    expect(await conn.toolCall(END_CALL, {}, "call_end")).toBeUndefined();
    await settle();
    // never a page tool
    expect(page.calls).toEqual([]);
    expect(session.snapshot().state).not.toBe("ended");
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    expect(session.snapshot().state).not.toBe("ended");
    conn.playing(false);
    expect(session.snapshot()).toMatchObject({ state: "ended", end: { reason: "agent" } });
    expect(await session.ended).toEqual({ reason: "agent" });
    expect(mic.stopped).toBe(true);
    expect(conn.disconnects).toBe(1);
    expect(conn.responds).toBe(0);
    expect(page.transcript).toContainEqual({ side: "agent", text: "Goodbye!" });
  });

  it("hangs up at once when nothing is being said, and at the latest after END_CALL_WAIT_MS", async () => {
    const quiet = await started();
    quiet.conn.emit(ev({ type: "response-created", responseId: "r1" }));
    quiet.conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    await quiet.conn.toolCall(END_CALL, {});
    await settle();
    expect(quiet.session.snapshot().end).toEqual({ reason: "agent" });

    const stuck = await started();
    vi.useFakeTimers();
    try {
      stuck.conn.emit(ev({ type: "response-created", responseId: "r1" }));
      stuck.conn.playing(true);
      await stuck.conn.toolCall(END_CALL, {});
      await vi.advanceTimersByTimeAsync(END_CALL_WAIT_MS - 1);
      expect(stuck.session.snapshot().state).not.toBe("ended");
      await vi.advanceTimersByTimeAsync(1);
      expect(stuck.session.snapshot().end).toEqual({ reason: "agent" });
    } finally {
      vi.useRealTimers();
    }
  });
});
