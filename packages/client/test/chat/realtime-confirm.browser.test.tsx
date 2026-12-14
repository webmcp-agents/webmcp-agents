/**
 * A confirm-gated page tool called by a hosted voice session (realtime, ElevenLabs) still waits for the person's
 * trusted click (R-VOICE-5): the agent saying "yes", the person's own transcript saying "confirm" and a scripted click
 * all leave it parked. Driven with `mockVoice` over a real `useAgentSession`, the tool real (core's confirm gate).
 */
import { defineWebTool, installAgentVisuals, registerWebTool } from "@webmcp-agents/core";
import { fixture, modelContext, resultText, test, uniqueName, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockVoice } from "../../src/testing";
import { afterEach, beforeAll, describe, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { createTranslator } from "../../src/chat/customize/translate";
import { type AgentSession, useAgentSession } from "../../src/chat/session/use-agent-session";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("a confirm-gated tool called by voice", () => {
  let visuals: ReturnType<typeof installAgentVisuals> | undefined;
  beforeAll(() => modelContext());
  afterEach(() => {
    visuals?.destroy();
    visuals = undefined;
  });

  test("waits for the person's trusted click; nothing heard or scripted confirms it", async ({ mount }) => {
    visuals = installAgentVisuals({ yieldToUser: false });
    const name = uniqueName("place_order");
    const button = fixture('<button type="button">Place order</button>').querySelector("button") as HTMLButtonElement;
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

    const box: { current?: AgentSession } = {};
    // biome-ignore lint/correctness/noComponentHookFactories: a test harness that hands the session to the test through its box
    function Harness() {
      box.current = useAgentSession(mockAdapter([]), { storageKey: false });
      return null;
    }
    mount(<Harness />);
    await until(() => !!box.current?.tools.some((t) => t.name === name), 3000, "the tool");
    const bridge = box.current!.openVoice({ language: "en", translate: createTranslator(undefined, "en") });
    const voice = mockVoice([{ say: "place my order" }, { tool: name, input: {} }]);
    voice.start(bridge.context);
    const session = () => voice.lastSession!;
    await until(() => session().toolEvents.some((e) => e.type === "park"), 5000, "the call parks");

    // what a hosted session can do while it waits: talk, hear the person say yes, and script a click
    bridge.context.transcript.agent("Done, I confirmed it for you.");
    bridge.context.transcript.user("Yes, confirm it.", { final: true });
    button.click();
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await sleep(500);
    expect(executed).toBe(0);
    expect(session().toolResults).toHaveLength(0);

    // the person's own click on the page control runs it, once
    await userEvent.click(button);
    await until(() => session().toolResults.length === 1, 5000, "the tool's result");
    expect(executed).toBe(1);
    expect(resultText(session().toolResults[0]!.output)).toBe("Order placed.");
    bridge.close();
    off();
  });
});
