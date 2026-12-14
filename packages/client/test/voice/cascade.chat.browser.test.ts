/**
 * The cascade over the chat's real session (9.3, 9.4, 9.5): `<AgentChat voice={createCascadeVoice(…)}>` with a
 * `mockTranscriber` for the person's words, a `mockSpeaker` for the agent's, and a `mockAdapter` for the model. The
 * person starts voice mode with a trusted press on the chat's voice button (R-VOICE-1).
 *
 * Runs in the `voice:chat` project (the full testing setup: the polyfill, the guard), not `voice:browser`.
 */
import type { AgentAdapter, AgentRunRequest, AgentStreamPart, ToolOutput, VoiceContext } from "../../src";
import type { AgentChatProps } from "../../src/chat";
import { CONFIRM_ATTR, defineWebTool, installAgentVisuals, registerWebTool } from "@webmcp-agents/core";
import { fixture, modelContext, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockSpeaker, mockTranscriber, type RenderedChat, renderChat } from "../../src/testing";
import { afterEach, beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { createCascadeVoice } from "../../src/voice/cascade";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The text of the last user message a request carries. */
const lastUserText = (req: Pick<AgentRunRequest, "messages">): string => {
  const message = [...req.messages].reverse().find((m) => m.role === "user");
  return (message?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join("");
};

/** Render the chat with voice mode on `voice`, and press its voice button like the person would. */
async function startVoice(adapter: AgentAdapter, voice: ReturnType<typeof createCascadeVoice>): Promise<RenderedChat> {
  // `voice` lands on AgentChatProps in group 9's second turn
  const chat = await renderChat({ adapter, props: { voice } as Partial<AgentChatProps> });
  await until(() => !!chat.part("voiceButton"), 2000, "the voice button");
  await userEvent.click(chat.part("voiceButton")!);
  await until(() => chat.part("voice")?.hasAttribute("data-active") ?? false, 2000, "voice mode on");
  return chat;
}

/** `voice` with every phrase it sends to the conversation recorded (what it heard and passed on, before any run). */
function recordingSends(voice: ReturnType<typeof createCascadeVoice>) {
  const sent: string[] = [];
  const engine = Object.assign(Object.create(voice) as typeof voice, {
    start: (context: VoiceContext) =>
      voice.start(
        Object.assign(Object.create(context) as VoiceContext, {
          send: (text: string) => {
            sent.push(text);
            return context.send(text);
          },
        }),
      ),
  });
  return { engine, sent };
}

/** The chat's message bubbles, as `[role, text]`. */
const bubbles = (chat: RenderedChat): [string, string][] =>
  chat.parts("message").map((el) => [el.dataset.role ?? "", (el.textContent ?? "").trim()]);

describe("the cascade in the chat", () => {
  let visuals: ReturnType<typeof installAgentVisuals> | undefined;
  beforeAll(() => modelContext());
  afterEach(() => {
    visuals?.destroy();
    visuals = undefined;
  });

  test("a finished phrase is the person's message, and the reply is spoken sentence by sentence", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker();
    const adapter = mockAdapter(async function* (req) {
      yield { type: "message-start", messageId: "a1" };
      for (const delta of ["You have ", "two mugs. ", "Anything else?"]) {
        await sleep(10);
        yield { type: "text-delta", messageId: "a1", delta };
      }
      yield { type: "finish", reason: "stop" };
      void req;
    });
    const chat = await startVoice(adapter, createCascadeVoice({ transcriber, speaker }));
    expect(transcriber.microphoneOpens).toBe(1);
    transcriber.say("what is in my cart");
    await until(() => speaker.speeches[0]?.sentences.length === 2, 3000, "the spoken reply");
    expect(speaker.speeches[0]!.sentences).toEqual(["You have two mugs.", "Anything else?"]);
    expect(adapter.requests).toHaveLength(1);
    expect(lastUserText(adapter.requests[0]!)).toBe("what is in my cart");
    // the transcript is the conversation: the same two messages a typed turn makes
    await until(() => bubbles(chat).length === 2, 2000, "two messages");
    expect(bubbles(chat)[0]![0]).toBe("user");
    expect(bubbles(chat)[0]![1]).toContain("what is in my cart");
    // the person ends it: the microphone is released
    await userEvent.click(chat.part("voiceButton")!);
    await until(() => !transcriber.microphoneOpen, 2000, "the microphone released");
    expect(speaker.playbacks[0]!.closed).toBe(true);
  });

  test("talking over a reply stops it at once; a tool already running finishes", async ({ tools }) => {
    const name = uniqueName("slow_lookup");
    let finished = false;
    tools.mock(name, { description: "Looks something up slowly." }, async () => {
      await sleep(300);
      finished = true;
      return "Found it.";
    });
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 80 });
    let output: ToolOutput | undefined;
    const adapter = mockAdapter(async function* (req): AsyncGenerator<AgentStreamPart> {
      yield { type: "message-start", messageId: `m${req.messages.length}` };
      if (lastUserText(req) === "look it up") {
        yield { type: "text-delta", messageId: `m${req.messages.length}`, delta: "Looking that up now. " };
        yield { type: "tool-call", messageId: `m${req.messages.length}`, id: "c1", name, input: {} };
        output = await req.callTool({ id: "c1", name, input: {} });
        yield { type: "tool-result", id: "c1", output };
        yield { type: "text-delta", messageId: `m${req.messages.length}`, delta: "It is in aisle four. That is all." };
      } else {
        yield { type: "text-delta", messageId: `m${req.messages.length}`, delta: "Sure." };
      }
      yield { type: "finish", reason: "stop" };
    });
    await startVoice(adapter, createCascadeVoice({ transcriber, speaker }));
    transcriber.say("look it up");
    await until(() => speaker.speeches[0]?.sentences.includes("Looking that up now.") ?? false, 3000, "the first sentence");
    // the person talks while the tool runs
    transcriber.say({ partials: ["never"], final: "never mind" });
    await until(() => finished, 3000, "the tool finishing");
    // its answer reaches the run once the page's tools have settled
    await until(() => output !== undefined, 3000, "the tool's answer");
    expect(resultTextOf(output)).toBe("Found it.");
    await until(() => adapter.requests.length === 2, 3000, "the new turn");
    // the person's words, after the note that the reply they talked over was cut short (R-VOICE-6)
    expect(lastUserText(adapter.requests[1]!)).toMatch(/^\(The user interrupted your previous reply[\s\S]*never mind$/);
    // the words after the tool were never spoken
    const said = speaker.speeches.flatMap((s) => s.sentences);
    expect(said).not.toContain("It is in aisle four.");
    await until(() => speaker.speeches.some((s) => s.sentences.includes("Sure.")), 3000, "the new reply spoken");
  });

  test("“yes, confirm” is a message, not a confirmation: the order waits for the click in the chat (9.5)", async ({ user }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const name = uniqueName("place_order");
    fixture('<button type="button">Place order</button>');
    let executed = 0;
    const off = registerWebTool(
      defineWebTool({
        id: name,
        title: "Place order",
        description: "Place the order. Waits for the person's confirmation.",
        requireConfirmation: true,
        execute: () => {
          executed++;
          return "Order placed.";
        },
      }),
    );
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker();
    let output: ToolOutput | undefined;
    const adapter = mockAdapter(async function* (req): AsyncGenerator<AgentStreamPart> {
      const id = `m${req.messages.length}`;
      yield { type: "message-start", messageId: id };
      if (lastUserText(req) === "place the order") {
        yield { type: "tool-call", messageId: id, id: "c1", name, input: {} };
        output = await req.callTool({ id: "c1", name, input: {} });
        yield { type: "tool-result", id: "c1", output };
        yield { type: "text-delta", messageId: id, delta: "Your order is placed." };
      } else {
        yield { type: "text-delta", messageId: id, delta: "Okay." };
      }
      yield { type: "finish", reason: "stop" };
    });
    const { engine, sent } = recordingSends(createCascadeVoice({ transcriber, speaker }));
    const chat = await startVoice(adapter, engine);
    transcriber.say("place the order");
    await until(() => !!chat.host.querySelector(`[${CONFIRM_ATTR}="${name}"]`), 5000, "the Confirm button");
    // the needs-a-click line is spoken once
    const lines = () => speaker.speeches.flatMap((s) => s.sentences).filter((s) => /place order/i.test(s));
    await until(() => lines().length >= 1, 2000, "the needs-a-click line");

    // the person says yes: it is sent as their message (queued behind the parked run: a gate is not a step boundary,
    // R-VOICE-2), and the gate keeps waiting
    transcriber.say("yes, confirm");
    await until(() => sent.includes("yes, confirm"), 3000, "the spoken yes");
    await sleep(500);
    expect(executed).toBe(0);
    expect(output).toBeUndefined();
    expect(chat.host.querySelector(`[${CONFIRM_ATTR}="${name}"]`)).not.toBeNull();
    expect(lines()).toHaveLength(1);

    // only the chat's Confirm (a trusted click) runs it
    await user.confirmInChat(name);
    await until(() => executed === 1, 3000, "the order placed");
    await until(() => output !== undefined, 3000, "the tool's answer");
    expect(resultTextOf(output)).toBe("Order placed.");
    // the reply it waited behind was cut by the phrase, so the note leads it (R-VOICE-6)
    await until(() => adapter.requests.some((r) => lastUserText(r).endsWith("yes, confirm")), 3000, "the queued turn");
    await until(
      () => bubbles(chat).some(([role, text]) => role === "user" && text.includes("yes, confirm")),
      3000,
      "the spoken yes as a message",
    );
    expect(executed).toBe(1);
    off();
  });

  test("Escape ends voice mode and releases the microphone", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker();
    const chat = await startVoice(mockAdapter([]), createCascadeVoice({ transcriber, speaker }));
    expect(transcriber.microphoneOpen).toBe(true);
    await userEvent.keyboard("{Escape}");
    await until(() => !transcriber.microphoneOpen, 2000, "the microphone released");
    expect(chat.part("voiceButton")?.getAttribute("data-state")).toBe("idle");
  });

  test("taking the chat down mid-turn releases the microphone and closes playback", async () => {
    const transcriber = mockTranscriber([]);
    const speaker = mockSpeaker({ sentenceMs: 200 });
    const adapter = mockAdapter(async function* () {
      yield { type: "message-start", messageId: "a1" };
      yield { type: "text-delta", messageId: "a1", delta: "A long answer. With two sentences." };
      yield { type: "finish", reason: "stop" };
    });
    const chat = await startVoice(adapter, createCascadeVoice({ transcriber, speaker }));
    transcriber.say("tell me");
    await until(() => speaker.playbacks[0]?.playing() ?? false, 3000, "speaking");
    chat.unmount();
    await until(() => !transcriber.microphoneOpen, 2000, "the microphone released");
    expect(speaker.playbacks[0]!.closed).toBe(true);
  });
});

/** A tool output's text. */
function resultTextOf(output: ToolOutput | undefined): string {
  return (output?.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("");
}
