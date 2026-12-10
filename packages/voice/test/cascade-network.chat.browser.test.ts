/**
 * R-VOICE-7 (9.6): with on-device pieces (the mocks stand in for the local transcriber and speaker: no model is ever
 * downloaded in a test) and a local adapter, a whole spoken turn — the press, the phrase, the reply, a tool call, the
 * spoken answer, the end — makes no network request: no `fetch`, no XHR, no WebSocket, no beacon.
 *
 * Runs in the `voice:chat` project.
 */
import type { AgentChatProps } from "@webmcp-agents/chat";
import { modelContext, test, uniqueName, until } from "@webmcp-agents/testing";
import { mockAdapter, mockSpeaker, mockTranscriber, renderChat } from "@webmcp-agents/testing/chat";
import { afterEach, beforeAll, expect } from "vitest";
import { userEvent } from "vitest/browser";
import { createCascadeVoice } from "../src/cascade";

/** Every request the page starts while recording, by kind and URL. */
function recordNetwork() {
  const requests: string[] = [];
  const restore: (() => void)[] = [];
  const originalFetch = window.fetch;
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(`fetch ${String(input instanceof Request ? input.url : input)}`);
    return originalFetch(input, init);
  }) as typeof fetch;
  restore.push(() => {
    window.fetch = originalFetch;
  });
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    requests.push(`xhr ${method} ${String(url)}`);
    return (open as (...args: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof open;
  restore.push(() => {
    XMLHttpRequest.prototype.open = open;
  });
  const OriginalSocket = window.WebSocket;
  window.WebSocket = class extends OriginalSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      requests.push(`websocket ${String(url)}`);
      super(url, protocols);
    }
  } as typeof WebSocket;
  restore.push(() => {
    window.WebSocket = OriginalSocket;
  });
  const beacon = navigator.sendBeacon?.bind(navigator);
  if (beacon) {
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      requests.push(`beacon ${String(url)}`);
      return beacon(url, data);
    };
    restore.push(() => {
      navigator.sendBeacon = beacon;
    });
  }
  return {
    requests,
    restore: () => {
      for (const r of restore) r();
    },
  };
}

let network: ReturnType<typeof recordNetwork> | undefined;
beforeAll(() => modelContext());
afterEach(() => {
  network?.restore();
  network = undefined;
});

test("a spoken turn with on-device pieces and a local adapter makes no network request", async ({ tools }) => {
  const name = uniqueName("cart_count");
  tools.mock(name, { description: "Counts the cart." }, async () => "2 items.");
  const transcriber = mockTranscriber([]);
  const speaker = mockSpeaker();
  const adapter = mockAdapter(async function* (req) {
    yield { type: "message-start", messageId: "a1" };
    yield { type: "tool-call", messageId: "a1", id: "c1", name, input: {} };
    const output = await req.callTool({ id: "c1", name, input: {} });
    yield { type: "tool-result", id: "c1", output };
    yield { type: "text-delta", messageId: "a1", delta: "You have two items." };
    yield { type: "finish", reason: "stop" };
  });
  const voice = createCascadeVoice({ transcriber, speaker });
  // the chat and its code are loaded before recording: what is measured is the turn, not the test page's modules
  const chat = await renderChat({ adapter, props: { voice } as Partial<AgentChatProps> });
  await until(() => !!chat.part("voiceButton"), 2000, "the voice button");

  network = recordNetwork();
  await userEvent.click(chat.part("voiceButton")!);
  transcriber.say("how many items");
  await until(() => speaker.speeches.some((s) => s.sentences.includes("You have two items.")), 3000, "the spoken answer");
  await until(() => voice.status!().state === "ready", 1000, "ready");
  await userEvent.click(chat.part("voiceButton")!);
  await until(() => !transcriber.microphoneOpen, 2000, "the end");
  expect(network.requests).toEqual([]);
});
