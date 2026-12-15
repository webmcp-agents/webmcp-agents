/**
 * Every experimental AI SDK name the hosted realtime engine and endpoint use (D4: `ai@^7.0.163`, no bump). An SDK
 * bump that renames or removes one fails here first, with the name in the error, rather than deep in a session.
 */
import {
  Experimental_AbstractRealtimeSession,
  type Experimental_RealtimeFactory,
  type Experimental_RealtimeFactoryGetTokenOptions,
  type Experimental_RealtimeFactoryGetTokenResult,
  type Experimental_RealtimeModel,
  type Experimental_RealtimeServerEvent,
  type Experimental_RealtimeSessionConfig,
  type Experimental_RealtimeSessionOptions,
  type Experimental_RealtimeState,
  type Experimental_RealtimeStatus,
  experimental_encodeRealtimeAudio,
  experimental_getRealtimeToolDefinitions,
  jsonSchema,
} from "ai";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { createSdkConnection, dropCutAudio } from "../../src/voice/realtime/session";
import { fakeModel } from "./realtime-fakes";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the AI SDK's experimental realtime API (D4)", () => {
  it("still exports every name used, with the shapes used", async () => {
    expect(typeof Experimental_AbstractRealtimeSession).toBe("function");
    expect(typeof experimental_encodeRealtimeAudio).toBe("function");
    expect(typeof experimental_getRealtimeToolDefinitions).toBe("function");

    // PCM16 little-endian, base64: 0 and full scale
    expect(experimental_encodeRealtimeAudio(new Float32Array([0, 1]))).toBe(btoa(String.fromCharCode(0, 0, 0xff, 0x7f)));
    const defs = await experimental_getRealtimeToolDefinitions({
      tools: { add_to_cart: { description: "Adds.", inputSchema: jsonSchema({ type: "object", properties: {} }) } },
    });
    expect(defs).toEqual([{ type: "function", name: "add_to_cart", description: "Adds.", parameters: { type: "object", properties: {} } }]);

    expectTypeOf<Experimental_RealtimeFactory["getToken"]>().parameter(0).toEqualTypeOf<Experimental_RealtimeFactoryGetTokenOptions>();
    expectTypeOf<Experimental_RealtimeFactoryGetTokenResult>().toHaveProperty("token");
    expectTypeOf<Experimental_RealtimeModel>().toHaveProperty("getWebSocketConfig");
    expectTypeOf<Experimental_RealtimeSessionConfig>().toHaveProperty("inputAudioTranscription");
    expectTypeOf<Experimental_RealtimeSessionOptions>().toHaveProperty("onToolCall");
    expectTypeOf<Experimental_RealtimeState>().toHaveProperty("isPlaying");
    expectTypeOf<"connected">().toExtend<Experimental_RealtimeStatus>();
    expectTypeOf<Extract<Experimental_RealtimeServerEvent, { type: "input-transcription-completed" }>>().toHaveProperty("transcript");
    expectTypeOf<Extract<Experimental_RealtimeServerEvent, { type: "response-done" }>>().toHaveProperty("status");
  });

  it("has the one server-event entry the connection wraps to drop a cut response's late audio (R-VOICE-6)", async () => {
    // private in the SDK's types: if a bump renames it, late audio after a barge-in would play again
    expect(typeof (Experimental_AbstractRealtimeSession.prototype as unknown as { handleServerEvent?: unknown }).handleServerEvent).toBe(
      "function",
    );
    const seen: string[] = [];
    const dropped = new Set(["r1"]);
    const handle = dropCutAudio(async (event) => {
      seen.push(`${event.type}:${event.responseId}`);
    }, dropped);
    await handle({ type: "audio-delta", responseId: "r1" }, undefined);
    await handle({ type: "audio-delta", responseId: "r2" }, undefined);
    await handle({ type: "audio-transcript-delta", responseId: "r1" }, undefined);
    await handle({ type: "response-done", responseId: "r1" }, undefined);
    expect(seen).toEqual(["audio-delta:r2", "audio-transcript-delta:r1", "response-done:r1"]);
    expect(dropped.size).toBe(0);
  });

  it("posts only { sessionConfig } to the token URL, and reports its status to the engine", async () => {
    // what realtimeEngine relies on: the agent's id travels in the URL, the page's tools in sessionConfig
    const fetch = vi.fn(async () => new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    const statuses: Experimental_RealtimeStatus[] = [];
    const errors: string[] = [];
    const order: string[] = [];
    const connection = createSdkConnection({
      model: fakeModel(),
      api: { token: "/api/realtime?agent=shopper" },
      sessionConfig: { tools: [{ type: "function", name: "view_cart", parameters: { type: "object" } }] },
      onStatus: (s) => {
        statuses.push(s);
        order.push(`status:${s}`);
      },
      onPlaying: () => {},
      onError: (err) => {
        errors.push(err.message);
        order.push("error");
      },
    });
    await connection.connect({ capture: false });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/realtime?agent=shopper");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      sessionConfig: { tools: [{ type: "function", name: "view_cart", parameters: { type: "object" } }] },
    });
    expect(statuses).toEqual(["connecting", "error"]);
    expect(errors).toEqual(["Failed to fetch realtime setup: 503"]);
    // the status comes before the error that says why: the engine waits a tick before it ends the session
    expect(order).toEqual(["status:connecting", "status:error", "error"]);
    connection.disconnect();
  });
});
