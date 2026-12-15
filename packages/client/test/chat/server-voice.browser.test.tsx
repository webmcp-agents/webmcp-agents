/**
 * Voice from the agent server's manifest (task 2.5, R-STT-1, R-TTS-1, R-VOICE-1): under `<WebAgentsProvider
 * endpoint="/agents">` the chat offers dictation, read-aloud and voice mode with no engine passed, each because the
 * manifest enables it, and its requests go to the server's routes. An engine the app passes wins. A realtime provider
 * whose package is missing is named in the console and leaves voice mode unavailable.
 */
import type { AgentServerManifest } from "@webmcp-agents/core/agent-server";
import { WebAgentsProvider } from "../../src/react";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/core/testing";
import { mockAdapter, mockTranscriber, renderChat, text } from "../../src/testing";
import { mockSpeechServer } from "@webmcp-agents/server/testing";
import type { Experimental_RealtimeModel } from "ai";
import { createElement, type ReactNode, useRef, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import "../../src/chat/styles/chat.css";
import { render } from "vitest-browser-react";
import { useAgentChat } from "../../src/chat/session/use-agent-chat";
import { type ReadAloudControls, useReadAloud } from "../../src/chat/voice/read-aloud";
import { REALTIME_PROVIDERS } from "../../src/chat/voice/realtime-provider";
import { type DictationControls, useDictation } from "../../src/chat/voice/use-dictation";
import { useVoiceMode, type VoiceModeControls } from "../../src/chat/voice/voice-mode/use-voice-mode";

type Chat = Awaited<ReturnType<typeof renderChat>>;

const manifestWith = (voice: Partial<Pick<AgentServerManifest, "transcription" | "speech" | "realtime">>): AgentServerManifest => ({
  version: 1,
  agents: [],
  chat: { enabled: true, models: [], default: "" },
  transcription: { enabled: false },
  speech: { enabled: false },
  realtime: { enabled: false },
  telemetry: { enabled: false },
  session: { required: false },
  ...voice,
});

/** A tone, as the microphone: the cloud transcriber hears speech and posts it when dictation stops. */
function toneStream(): MediaStream {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const destination = context.createMediaStreamDestination();
  oscillator.frequency.value = 440;
  oscillator.connect(destination);
  oscillator.start();
  return destination.stream;
}

/**
 * The page's agent server at `/agents`: the manifest, then the speech routes on the testing kit's in-memory handlers;
 * every request to `/agents…` recorded. Anything else goes to the real `fetch`.
 */
function agentServer(manifest: AgentServerManifest) {
  const speech = mockSpeechServer({ endpoint: "/agents", transcripts: ["add two mugs"] });
  const seen: string[] = [];
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
    if (!url.pathname.startsWith("/agents")) return real(input, init);
    const method = init.method ?? (input instanceof Request ? input.method : "GET");
    seen.push(`${method} ${url.pathname}`);
    if (url.pathname === "/agents") return Response.json(manifest);
    if (url.pathname === "/agents/realtime") return Response.json({ error: "not_configured" }, { status: 503 });
    return speech.fetch(input, init);
  });
  vi.spyOn(navigator.mediaDevices, "getUserMedia").mockImplementation(async () => toneStream());
  return { seen };
}

/** `<WebAgentsProvider endpoint="/agents">` around the chat. */
const provider = ({ children }: { children: unknown }) =>
  createElement(WebAgentsProvider, { endpoint: "/agents", visuals: false, devtools: false }, children as ReactNode);

const box = (chat: Chat) => chat.panel.querySelector("textarea") as HTMLTextAreaElement;

