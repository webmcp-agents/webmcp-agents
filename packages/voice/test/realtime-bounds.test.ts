import type { Experimental_RealtimeServerEvent } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  capLimits,
  createRealtimeVoice,
  createSessionBounds,
  DEFAULT_SESSION_LIMITS,
  MAX_DRAIN_MS,
  REPLY_WAIT_MS,
  SPEECH_HOLD_MS,
} from "../src/realtime";
import { endpointInfo, fakeModel, scriptedConnections, scriptedMicrophones } from "./realtime-fakes";
import { fakeContext } from "./voice-context";

const ev = (event: Record<string, unknown>) => ({ raw: {}, ...event }) as Experimental_RealtimeServerEvent;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("session bounds (D37, R-VOICE-9)", () => {
  it("defaults to 10 minutes and 60 s, each capped by the endpoint", () => {
    expect(DEFAULT_SESSION_LIMITS).toEqual({ maxDurationMs: 600_000, idleMs: 60_000 });
    expect(capLimits(undefined, undefined)).toEqual(DEFAULT_SESSION_LIMITS);
    expect(capLimits({ maxDurationMs: 900_000, idleMs: 30_000 }, { maxDurationMs: 300_000, idleMs: 60_000 })).toEqual({
      maxDurationMs: 300_000,
      idleMs: 30_000,
    });
    expect(capLimits({ idleMs: -1 }, { idleMs: Number.NaN })).toEqual(DEFAULT_SESSION_LIMITS);
  });

  it("ends after the idle limit without speech; speech starts the clock again; a hold pauses it", () => {
    const onEnd = vi.fn();
    const bounds = createSessionBounds({ maxDurationMs: 600_000, idleMs: 60_000 }, onEnd);
    vi.advanceTimersByTime(120_000);
    expect(onEnd).not.toHaveBeenCalled(); // not started: connecting does not count
    bounds.start();
    vi.advanceTimersByTime(59_000);
    bounds.activity();
    vi.advanceTimersByTime(59_000);
    expect(onEnd).not.toHaveBeenCalled();
    const release = bounds.hold();
    vi.advanceTimersByTime(300_000);
    expect(onEnd).not.toHaveBeenCalled();
    release();
    vi.advanceTimersByTime(59_999);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("idle");
  });

  it("ends at the maximum length, after the current reply", () => {
    const onEnd = vi.fn();
    const bounds = createSessionBounds({ maxDurationMs: 120_000, idleMs: 60_000 }, onEnd);
    bounds.start();
    const tick = setInterval(() => bounds.activity(), 30_000);
    const reply = bounds.hold();
    vi.advanceTimersByTime(125_000);
    expect(onEnd).not.toHaveBeenCalled();
    reply();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("max-duration");
    clearInterval(tick);
  });

  it("does not wait past the drain cap for a reply or tool that never finishes", () => {
    const onEnd = vi.fn();
    const bounds = createSessionBounds({ maxDurationMs: 60_000, idleMs: 600_000 }, onEnd);
    bounds.start();
    bounds.hold();
    vi.advanceTimersByTime(60_000 + MAX_DRAIN_MS);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("max-duration");
  });

  it("stops for good", () => {
    const onEnd = vi.fn();
    const bounds = createSessionBounds({ maxDurationMs: 1000, idleMs: 500 }, onEnd);
    bounds.start();
    bounds.stop();
    vi.advanceTimersByTime(10_000);
    expect(onEnd).not.toHaveBeenCalled();
  });
});

