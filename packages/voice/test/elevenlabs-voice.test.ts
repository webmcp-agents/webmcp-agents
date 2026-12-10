import type { ToolOutput } from "@webmcp-agents/chat";
import { describe, expect, it, vi } from "vitest";
import { BRIDGE_LIMITS } from "../src/bridge";
import {
  createElevenLabsVoice,
  ELEVENLABS_REPLY_WAIT_MS,
  type ElevenLabsClientModule,
  type ElevenLabsConversation,
  type ElevenLabsSessionOptions,
  elevenLabsConfirmationNote,
} from "../src/elevenlabs";
import { fakeContext } from "./voice-context";

/** Lets every pending promise and timer-free continuation run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

/** A stand-in for `@elevenlabs/client`: records each `startSession` and the conversation it opened. */
function stubClient() {
  const sessions: {
    options: ElevenLabsSessionOptions;
    conversation: ElevenLabsConversation & { ended: number; muted: boolean[]; updates: string[] };
  }[] = [];
  const module: ElevenLabsClientModule = {
    Conversation: {
      async startSession(options) {
        const conversation = {
          ended: 0,
          muted: [] as boolean[],
          updates: [] as string[],
          async endSession() {
            conversation.ended++;
          },
          setMicMuted(muted: boolean) {
            conversation.muted.push(muted);
          },
          getInputVolume: () => 0.4,
          sendContextualUpdate(text: string) {
            conversation.updates.push(text);
          },
        };
        sessions.push({ options, conversation });
        return conversation;
      },
    },
  };
  return { module, sessions, load: vi.fn(async () => module) };
}

/** A microphone permission request that hands back a stream whose tracks record `stop()`. */
function stubMicrophone() {
  const tracks: { stopped: boolean }[] = [];
  const getUserMedia = vi.fn(async () => {
    const track = {
      stopped: false,
      stop: () => {
        track.stopped = true;
      },
    };
    tracks.push(track);
    return { getTracks: () => [track] } as unknown as MediaStream;
  });
  return { getUserMedia, tracks };
}

/** The app's endpoint: GET (info) and POST (a token). */
function stubEndpoint(info: Record<string, unknown> = {}) {
  const requests: { method: string; body?: unknown }[] = [];
  const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    requests.push({ method, ...(typeof init?.body === "string" && { body: JSON.parse(init.body) }) });
    if (method === "GET")
      return Response.json({
        enabled: true,
        agents: ["agent_01"],
        limits: { maxDurationMs: 600_000, idleMs: 60_000 },
        allowlist: null,
        ...info,
      });
    return Response.json({ token: "conv_token_short", agentId: "agent_01", limits: { maxDurationMs: 600_000, idleMs: 60_000 } });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, requests };
}

async function started(page = fakeContext({ tools: ["view_cart", "add_to_cart"], agentId: "shopper" }), info?: Record<string, unknown>) {
  const client = stubClient();
  const mic = stubMicrophone();
  const endpoint = stubEndpoint(info);
  const voice = createElevenLabsVoice({
    agentId: "agent_01",
    fetch: endpoint.fetch,
    loadClient: client.load,
    getUserMedia: mic.getUserMedia,
  });
  const session = voice.start(page.context);
  await settle();
  const live = client.sessions[0];
  return { voice, session, page, client, mic, endpoint, options: live?.options, conversation: live?.conversation };
}

