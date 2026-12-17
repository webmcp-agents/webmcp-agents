import type { Experimental_RealtimeServerEvent } from "ai";
import { describe, expect, it, vi } from "vitest";
import { CALL_PAGE_TOOL, END_CALL, PAGE_TOOLS } from "../../src/voice/bridge";
import { unknownParameters } from "../../src/voice/bridge/bridge";
import { realtimeEngine } from "../../src/voice/realtime";
import { END_CALL_REFUSED, providerErrorCode, TOOL_FOLLOW_UP_MS } from "../../src/voice/realtime/realtime-voice";
import { endpointInfo, fakeModel, scriptedConnections, scriptedMicrophones, settle } from "./realtime-fakes";
import { type FakeContextOptions, fakeContext } from "./voice-context";

// Failure first: each case is one way a hosted voice session went wrong in a recorded run, and what it does now:
// recover on its own, or end the turn with a message the person sees. Never silence.

const ev = (event: Record<string, unknown>) => ({ raw: {}, ...event }) as Experimental_RealtimeServerEvent;

async function started(options: FakeContextOptions = { tools: ["view_cart"] }, autoConnect = true) {
  const page = fakeContext(options);
  const connections = scriptedConnections(autoConnect);
  const voice = realtimeEngine({
    model: fakeModel(),
    fetch: endpointInfo().fetch,
    connection: connections.create,
    openMicrophone: scriptedMicrophones().open,
  });
  const session = voice.start(page.context);
  await settle();
  return { session, page, conn: connections.last! };
}

describe("the tool list follows the page", () => {
  it("sends the new page's tools when they change mid-session, with the bridge tools after them", async () => {
    // the recorded run: the session started on the home page; on /shop the model guessed filter_products' parameters
    const { session, page, conn } = await started({ tools: ["view_cart"] });
    expect(conn.toolUpdates).toEqual([]);
    page.register("filter_products");
    await settle();
    expect(conn.toolUpdates).toEqual([["view_cart", "filter_products", PAGE_TOOLS, CALL_PAGE_TOOL, END_CALL]]);
    session.end();
  });

  it("sends nothing when the list did not change", async () => {
    const { session, page, conn } = await started({ tools: ["view_cart"] });
    page.register("view_cart");
    await settle();
    expect(conn.toolUpdates).toEqual([]);
    session.end();
  });

  it("stops following the page once the session ends", async () => {
    const { session, page, conn } = await started({ tools: ["view_cart"] });
    session.end();
    page.register("filter_products");
    await settle();
    expect(conn.toolUpdates).toEqual([]);
  });
});

describe("a parameter the tool does not have", () => {
  const schema = { type: "object", properties: { colors: { type: "array" }, size: { type: "string" } } };

  it("is named, so the tool never runs unfiltered while the model reports the filter applied", () => {
    expect(unknownParameters(schema, { color: "black", size: "M" })).toEqual(["color"]);
    expect(unknownParameters(schema, { colors: ["black"] })).toEqual([]);
  });

  it("is allowed where the schema allows others or names none", () => {
    expect(unknownParameters({ ...schema, additionalProperties: true }, { color: "black" })).toEqual([]);
    expect(unknownParameters({ type: "object", properties: {} }, { anything: 1 })).toEqual([]);
    expect(unknownParameters(undefined, { anything: 1 })).toEqual([]);
  });
});

describe("a spoken answer to a question", () => {
  it("asks for no follow-up: the person's turn already gets the model's reply", async () => {
    // the recorded run: "Large, please" answered ask_choice, the turn's own reply and a follow-up both started, and
    // the provider refused the second (conversation_already_has_active_response): the agent asked twice
    const { session, conn } = await started({
      tools: ["ask_choice"],
      run: () => ({
        content: [{ type: "text", text: "The person said: Large" }],
        structuredContent: { outcome: "cancel", spoken: "Large" },
      }),
    });
    vi.useFakeTimers();
    try {
      conn.emit(ev({ type: "response-created", responseId: "r1" }));
      conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
      await conn.toolCall("ask_choice", {}, "call_ask");
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 3);
      expect(conn.responds).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    session.end();
  });
});

