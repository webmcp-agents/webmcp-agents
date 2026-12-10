import type { Experimental_RealtimeServerEvent } from "ai";
import { describe, expect, it, vi } from "vitest";
import { MicrophoneError } from "../src/audio";
import { BRIDGE_LIMITS, CALL_PAGE_TOOL, PAGE_TOOLS } from "../src/bridge";
import { confirmationLine, createRealtimeVoice } from "../src/realtime";
import { endpointInfo, fakeModel, scriptedConnections, scriptedMicrophones, settle } from "./realtime-fakes";
import { fakeContext } from "./voice-context";

const ev = (event: Record<string, unknown>) => ({ raw: {}, ...event }) as Experimental_RealtimeServerEvent;

/** An engine on scripted pieces, and one session started on `page`. */
async function started(page = fakeContext({ tools: ["view_cart", "add_to_cart"], language: "es-ES", agentId: "shopper" }), info?: unknown) {
  const connections = scriptedConnections();
  const mics = scriptedMicrophones();
  const endpoint = endpointInfo(info);
  const voice = createRealtimeVoice({
    model: fakeModel(),
    endpoint: "/api/realtime",
    fetch: endpoint.fetch,
    connection: connections.create,
    openMicrophone: mics.open,
  });
  const session = voice.start(page.context);
  await settle();
  return { voice, session, page, conn: connections.last!, connections, mic: mics.opened[0]!, mics, endpoint };
}

describe("createRealtimeVoice (D34, R-VOICE-4, R-VOICE-8)", () => {
  it("asks the endpoint for the credential with the agent's id and the page's tools, never instructions", async () => {
    const { session, conn, mics, endpoint } = await started();
    expect(endpoint.urls).toEqual(["/api/realtime"]);
    expect(conn.options.api).toEqual({ token: "/api/realtime?agent=shopper&language=es" });
    const config = conn.options.sessionConfig!;
    expect(config.instructions).toBeUndefined();
    expect(config.voice).toBeUndefined();
    expect(config.tools?.map((t) => t.name)).toEqual(["view_cart", "add_to_cart"]);
    expect(config.inputAudioTranscription).toEqual({ language: "es" });
    expect(mics.requests[0]).toMatchObject({ sampleRate: 24_000, frameSize: 960 });
    expect(session.snapshot().state).toBe("listening");
    session.end();
  });

  it("drops instructions, tools and voice from the app's own session settings", async () => {
    const connections = scriptedConnections();
    const voice = createRealtimeVoice({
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
    expect(conn.said).toEqual([confirmationLine("Place the order for $42?")]);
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

  it("waits for the reply under way before it says the confirmation line", async () => {
    const page = fakeContext({ tools: ["place_order"], run: () => new Promise(() => {}) });
    const { session, conn } = await started(page);
    void conn.toolCall("place_order", {}, "call_1");
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    page.emit({ type: "park", id: "call_1", name: "place_order", prompt: "Confirm?", confirmable: true });
    expect(conn.said).toEqual([]);
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    expect(conn.said).toEqual([confirmationLine("Confirm?")]);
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
    const voice = createRealtimeVoice({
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
    const voice = createRealtimeVoice({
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
    const voice = createRealtimeVoice({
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

  it("reports not configured as its status once the endpoint says so", async () => {
    const voice = createRealtimeVoice({ model: fakeModel(), fetch: endpointInfo({ enabled: false }).fetch });
    expect(voice.status?.()).toEqual({ state: "ready" });
    const changed = vi.fn();
    voice.subscribe?.(changed);
    await settle();
    expect(changed).toHaveBeenCalled();
    expect(voice.status?.()).toMatchObject({ state: "unavailable", code: "voice_not_configured" });
  });

  it("refuses a model that cannot connect with a short-lived credential", () => {
    expect(() =>
      createRealtimeVoice({ model: fakeModel({ capabilities: { conversation: "continuous", transports: ["websocket"] } }) }),
    ).toThrow(TypeError);
    expect(() => createRealtimeVoice({ model: fakeModel({ getWebSocketConfig: undefined }) })).toThrow(/short-lived credential/);
  });
});