describe("createElevenLabsVoice (D36, R-VOICE-10)", () => {
  it("asks for the microphone in the press, then starts a WebRTC conversation with the endpoint's token", async () => {
    const { session, mic, endpoint, options, client } = await started();
    expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
    expect(client.load).toHaveBeenCalledTimes(1);
    expect(endpoint.requests).toEqual([{ method: "GET" }, { method: "POST", body: { agentId: "agent_01" } }]);
    expect(options).toMatchObject({ conversationToken: "conv_token_short", connectionType: "webrtc" });
    expect(Object.keys(options!.clientTools).sort()).toEqual(["call_page_tool", "page_tools"]);
    expect(session.snapshot().state).toBe("connecting");
    options!.onConnect?.({ conversationId: "conv_1" });
    expect(session.snapshot().state).toBe("listening");
    // the SDK captures on its own once connected: the press's stream is released
    expect(mic.tracks.every((t) => t.stopped)).toBe(true);
    session.end();
  });

  it("runs a page tool for the agent under the cursor and records both sides' words in order", async () => {
    const { session, page, options } = await started();
    options!.onConnect?.({ conversationId: "conv_1" });
    options!.onMessage?.({ role: "user", message: "Add two blue mugs" });
    expect(session.snapshot().state).toBe("thinking");

    const listed = JSON.parse(await options!.clientTools.page_tools!({})) as { tools: { name: string }[] };
    expect(listed.tools.map((t) => t.name)).toEqual(["view_cart", "add_to_cart"]);

    // ElevenLabs' schema holds no free-form object: the arguments arrive as JSON text and are parsed back
    const answer = await options!.clientTools.call_page_tool!({ name: "add_to_cart", arguments: '{"qty": 2}' });
    expect(answer).toBe('Ran add_to_cart with {"qty":2}');
    expect(page.ran).toEqual([{ id: expect.stringMatching(/^elevenlabs-/), name: "add_to_cart", input: { qty: 2 } }]);

    options!.onModeChange?.({ mode: "speaking" });
    expect(session.snapshot().state).toBe("speaking");
    options!.onMessage?.({ role: "agent", message: "Two blue mugs are in your cart." });
    options!.onModeChange?.({ mode: "listening" });
    expect(session.snapshot().state).toBe("listening");
    // the tool's card closed its reply when the call answered (the agent was not speaking): the words follow it
    expect(page.transcript).toEqual([
      { side: "user", text: "Add two blue mugs", final: true },
      { side: "end" },
      { side: "agent", text: "Two blue mugs are in your cart." },
      { side: "end" },
    ]);
    session.end();
  });

  it("closes a tool call's reply when the call answers while the agent is still speaking only after it stops", async () => {
    const { session, page, options } = await started();
    options!.onConnect?.({ conversationId: "conv_1" });
    options!.onMessage?.({ role: "user", message: "Show my cart" });
    options!.onModeChange?.({ mode: "speaking" });
    options!.onMessage?.({ role: "agent", message: "Let me look." });
    await options!.clientTools.call_page_tool!({ name: "view_cart" });
    expect(page.transcript.filter((t) => t.side === "end")).toEqual([]);
    options!.onModeChange?.({ mode: "listening" });
    expect(page.transcript.at(-1)).toEqual({ side: "end" });
    session.end();
  });

  it("reaches only the tools the page's agent and the server's allowlist allow", async () => {
    const page = fakeContext({ tools: ["view_cart", "add_to_cart", "delete_account"], selection: ["view_cart", "add_to_cart"] });
    const { session, options } = await started(page, { allowlist: [{ name: "view_cart" }] });
    options!.onConnect?.({ conversationId: "conv_1" });
    const listed = JSON.parse(await options!.clientTools.page_tools!({})) as { tools: { name: string }[] };
    expect(listed.tools.map((t) => t.name)).toEqual(["view_cart"]);
    expect(await options!.clientTools.call_page_tool!({ name: "add_to_cart" })).toMatch(/^Error \[unavailable\]/);
    expect(await options!.clientTools.call_page_tool!({ name: "delete_account" })).toMatch(/^Error \[unavailable\]/);
    expect(await options!.clientTools.call_page_tool!({ name: "page_tools" })).toMatch(/^Error \[unavailable\]/);
    expect(await options!.clientTools.call_page_tool!({ name: "view_cart", arguments: "not json" })).toMatch(/^Error \[invalid_input\]/);
    expect(page.ran).toEqual([]);
    expect(await options!.clientTools.call_page_tool!({ name: "view_cart" })).toBe("Ran view_cart with {}");
    session.end();
  });

  it("answers a parked confirmation at once so the agent tells the person to click, and sends the real result after", async () => {
    let confirm!: (output: ToolOutput) => void;
    const page = fakeContext({
      tools: ["place_order"],
      run: () => new Promise<ToolOutput>((resolve) => (confirm = resolve)),
    });
    const { session, options, conversation } = await started(page);
    options!.onConnect?.({ conversationId: "conv_1" });
    options!.onMessage?.({ role: "user", message: "Place the order" });
    const pending = options!.clientTools.call_page_tool!({ name: "place_order" });
    await settle();
    const id = page.ran[0]!.id!;
    page.emit({ type: "park", id, name: "place_order", prompt: "Place the order for $42?", confirmable: true });
    page.emit({ type: "park", id, name: "place_order", prompt: "Place the order for $42?", confirmable: true });
    // ElevenLabs gets its answer now: the agent speaks it (a silent context update would be heard by no one)
    expect(await pending).toBe(elevenLabsConfirmationNote("Place the order for $42?"));
    expect(conversation!.updates).toEqual([]);
    // the person says yes: it is only words in the chat; the page call keeps waiting for the click
    options!.onMessage?.({ role: "user", message: "yes, confirm" });
    await settle();
    expect(conversation!.updates).toEqual([]);
    // the click releases it: the real result reaches the agent
    confirm({ content: [{ type: "text", text: "Order placed." }] });
    await settle();
    expect(conversation!.updates).toEqual([expect.stringContaining("Its result: Order placed.")]);
    session.end();
  });

  it("holds the idle clock while a parked call waits, and sends nothing after the session ended", async () => {
    vi.useFakeTimers();
    try {
      let confirm!: (output: ToolOutput) => void;
      const page = fakeContext({ tools: ["place_order"], run: () => new Promise<ToolOutput>((resolve) => (confirm = resolve)) });
      const client = stubClient();
      const voice = createElevenLabsVoice({
        agentId: "agent_01",
        idleMs: 1_000,
        fetch: stubEndpoint({ limits: { maxDurationMs: 600_000, idleMs: 1_000 } }).fetch,
        loadClient: client.load,
        getUserMedia: stubMicrophone().getUserMedia,
      });
      const session = voice.start(page.context);
      await vi.advanceTimersByTimeAsync(0);
      const { options, conversation } = client.sessions[0]!;
      options.onConnect?.({ conversationId: "conv_1" });
      const pending = options.clientTools.call_page_tool!({ name: "place_order" });
      await vi.advanceTimersByTimeAsync(0);
      page.emit({ type: "park", id: page.ran[0]!.id!, name: "place_order", prompt: "Place it?", confirmable: true });
      await pending;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(session.snapshot().state).not.toBe("ended");
      session.end();
      confirm({ content: [{ type: "text", text: "Order placed." }] });
      await vi.advanceTimersByTimeAsync(0);
      expect(conversation.updates).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is unavailable and names the package when @elevenlabs/client is missing", async () => {
    const page = fakeContext();
    const mic = stubMicrophone();
    const voice = createElevenLabsVoice({
      agentId: "agent_01",
      fetch: stubEndpoint().fetch,
      getUserMedia: mic.getUserMedia,
      loadClient: () => Promise.reject(new Error("Cannot find package '@elevenlabs/client'")),
    });
    const session = voice.start(page.context);
    const end = await session.ended;
    expect(end).toMatchObject({ reason: "error", code: "voice_unavailable" });
    expect(end.error).toContain("@elevenlabs/client");
    expect(voice.status?.()).toMatchObject({ state: "unavailable", code: "voice_unavailable" });
    expect((voice.status?.() as { reason: string } | undefined)?.reason).toContain("@elevenlabs/client");
    await settle();
    expect(mic.tracks.every((t) => t.stopped)).toBe(true);
  });

  it("is not configured when the endpoint has no key", async () => {
    const endpoint = stubEndpoint({ enabled: false });
    const client = stubClient();
    const voice = createElevenLabsVoice({ fetch: endpoint.fetch, loadClient: client.load, getUserMedia: stubMicrophone().getUserMedia });
    const unsubscribe = voice.subscribe!(() => {});
    await settle();
    expect(voice.status?.()).toMatchObject({ state: "unavailable", code: "voice_not_configured" });
    const end = await voice.start(fakeContext().context).ended;
    expect(end).toMatchObject({ reason: "error", code: "voice_not_configured" });
    expect(client.sessions).toEqual([]);
    expect(endpoint.requests.filter((r) => r.method === "POST")).toEqual([]);
    unsubscribe();
  });

  it("releases the microphone and the conversation on every way out", async () => {
    // the person stops
    const stopped = await started();
    stopped.options!.onConnect?.({ conversationId: "c" });
    stopped.session.end();
    expect(await stopped.session.ended).toEqual({ reason: "user" });
    expect(stopped.conversation!.ended).toBe(1);

    // the chat closes while it is still connecting
    const closing = await started();
    closing.session.end("closed");
    expect((await closing.session.ended).reason).toBe("closed");
    expect(closing.conversation!.ended).toBe(1);
    expect(closing.mic.tracks.every((t) => t.stopped)).toBe(true);

    // the connection drops mid-session
    const dropped = await started();
    dropped.options!.onConnect?.({ conversationId: "c" });
    dropped.options!.onMessage?.({ role: "agent", message: "Let me look" });
    dropped.options!.onDisconnect?.({ reason: "error", message: "network lost" });
    expect(await dropped.session.ended).toMatchObject({ reason: "disconnected" });
    expect(dropped.page.transcript.at(-1)).toEqual({ side: "end", interrupted: true });

    // it fails before it connected
    const failed = await started();
    failed.options!.onDisconnect?.({ reason: "error", message: "token rejected" });
    expect(await failed.session.ended).toMatchObject({ reason: "error", code: "voice_failed" });
    expect(failed.conversation!.ended).toBe(1);

    // the microphone is refused: nothing is fetched beyond the probe, nothing starts
    const client = stubClient();
    const refused = createElevenLabsVoice({
      agentId: "agent_01",
      fetch: stubEndpoint().fetch,
      loadClient: client.load,
      getUserMedia: () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" })),
    }).start(fakeContext().context);
    expect(await refused.ended).toMatchObject({ reason: "error", code: "microphone_blocked" });
    await settle();
    expect(client.sessions).toEqual([]);
  });

  it("marks a reply the person interrupted, mutes the microphone, and reads the level while listening", async () => {
    const { session, page, options, conversation } = await started();
    options!.onConnect?.({ conversationId: "c" });
    expect(session.level()).toBe(0.4);
    options!.onModeChange?.({ mode: "speaking" });
    options!.onMessage?.({ role: "agent", message: "Our mugs come in five colours and" });
    options!.onInterruption?.({ event_id: 3 });
    expect(page.transcript.at(-1)).toEqual({ side: "end", interrupted: true });
    session.mute();
    expect(conversation!.muted).toEqual([true]);
    expect(session.snapshot().muted).toBe(true);
    expect(session.level()).toBe(0);
    session.end();
  });

  it("connects to a public agent by id when there is no endpoint", async () => {
    const client = stubClient();
    const voice = createElevenLabsVoice({
      agentId: "agent_public",
      endpoint: false,
      loadClient: client.load,
      getUserMedia: stubMicrophone().getUserMedia,
    });
    const session = voice.start(fakeContext().context);
    await settle();
    expect(client.sessions[0]!.options).toMatchObject({ agentId: "agent_public", connectionType: "webrtc" });
    expect(client.sessions[0]!.options.conversationToken).toBeUndefined();
    session.end();
    expect(() => createElevenLabsVoice({ endpoint: false })).toThrow(/agentId/);
  });

  it("answers a tool call after the session ended without running it", async () => {
    const { session, page, options } = await started();
    options!.onConnect?.({ conversationId: "c" });
    session.end();
    expect(await options!.clientTools.call_page_tool!({ name: "view_cart" })).toMatch(/^Error \[unavailable\]/);
    expect(page.ran).toEqual([]);
  });
});

describe("createElevenLabsVoice: the hosted realtime review's defects, checked here too", () => {
  it("keeps a tool result and the page_tools listing within the typed chat's limits (BRIDGE_LIMITS)", async () => {
    const names = Array.from({ length: 60 }, (_, i) => `tool_${i}`);
    const page = fakeContext({ tools: names, run: () => ({ content: [{ type: "text", text: "x".repeat(10_000) }] }) });
    const { session, options } = await started(page);
    options!.onConnect?.({ conversationId: "c" });
    // more than BRIDGE_LIMITS.text characters of listing: still whole, valid JSON
    const listing = await options!.clientTools.page_tools!({});
    expect(listing.length).toBeGreaterThan(BRIDGE_LIMITS.text);
    const listed = JSON.parse(listing) as { tools: unknown[]; omitted?: number };
    expect(listed.tools).toHaveLength(BRIDGE_LIMITS.tools);
    expect(listed.omitted).toBe(60 - BRIDGE_LIMITS.tools);
    const answer = await options!.clientTools.call_page_tool!({ name: "tool_0" });
    expect(answer.length).toBeLessThanOrEqual(BRIDGE_LIMITS.text + "…(truncated)".length);
    expect(answer.endsWith("…(truncated)")).toBe(true);
    session.end();
  });

  it("stops showing thinking when the agent never answers, and at once on mute", async () => {
    vi.useFakeTimers();
    try {
      const client = stubClient();
      const voice = createElevenLabsVoice({
        agentId: "agent_01",
        fetch: stubEndpoint().fetch,
        loadClient: client.load,
        getUserMedia: stubMicrophone().getUserMedia,
      });
      const session = voice.start(fakeContext().context);
      for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(0);
      const options = client.sessions[0]!.options;
      options.onConnect?.({ conversationId: "c" });
      options.onMessage?.({ role: "user", message: "hello?" });
      expect(session.snapshot().state).toBe("thinking");
      await vi.advanceTimersByTimeAsync(ELEVENLABS_REPLY_WAIT_MS);
      expect(session.snapshot().state).toBe("listening");

      options.onMessage?.({ role: "user", message: "anyone?" });
      expect(session.snapshot().state).toBe("thinking");
      session.mute();
      expect(session.snapshot().state).toBe("listening");
      session.end();
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes a reply that was only a tool call before the person's next words", async () => {
    const { session, page, options } = await started();
    options!.onConnect?.({ conversationId: "c" });
    options!.onMessage?.({ role: "user", message: "show my cart" });
    await options!.clientTools.call_page_tool!({ name: "view_cart" });
    // the agent says nothing after the tool; the person speaks again
    options!.onMessage?.({ role: "user", message: "and add a mug" });
    options!.onMessage?.({ role: "agent", message: "Added." });
    options!.onModeChange?.({ mode: "listening" });
    expect(page.transcript).toEqual([
      { side: "user", text: "show my cart", final: true },
      { side: "end" },
      { side: "user", text: "and add a mug", final: true },
      { side: "agent", text: "Added." },
      { side: "end" },
    ]);
    session.end();
  });

  it("drops a cut response's words that arrive after the barge-in", async () => {
    const { session, page, options } = await started();
    options!.onConnect?.({ conversationId: "c" });
    options!.onModeChange?.({ mode: "speaking" });
    options!.onMessage?.({ role: "agent", message: "Our mugs come in", event_id: 4 });
    options!.onInterruption?.({ event_id: 5 });
    options!.onMessage?.({ role: "agent", message: "five colours.", event_id: 5 });
    options!.onMessage?.({ role: "user", message: "just blue", event_id: 6 });
    options!.onMessage?.({ role: "agent", message: "Blue it is.", event_id: 7 });
    expect(page.transcript).toEqual([
      { side: "agent", text: "Our mugs come in" },
      { side: "end", interrupted: true },
      { side: "user", text: "just blue", final: true },
      { side: "agent", text: "Blue it is." },
    ]);
    session.end();
  });
});