describe("the provider's failures are shown", () => {
  it("ends the turn with the error's code when the provider sends an error", async () => {
    const { session, page, conn } = await started();
    conn.emit(ev({ type: "error", code: "rate_limit_exceeded", message: "Slow down." }));
    expect(page.transcript.at(-1)).toMatchObject({ side: "end", error: { code: "rate_limited" } });
    session.end();
  });

  it("ignores the errors a normal conversation produces", async () => {
    const { session, page, conn } = await started();
    for (const code of ["conversation_already_has_active_response", "response_cancel_not_active"])
      conn.emit(ev({ type: "error", code, message: "fine" }));
    expect(page.transcript.filter((l) => l.side === "end")).toEqual([]);
    expect(session.snapshot().state).not.toBe("ended");
    session.end();
  });

  it("explains a failed reply that said nothing (a quota)", async () => {
    const { session, page, conn } = await started();
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    conn.emit(
      ev({
        type: "response-done",
        responseId: "r1",
        status: "failed",
        raw: { response: { status_details: { error: { type: "insufficient_quota", message: "No credit." } } } },
      }),
    );
    expect(page.transcript.at(-1)).toMatchObject({ side: "end", error: { code: "provider_limit", message: "No credit." } });
    session.end();
  });

  it("writes a line in the person's turn when the provider could not transcribe it", async () => {
    const { session, page, conn } = await started();
    conn.emit(ev({ type: "speech-started", itemId: "item_1" }));
    conn.emit(
      ev({
        type: "custom",
        rawType: "conversation.item.input_audio_transcription.failed",
        raw: { item_id: "item_1", error: { message: "Audio unreadable." } },
      }),
    );
    expect(page.transcript).toContainEqual({ side: "user", text: "voice.mode.unheard", final: true });
    session.end();
  });

  it("maps provider codes to the chat's catalog", () => {
    expect(providerErrorCode("rate_limit_exceeded")).toBe("rate_limited");
    expect(providerErrorCode(undefined, "insufficient_quota")).toBe("provider_limit");
    expect(providerErrorCode("invalid_api_key")).toBe("provider_auth");
    expect(providerErrorCode("server_error")).toBe("voice_failed");
  });
});

describe("only the person ends the call", () => {
  it("refuses the model's hang-up after it finished a task, and the call goes on", async () => {
    // the recorded run: "check out" → go_to, who_am_i, place_order (confirmed by a click) → "Have a great day!" and
    // end_call, with no goodbye from the person
    const { session, conn } = await started({ tools: ["place_order"] });
    conn.emit(ev({ type: "speech-started", itemId: "item_1" }));
    await conn.toolCall("place_order", {}, "call_order");
    expect(await conn.toolCall(END_CALL, {}, "call_end")).toBe(END_CALL_REFUSED);
    await settle();
    expect(session.snapshot().state).not.toBe("ended");
    session.end();
  });

  it("hangs up when the person said goodbye after the task", async () => {
    const { session, conn } = await started({ tools: ["place_order"] });
    await conn.toolCall("place_order", {}, "call_order");
    conn.emit(ev({ type: "speech-started", itemId: "item_bye" }));
    expect(await conn.toolCall(END_CALL, {}, "call_end")).toBeUndefined();
    await vi.waitFor(() => expect(session.snapshot().state).toBe("ended"));
  });

  it("counts a question the person answered out loud as their own turn", async () => {
    const { session, conn } = await started({
      tools: ["ask_choice"],
      run: () => ({ content: [{ type: "text", text: "said" }], structuredContent: { outcome: "cancel", spoken: "No, that's all, bye" } }),
    });
    conn.emit(ev({ type: "speech-started", itemId: "item_bye" }));
    await conn.toolCall("ask_choice", {}, "call_ask");
    expect(await conn.toolCall(END_CALL, {}, "call_end")).toBeUndefined();
    await vi.waitFor(() => expect(session.snapshot().state).toBe("ended"));
  });
});