describe("a realtime session's bounds", () => {
  /** A connected session with the endpoint answering `limits`. */
  async function connected(limits: unknown, own: { maxDurationMs?: number; idleMs?: number } = {}) {
    const connections = scriptedConnections();
    const mics = scriptedMicrophones();
    const voice = createRealtimeVoice({
      model: fakeModel(),
      fetch: endpointInfo({ enabled: true, limits, allowlist: null }).fetch,
      connection: connections.create,
      openMicrophone: mics.open,
      ...own,
    });
    const page = fakeContext({ tools: ["view_cart"] });
    const session = voice.start(page.context);
    await vi.advanceTimersByTimeAsync(0);
    return { session, conn: connections.last!, mic: mics.opened[0]!, page };
  }

  it("ends after a pause, with the reason, and releases the microphone", async () => {
    const { session, mic } = await connected({ maxDurationMs: 600_000, idleMs: 60_000 });
    expect(session.snapshot().state).toBe("listening");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.snapshot().end).toEqual({ reason: "idle" });
    expect(mic.stopped).toBe(true);
  });

  it("takes the endpoint's shorter idle limit over its own", async () => {
    const { session } = await connected({ maxDurationMs: 600_000, idleMs: 5_000 }, { idleMs: 60_000 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(session.snapshot().end).toEqual({ reason: "idle" });
  });

  it("does not end for idleness while a tool runs or the agent speaks", async () => {
    let release!: () => void;
    const page = fakeContext({ tools: ["view_cart"], run: () => new Promise((resolve) => (release = () => resolve({ content: [] }))) });
    const connections = scriptedConnections();
    const voice = createRealtimeVoice({
      model: fakeModel(),
      fetch: endpointInfo({ enabled: true, limits: { idleMs: 10_000 }, allowlist: null }).fetch,
      connection: connections.create,
      openMicrophone: scriptedMicrophones().open,
    });
    const session = voice.start(page.context);
    await vi.advanceTimersByTimeAsync(0);
    const conn = connections.last!;
    const call = conn.toolCall("view_cart", {});
    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.snapshot().state).toBe("thinking");
    release();
    await call;
    conn.playing(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.snapshot().state).toBe("speaking");
    conn.playing(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(session.snapshot().end).toEqual({ reason: "idle" });
  });

  it("stops waiting for a reply the provider never starts: thinking ends, the idle clock runs (R-VOICE-2, R-VOICE-9)", async () => {
    const { session, conn } = await connected({ maxDurationMs: 600_000, idleMs: 60_000 });
    conn.emit(ev({ type: "speech-started" }));
    conn.emit(ev({ type: "speech-stopped" }));
    expect(session.snapshot().state).toBe("thinking");
    await vi.advanceTimersByTimeAsync(REPLY_WAIT_MS);
    expect(session.snapshot().state).toBe("listening");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.snapshot().end).toEqual({ reason: "idle" });
  });

  it("muting mid-sentence releases the person's speech hold, so the session can still end idle", async () => {
    const { session, conn } = await connected({ maxDurationMs: 600_000, idleMs: 60_000 });
    conn.emit(ev({ type: "speech-started" }));
    session.mute(true);
    // no frames now, so no speech-stopped: the hold is gone anyway
    await vi.advanceTimersByTimeAsync(60_000);
    expect(session.snapshot().end).toEqual({ reason: "idle" });
  });

  it("a speech hold without speech-stopped lasts at most SPEECH_HOLD_MS", async () => {
    const { session, conn } = await connected({ maxDurationMs: 3_600_000, idleMs: 60_000 });
    conn.emit(ev({ type: "speech-started" }));
    await vi.advanceTimersByTimeAsync(SPEECH_HOLD_MS - 1);
    expect(session.snapshot().end).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1 + 60_000);
    expect(session.snapshot().end).toEqual({ reason: "idle" });
  });

  it("at the maximum length, ends after the reply under way, with the reason", async () => {
    // an idle limit longer than the wait below, so only the maximum length can end it
    const { session, conn, page } = await connected({ maxDurationMs: 120_000, idleMs: 300_000 }, { idleMs: 300_000 });
    await vi.advanceTimersByTimeAsync(100_000 - 1);
    conn.emit(ev({ type: "speech-started" }));
    conn.emit(ev({ type: "speech-stopped" }));
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "o1", delta: "Listo." }));
    conn.playing(true);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(session.snapshot().state).toBe("speaking");
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    conn.playing(false);
    expect(session.snapshot().end).toEqual({ reason: "max-duration" });
    // the reply finished before the end: kept whole, not marked cut
    expect(page.transcript.at(-1)).toEqual({ side: "end" });
  });
});