describe("voice from the agent server's manifest", () => {
  const original = { ...REALTIME_PROVIDERS.openai! };
  beforeAll(() => modelContext());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    REALTIME_PROVIDERS.openai = { ...original };
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("offers nothing the manifest leaves off", async () => {
    agentServer(manifestWith({}));
    const chat = await renderChat({ adapter: mockAdapter([text("Done.")]), wrapper: provider });
    await new Promise((r) => setTimeout(r, 300));
    expect(chat.part("micButton")).toBeNull();
    expect(chat.part("voiceButton")).toBeNull();
  });

  it("dictation with no transcriber: the server's, posting to /agents/transcribe (R-STT-1)", async () => {
    const net = agentServer(manifestWith({ transcription: { enabled: true, maxDurationMs: 30_000 } }));
    const chat = await renderChat({ wrapper: provider });
    await until(() => !!chat.part("micButton"), 3000, "the microphone");
    await userEvent.click(chat.part("micButton")!);
    await until(() => chat.part("micButton")?.getAttribute("aria-pressed") === "true", 10000, "listening");
    // long enough for the capture worklet to start on a cold page and the detector to hear a phrase
    await new Promise((r) => setTimeout(r, 1500));
    await userEvent.click(chat.part("micButton")!);
    await until(() => net.seen.includes("POST /agents/transcribe"), 10000, "the phrase posted");
    await until(() => box(chat).value.includes("add two mugs"), 5000, "the words in the box");
  });

  it("read-aloud with no speaker: the server's, posting to /agents/speech (R-TTS-1)", async () => {
    const net = agentServer(manifestWith({ speech: { enabled: true } }));
    const chat = await renderChat({ adapter: mockAdapter([text("Your order is placed.")]), wrapper: provider });
    await userEvent.type(box(chat), "order it{Enter}");
    await until(() => chat.parts("readAloudButton").length === 1, 3000, "the read-aloud button");
    await userEvent.click(chat.parts("readAloudButton")[0]!);
    await until(() => net.seen.includes("POST /agents/speech"), 5000, "the sentence posted");
    await userEvent.click(chat.parts("readAloudButton")[0]!);
  });

  it("voice mode with no engine: loads the provider's package on the press and asks /agents/realtime (R-VOICE-1)", async () => {
    const net = agentServer(manifestWith({ realtime: { enabled: true, provider: "openai" } }));
    const model = vi.fn(async () => realtimeModel());
    REALTIME_PROVIDERS.openai = { package: "@ai-sdk/openai", model };
    const chat = await renderChat({ wrapper: provider });
    await until(() => !!chat.part("voiceButton"), 3000, "the voice button");
    expect(model).not.toHaveBeenCalled();
    await userEvent.click(chat.part("voiceButton")!);
    await until(() => net.seen.includes("POST /agents/realtime"), 5000, "the credential asked for");
    expect(model).toHaveBeenCalledTimes(1);
    // the route is not configured here: the session ends, voice mode is idle again
    await until(() => !chat.part("voice")?.hasAttribute("data-active"), 5000, "voice mode over");
  });

  it("an engine the app passes wins over the server's", async () => {
    const net = agentServer(manifestWith({ transcription: { enabled: true, maxDurationMs: 30_000 } }));
    const transcriber = mockTranscriber(["from the app"]);
    const chat = await renderChat({ props: { transcriber }, wrapper: provider });
    await until(() => !!chat.part("micButton"), 3000, "the microphone");
    await userEvent.click(chat.part("micButton")!);
    await until(() => box(chat).value === "from the app", 3000, "the app's words");
    await userEvent.click(chat.part("micButton")!);
    expect(transcriber.microphoneOpens).toBe(1);
    expect(net.seen).not.toContain("POST /agents/transcribe");
  });

  it("a provider package that is not installed: named in the console, voice mode unavailable (R-VOICE-1)", async () => {
    agentServer(manifestWith({ realtime: { enabled: true, provider: "openai" } }));
    REALTIME_PROVIDERS.openai = {
      package: "@ai-sdk/openai",
      model: async () => {
        throw new TypeError("Failed to resolve module specifier '@ai-sdk/openai'");
      },
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const chat = await renderChat({ wrapper: provider });
    await until(() => !!chat.part("voiceButton"), 3000, "the voice button");
    await userEvent.click(chat.part("voiceButton")!);
    await until(() => error.mock.calls.length > 0, 3000, "the console");
    expect(String(error.mock.calls[0]?.[0])).toBe('[webmcp-agents] realtime voice uses provider "openai": install @ai-sdk/openai.');
    await until(() => chat.part("voiceButton")?.getAttribute("aria-disabled") === "true", 3000, "unavailable");
    expect(chat.host.textContent).toContain("Voice mode isn't available on this page.");
  });
});

let hooks: { dictation: DictationControls; read: ReadAloudControls; voice: VoiceModeControls };

/** A custom chat: `useAgentChat` and the three hooks, given nothing but the chat (and the box, for dictation). */
function Custom({ locale }: { locale?: "en" | "es" }) {
  const chat = useAgentChat({ llm: mockAdapter([]), storageKey: false, locale });
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  hooks = {
    dictation: useDictation({ chat, value, setValue, inputRef }),
    read: useReadAloud({ chat }),
    voice: useVoiceMode({ chat }),
  };
  return <textarea ref={inputRef} aria-label="Message" value={value} onChange={(e) => setValue(e.target.value)} />;
}

describe("the voice hooks with only `chat` (task 2.6)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("each takes its engine and language from the chat and the server's manifest, with the helper values merged", async () => {
    agentServer(
      manifestWith({
        transcription: { enabled: true, maxDurationMs: 30_000 },
        speech: { enabled: true },
        realtime: { enabled: true, provider: "openai" },
      }),
    );
    await render(
      <WebAgentsProvider endpoint="/agents" visuals={false} devtools={false}>
        <Custom locale="es" />
      </WebAgentsProvider>,
    );
    await until(() => hooks.dictation.available && hooks.read.available && hooks.voice.available, 3000, "the server's engines");
    const { dictation, read, voice } = hooks;
    // the engines: the server's
    expect(dictation.transcriber).toBeDefined();
    expect(read.speaker).toBeDefined();
    expect(voice.engine?.id).toBe("realtime");
    // the language: the chat's
    expect([dictation.language, read.language, voice.language]).toEqual(["es", "es", "es"]);
    // the helper hooks' values, merged in: status, models, the download flow, the level meter's ref
    for (const controls of [dictation, read, voice]) {
      expect(controls.status?.state).toBe("ready");
      expect(Array.isArray(controls.models)).toBe(true);
      expect(typeof controls.download.ensure).toBe("function");
    }
    expect(dictation.meterRef).toHaveProperty("current");
    expect(voice.meterRef).toHaveProperty("current");
  });

  it("without a provider (no server) and no engine, none is offered", async () => {
    await render(<Custom />);
    await new Promise((r) => setTimeout(r, 200));
    expect([hooks.dictation.available, hooks.read.available, hooks.voice.available]).toEqual([false, false, false]);
    expect(hooks.dictation.language).toBe("en");
  });
});

/** A turn-based realtime model that connects with a credential, as `openai.experimental_realtime(…)` is. */
function realtimeModel(): Experimental_RealtimeModel {
  return {
    specificationVersion: "v4",
    provider: "openai",
    modelId: "gpt-realtime",
    capabilities: { conversation: "turn-based", transports: ["websocket"], connections: ["client-secret-websocket"] },
    getWebSocketConfig: ({ token, url }: { token: string; url: string }) => ({ url, protocols: [token] }),
    parseServerEvent: (raw: unknown) => raw,
    serializeClientEvent: (event: unknown) => event,
    buildSessionConfig: (config: unknown) => config,
  } as unknown as Experimental_RealtimeModel;
}