describe("two responses in one reply", () => {
  it("start a new paragraph, so their sentences never run together", async () => {
    // the recorded run: "…to finalize your purchase.Your order has been placed successfully!" (the confirm line was
    // still playing when the reply after the click began)
    let release!: () => void;
    const { session, page, conn } = await started({
      tools: ["place_order"],
      run: () => new Promise((resolve) => (release = () => resolve({ content: [{ type: "text", text: "Placed." }] }))),
    });
    conn.emit(ev({ type: "response-created", responseId: "r1" }));
    const call = conn.toolCall("place_order", {}, "call_order");
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r1", itemId: "i1", delta: "Please click Place order." }));
    // the line is still being played when the next response starts: the reply stays open across both
    conn.playing(true);
    conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
    conn.emit(ev({ type: "response-created", responseId: "r2" }));
    conn.emit(ev({ type: "audio-transcript-delta", responseId: "r2", itemId: "i2", delta: "Your order is placed." }));
    await settle();
    const words = page.transcript.filter((l) => l.side === "agent").map((l) => (l as { text: string }).text);
    expect(words.join("")).toBe("Please click Place order.\n\nYour order is placed.");
    release();
    await call;
    session.end();
  });
});

describe("an account out of credit", () => {
  it("ends with provider_limit, not a generic failure that invites a useless retry", async () => {
    // the recorded run: the error event, then the socket closed with 1013 before the session opened
    const { session, conn } = await started({ tools: ["view_cart"] }, false);
    conn.emit(ev({ type: "error", message: "You have no credits remaining.", code: "credit_balance_exhausted" }));
    conn.fail("Realtime WebSocket closed unexpectedly (code 1013: insufficient_quota.credit_balance_exhausted)");
    conn.status("error");
    expect(await session.ended).toMatchObject({ reason: "error", code: "provider_limit" });
  });

  it("maps the close reason alone too", () => {
    expect(providerErrorCode("credit_balance_exhausted")).toBe("provider_limit");
  });
});

describe("a call waiting on the person", () => {
  it("never holds back the reply to another tool, and the state is listening, not thinking", async () => {
    // the recorded run: place_order parked for the click, the person asked for a change, get_cart answered, and no
    // reply ever came ("Thinking…")
    let release!: () => void;
    const { session, page, conn } = await started({
      tools: ["place_order", "get_cart"],
      run: (call) =>
        call.name === "place_order"
          ? new Promise((resolve) => (release = () => resolve({ content: [{ type: "text", text: "Placed." }] })))
          : { content: [{ type: "text", text: '{"items":[]}' }] },
    });
    vi.useFakeTimers();
    try {
      conn.emit(ev({ type: "response-created", responseId: "r1" }));
      const order = conn.toolCall("place_order", {}, "call_order");
      conn.emit(ev({ type: "response-done", responseId: "r1", status: "completed" }));
      page.emit({ type: "park", id: "call_order", name: "place_order", prompt: "Click Place order", confirmable: true });
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 3);
      expect(session.snapshot().state).toBe("listening");
      // the person's change: a new turn, a tool, and its reply
      conn.emit(ev({ type: "response-created", responseId: "r2" }));
      await conn.toolCall("get_cart", {}, "call_cart");
      conn.emit(ev({ type: "response-done", responseId: "r2", status: "completed" }));
      const before = conn.responds;
      await vi.advanceTimersByTimeAsync(TOOL_FOLLOW_UP_MS * 3);
      expect(conn.responds).toBe(before + 1);
      release();
      await order;
    } finally {
      vi.useRealTimers();
    }
    session.end();
  });
});
