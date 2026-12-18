/**
 * The session's voice bridge (9.2; R-VOICE-3, R-VOICE-4, R-VOICE-11): what any engine gets from `openVoice`. Driven
 * with `mockVoice` (a hosted engine, and a cascade one) over a real `useAgentSession`, its tools mocked on the page.
 */
import { mockAdapter, mockVoice, text, toolCall } from "../../src/testing";
import { modelContext, resultText, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { beforeAll, describe, expect } from "vitest";
import { defineWebAgent, type WebAgent } from "@webmcp-agents/core/agent";
import { createTranslator } from "../../src/chat/customize/translate";
import { INTERRUPTED_NOTE } from "../../src/chat/session/run-agent";
import { type ChatToolRegistry, createChatToolRegistry } from "../../src/chat/session/chat-tools";
import { type AgentSession, useAgentSession } from "../../src/chat/session/use-agent-session";
import type { AgentAdapter, AgentMessage, AgentPart } from "@webmcp-agents/core/internal";

type ToolPart = Extract<AgentPart, { type: "tool" }>;

/** The session, as last rendered. */
function harness(adapter: AgentAdapter, agent?: WebAgent, chatTools?: ChatToolRegistry) {
  const box: { current?: AgentSession } = {};
  // biome-ignore lint/correctness/noComponentHookFactories: the harness closes over this test's adapter and box; one per test
  function Harness() {
    box.current = useAgentSession(adapter, { storageKey: false, agent, ...(chatTools && { chatTools }) });
    return null;
  }
  return { box, element: <Harness /> };
}

const translate = createTranslator(undefined, "en");
const textOf = (m: AgentMessage): string => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
const toolParts = (messages: readonly AgentMessage[]): ToolPart[] =>
  messages.flatMap((m) => m.parts.filter((p): p is ToolPart => p.type === "tool"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("the voice bridge (useAgentSession().openVoice)", () => {
  beforeAll(() => modelContext());

  test("a hosted engine's transcripts become messages in order, both sides", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const voice = mockVoice([{ say: "what's in my cart?" }, { reply: "Two mugs." }]);
    voice.start(bridge.context);
    await voice.lastSession!.played;
    await until(() => box.current!.messages.length === 2);
    const [user, agent] = box.current!.messages;
    expect(user!.role).toBe("user");
    expect(textOf(user!)).toBe("what's in my cart?");
    expect(agent!.role).toBe("assistant");
    expect(textOf(agent!)).toBe("Two mugs.");
    bridge.close();
  });

  test("the person's words transcribed after the reply started go before that reply", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const { transcript } = bridge.context;
    transcript.agent("Sure, ");
    transcript.user("add a", { final: false });
    transcript.agent("done.");
    transcript.user("add a mug", { final: true });
    transcript.endReply();
    // the next turn opens new messages after them
    transcript.user("thanks", { final: true });
    transcript.agent("Any time.");
    transcript.endReply();
    await until(() => box.current!.messages.length === 4);
    expect(box.current!.messages.map((m) => [m.role, textOf(m)])).toEqual([
      ["user", "add a mug"],
      ["assistant", "Sure, done."],
      ["user", "thanks"],
      ["assistant", "Any time."],
    ]);
    bridge.close();
  });

  test("a tool call runs on the page, as a card in the reply, and its events reach the engine", async ({ mount, tools }) => {
    const add = uniqueName("add_to_cart");
    const spy = tools.mock(add, async () => "Added one mug.");
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current && box.current.tools.some((t) => t.name === add));
    const bridge = box.current!.openVoice({ language: "en", translate });
    expect(bridge.context.tools.map((t) => t.name)).toContain(add);
    const voice = mockVoice([{ say: "add a mug" }, { tool: add, input: { sku: "mug" } }, { reply: "Added." }]);
    voice.start(bridge.context);
    await voice.lastSession!.played;
    await until(() => toolParts(box.current!.messages)[0]?.state === "done");
    expect(spy).toHaveBeenCalledTimes(1);
    const [card] = toolParts(box.current!.messages);
    expect(card!.name).toBe(add);
    expect(resultText(card!.output!)).toBe("Added one mug.");
    // the card sits in the reply, before its words
    const reply = box.current!.messages.at(-1)!;
    expect(reply.parts.map((p) => p.type)).toEqual(["tool", "text"]);
    expect(resultText(voice.lastSession!.toolResults[0]!.output)).toBe("Added one mug.");
    await until(() => voice.lastSession!.toolEvents.some((e) => e.type === "done"));
    expect(voice.lastSession!.toolEvents.map((e) => e.type)).toEqual(["start", "done"]);
    bridge.close();
  });

  test("a question waiting in the chat is answered by what the person says, so the call ends", async ({ mount }) => {
    const registry = createChatToolRegistry();
    const name = uniqueName("ask_color");
    const off = registry.register({
      name,
      description: "Asks which color.",
      inputSchema: { type: "object", properties: {} },
      call: (_call, ctx) => ctx.waitForAnswer(),
    });
    const { box, element } = harness(mockAdapter([]), undefined, registry);
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const call = bridge.context.callTool({ id: "call_color", name, input: {} });
    await until(() => toolParts(box.current!.messages)[0]?.state === "awaiting-answer");
    // the person says it instead of clicking: the call answers with their words, and the conversation shows them
    bridge.context.transcript.user("let's pick the white color.", { final: true });
    const output = await call;
    expect(output.isError).toBeFalsy();
    expect(resultText(output)).toContain('"let\'s pick the white color."');
    await until(() => toolParts(box.current!.messages)[0]?.state === "done");
    expect(registry.waiting()).toEqual([]);
    expect(box.current!.messages.some((m) => m.role === "user" && textOf(m) === "let's pick the white color.")).toBe(true);
    bridge.close();
    off();
  });

  /** A chat question (`ask_*`) the voice session asks, waiting in the chat. */
  async function askedByVoice(mount: (el: React.ReactElement) => unknown) {
    const registry = createChatToolRegistry();
    const name = uniqueName("ask_size");
    const off = registry.register({
      name,
      description: "Asks which size.",
      inputSchema: { type: "object", properties: {} },
      call: (_call, ctx) => ctx.waitForAnswer(),
    });
    const { box, element } = harness(mockAdapter([]), undefined, registry);
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const before = performance.now() - 1;
    const call = bridge.context.callTool({ id: uniqueName("call_size"), name, input: {} });
    await until(() => toolParts(box.current!.messages)[0]?.state === "awaiting-answer");
    return { box, bridge, call, registry, before, off };
  }

  test("the late transcript of the request that asked the question does not answer it", async ({ mount }) => {
    // the recorded run: "add a hoodie" was transcribed after the agent had already asked which size
    const { box, bridge, registry, before, off } = await askedByVoice(mount);
    bridge.context.transcript.user("add a hoodie to my cart", { final: true, spokenAt: before });
    await sleep(50);
    expect(registry.waiting()).toHaveLength(1);
    expect(toolParts(box.current!.messages)[0]?.state).toBe("awaiting-answer");
    // the person's answer, spoken after the question appeared, does
    bridge.context.transcript.user("large, please", { final: true, spokenAt: performance.now() });
    await until(() => toolParts(box.current!.messages)[0]?.state === "done");
    // the card shows it as answered with their words, never "skipped"
    expect(toolParts(box.current!.messages)[0]?.output?.structuredContent).toEqual({ outcome: "cancel", spoken: "large, please" });
    bridge.close();
    off();
  });

  test("noise with no word in it answers nothing", async ({ mount }) => {
    const { bridge, registry, off } = await askedByVoice(mount);
    for (const noise of ["...", "?!", " - "]) bridge.context.transcript.user(noise, { final: true, spokenAt: performance.now() });
    await sleep(50);
    expect(registry.waiting()).toHaveLength(1);
    bridge.close();
    off();
  });

  test("ending the voice session cancels its questions instead of leaving them waiting for ever", async ({ mount }) => {
    const { box, bridge, call, registry, off } = await askedByVoice(mount);
    bridge.close();
    await call;
    expect(registry.waiting()).toEqual([]);
    await until(() => toolParts(box.current!.messages)[0]?.state !== "awaiting-answer");
    off();
  });

  test("a voice turn after a failed one clears the error", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const { transcript } = bridge.context;
    transcript.user("what's in my cart?", { final: true });
    transcript.endReply({ error: { code: "rate_limited", message: "Slow down." } });
    await until(() => box.current!.status === "error");
    transcript.user("try again", { final: true });
    await until(() => box.current!.status !== "error");
    expect(box.current!.error).toBeUndefined();
    bridge.close();
  });

  test("a tool the page no longer has answers Error [unavailable], runs nothing, and the session goes on", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const gone = uniqueName("gone_tool");
    const voice = mockVoice([{ say: "use it" }, { tool: gone }, { reply: "That's not here any more." }]);
    voice.start(bridge.context);
    await voice.lastSession!.played;
    const output = voice.lastSession!.toolResults[0]!.output;
    expect(output.isError).toBe(true);
    expect(resultText(output)).toMatch(/^Error \[unavailable\]:/);
    expect(voice.lastSession!.session.snapshot().state).toBe("listening");
    await until(() => textOf(box.current!.messages.at(-1)!) === "That's not here any more.");
    bridge.close();
  });

  test("voice mode offers and runs only the agent's tools", async ({ mount, tools }) => {
    const allowed = uniqueName("track_order");
    const other = uniqueName("delete_account");
    tools.mock(allowed, async () => "On its way.");
    const forbidden = tools.mock(other, async () => "Deleted.");
    const agent = defineWebAgent({ id: "shopper", instructions: "Help.", tools: [allowed] });
    const { box, element } = harness(mockAdapter([]), agent);
    mount(element);
    await until(() => !!box.current && box.current.tools.some((t) => t.name === allowed));
    const bridge = box.current!.openVoice({ language: "en", translate });
    expect(bridge.context.agent?.id).toBe("shopper");
    const names = bridge.context.tools.map((t) => t.name);
    expect(names).toContain(allowed);
    expect(names).not.toContain(other);
    const out = await bridge.context.callTool({ name: other, input: {} });
    expect(resultText(out)).toMatch(/^Error \[unavailable\]:/);
    expect(forbidden).not.toHaveBeenCalled();
    bridge.close();
  });

  test("voice mode offers and runs a sub-agent's tools itself (a hosted session cannot delegate)", async ({ mount, tools }) => {
    const own = uniqueName("get_cart");
    const sub = uniqueName("list_orders");
    tools.mock(own, async () => "Empty.");
    const listOrders = tools.mock(sub, async () => "Order 1016.");
    const orders = defineWebAgent({ id: "orders", instructions: "Orders.", tools: [sub] });
    const agent = defineWebAgent({ id: "shopper", instructions: "Help.", tools: [own], agents: [orders] });
    const { box, element } = harness(mockAdapter([]), agent);
    mount(element);
    await until(() => !!box.current && box.current.tools.some((t) => t.name === own));
    const bridge = box.current!.openVoice({ language: "en", translate });
    const names = bridge.context.tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining([own, sub]));
    expect(names).not.toContain("delegate_to_orders");
    expect(resultText(await bridge.context.callTool({ name: sub, input: {} }))).toBe("Order 1016.");
    expect(listOrders).toHaveBeenCalledOnce();
    bridge.close();
  });

  test("after voice mode ends, a typed follow-up sends the voice turns to the model as earlier messages", async ({ mount }) => {
    const adapter = mockAdapter([text("Twelve euros.")]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const voice = mockVoice([{ say: "what's in my cart?" }, { reply: "Two mugs." }]);
    const session = voice.start(bridge.context);
    await voice.lastSession!.played;
    session.end();
    await session.ended;
    bridge.close();
    await until(() => box.current!.messages.length === 2);
    box.current!.send("and the total?");
    await until(() => adapter.requests.length === 1);
    expect(adapter.requests[0]!.messages.map((m) => [m.role, textOf(m)])).toEqual([
      ["user", "what's in my cart?"],
      ["assistant", "Two mugs."],
      ["user", "and the total?"],
    ]);
  });

  test("a dropped connection ends the session and keeps the messages", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const voice = mockVoice([{ say: "hi" }, { reply: "Hello." }, { end: "disconnected" }]);
    const session = voice.start(bridge.context);
    expect(await session.ended).toEqual({ reason: "disconnected" });
    bridge.close();
    await sleep(50);
    expect(box.current!.messages.map(textOf)).toEqual(["hi", "Hello."]);
    expect(box.current!.status).not.toBe("error");
  });

  test("a tool still running when the connection drops finishes on the page and its card shows the result", async ({ mount, tools }) => {
    const slow = uniqueName("slow_tool");
    let release!: () => void;
    tools.mock(slow, () => new Promise<string>((resolve) => (release = () => resolve("Finished after the drop."))));
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current && box.current.tools.some((t) => t.name === slow));
    const bridge = box.current!.openVoice({ language: "en", translate });
    const voice = mockVoice([]);
    const session = voice.start(bridge.context);
    const pending = bridge.context.callTool({ name: slow, input: {} });
    await until(() => toolParts(box.current!.messages)[0]?.state === "running");
    // the connection drops: the session ends and the chat lets go of it
    session.end();
    bridge.close();
    release();
    expect(resultText(await pending)).toBe("Finished after the drop.");
    await until(() => toolParts(box.current!.messages)[0]?.state === "done");
    expect(resultText(toolParts(box.current!.messages)[0]!.output!)).toBe("Finished after the drop.");
  });

  test("the cascade's turn is a typed turn: the adapter gets the person's words as their message", async ({ mount }) => {
    const adapter = mockAdapter([text("You have two mugs.")]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const voice = mockVoice([{ say: "what's in my cart?" }], { mode: "cascade" });
    voice.start(bridge.context);
    await voice.lastSession!.played;
    expect(voice.lastSession!.replies).toEqual([{ reason: "stop" }]);
    expect(voice.lastSession!.replyTexts).toEqual(["You have two mugs."]);
    const sent = adapter.requests[0]!.messages.at(-1)!;
    expect(sent.role).toBe("user");
    expect(sent.parts).toEqual([{ type: "text", text: "what's in my cart?" }]);
    bridge.close();
  });

  test("interrupt keeps the reply as far as it went, marks it, and the model is told on the next turn", async ({ mount }) => {
    const adapter = mockAdapter([text("One two three four five six seven eight nine ten.", { delayMs: 30 }), text("Sure.")]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const reply = bridge.context.send("count to ten");
    const heard: string[] = [];
    for await (const delta of reply.text) {
      heard.push(delta);
      if (heard.length === 2) reply.interrupt();
    }
    expect(await reply.done).toEqual({ reason: "interrupted" });
    await until(() => box.current!.status !== "streaming");
    const cut = box.current!.messages.at(-1)! as AgentMessage & { interrupted?: true };
    expect(cut.interrupted).toBe(true);
    expect(textOf(cut).startsWith("One two")).toBe(true);
    expect(textOf(cut)).not.toContain("ten.");
    const next = bridge.context.send("go on");
    await next.done;
    const last = adapter.requests[1]!.messages.at(-1)!;
    expect(last.parts[0]).toEqual({ type: "text", text: INTERRUPTED_NOTE });
    bridge.close();
  });

  test("interrupt during a tool call: the tool finishes and shows its result, the run asks the model nothing more", async ({
    mount,
    tools,
  }) => {
    const slow = uniqueName("slow_tool");
    let release!: () => void;
    tools.mock(slow, () => new Promise<string>((resolve) => (release = () => resolve("Done on the page."))));
    const adapter = mockAdapter([toolCall(slow), text("Never said.")]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current && box.current.tools.some((t) => t.name === slow));
    const bridge = box.current!.openVoice({ language: "en", translate });
    const reply = bridge.context.send("do the slow thing");
    await until(() => toolParts(box.current!.messages)[0]?.state === "running");
    reply.interrupt();
    release();
    expect(await reply.done).toEqual({ reason: "interrupted" });
    await until(() => toolParts(box.current!.messages)[0]?.state === "done");
    expect(resultText(toolParts(box.current!.messages)[0]!.output!)).toBe("Done on the page.");
    expect(adapter.requests).toHaveLength(1);
    expect(box.current!.messages.some((m) => textOf(m).includes("Never said."))).toBe(false);
    bridge.close();
  });

  test("a voice turn sent while a run streams ends that run at its next step boundary, then runs", async ({ mount }) => {
    const adapter = mockAdapter([text("A long answer that keeps going and going and going.", { delayMs: 40 }), text("Okay, stopping.")]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    box.current!.send("tell me everything");
    await until(() => box.current!.messages.length === 2 && textOf(box.current!.messages[1]!).length > 0);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const reply = bridge.context.send("stop");
    expect(await reply.done).toEqual({ reason: "stop" });
    // the reply's end is reported before React renders its last parts
    await until(() => box.current!.messages.length === 4 && box.current!.status !== "streaming");
    expect(box.current!.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(textOf(box.current!.messages[3]!)).toBe("Okay, stopping.");
    expect((box.current!.messages[1] as AgentMessage & { interrupted?: true }).interrupted).toBe(true);
    bridge.close();
  });

  // ---------- review fixes ----------

  test("a cut after the run finished (the speaker was still saying it) marks the reply, and the model is told", async ({ mount }) => {
    const adapter = mockAdapter([text("Your order ships tomorrow by courier."), text("Sure.")]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const reply = bridge.context.send("when does it ship?");
    expect(await reply.done).toEqual({ reason: "stop" });
    // the run is over; the person talks over the playback
    reply.interrupt();
    await until(() => (box.current!.messages.at(-1) as AgentMessage & { interrupted?: true }).interrupted === true);
    const next = bridge.context.send("wait, which courier?");
    await next.done;
    expect(adapter.requests[1]!.messages.at(-1)!.parts[0]).toEqual({ type: "text", text: INTERRUPTED_NOTE });
    bridge.close();
  });

  test("a voice turn never waits forever: not after an adapter that throws on its abort, not right after a run ends", async ({ mount }) => {
    let calls = 0;
    const adapter: AgentAdapter = {
      id: "throws-on-abort",
      label: "Throws on abort",
      async *run(req) {
        calls++;
        const messageId = `a${calls}`;
        yield { type: "message-start", messageId };
        if (calls === 1) {
          yield { type: "text-delta", messageId, delta: "Thinking hard" };
          // no `finish`: it throws once its signal aborts
          await new Promise<void>((_, reject) =>
            req.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
          );
        }
        yield { type: "text-delta", messageId, delta: `Answer ${calls}.` };
        yield { type: "finish", reason: "stop" };
      },
    };
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    box.current!.send("first");
    await until(() => box.current!.messages.length === 2);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const second = bridge.context.send("second");
    expect(await second.done).toEqual({ reason: "stop" });
    // sent the moment the last reply ended, before React rendered its end
    const third = bridge.context.send("third");
    expect(await third.done).toEqual({ reason: "stop" });
    await until(() => box.current!.status === "idle");
    expect(box.current!.messages.filter((m) => m.role === "user").map(textOf)).toEqual(["first", "second", "third"]);
    bridge.close();
  });

  test("a second phrase said while the first waits is kept: both go as one message, in order", async ({ mount }) => {
    const adapter = mockAdapter([
      text("A long answer that keeps going and going.", { delayMs: 40 }),
      text("Blue mug and two plates added."),
    ]);
    const { box, element } = harness(adapter);
    mount(element);
    await until(() => !!box.current);
    box.current!.send("tell me about mugs");
    await until(() => box.current!.messages.length === 2 && textOf(box.current!.messages[1]!).length > 0);
    const bridge = box.current!.openVoice({ language: "en", translate });
    const first = bridge.context.send("add the blue mug");
    const second = bridge.context.send("and two plates");
    expect(await first.done).toEqual({ reason: "aborted" });
    expect(await second.done).toEqual({ reason: "stop" });
    // the typed reply both phrases cut short is noted first (R-VOICE-6), then the two phrases, in order
    expect(adapter.requests[1]!.messages.at(-1)!.parts).toEqual([
      { type: "text", text: INTERRUPTED_NOTE },
      { type: "text", text: "add the blue mug and two plates" },
    ]);
    await until(() => box.current!.messages.length === 4 && box.current!.status !== "streaming");
    expect(textOf(box.current!.messages.at(-2)!)).toBe("add the blue mug and two plates");
    bridge.close();
  });

  test("a new conversation tells the voice session (onReset), so a reply still being said stops", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    let resets = 0;
    bridge.onReset(() => resets++);
    box.current!.reset();
    expect(resets).toBe(1);
    bridge.close();
    box.current!.reset();
    expect(resets).toBe(1);
  });

  test("after close: calls are refused, the cascade's reply ends at once, nothing is written", async ({ mount }) => {
    const { box, element } = harness(mockAdapter([]));
    mount(element);
    await until(() => !!box.current);
    const bridge = box.current!.openVoice({ language: "en", translate });
    bridge.close();
    expect(resultText(await bridge.context.callTool({ name: "anything", input: {} }))).toMatch(/^Error \[cancelled\]:/);
    expect(await bridge.context.send("hello").done).toEqual({ reason: "aborted" });
    bridge.context.transcript.user("hello", { final: true });
    await sleep(30);
    expect(box.current!.messages).toEqual([]);
  });
});
