/**
 * The voice engines under the provider's `endpoint` (task 2.2, R-MAN-1, R-MAN-4): given no URL of their own, the
 * transcriber, the speaker and realtime voice derive theirs from the page's agent server (`endpoint="/agents"` here,
 * as `<WebAgentsProvider endpoint="/agents">` sets it), read their availability from its manifest (no per-feature
 * `GET`), and an engine's own `endpoint` still wins, with a development warning.
 */
import {
  type AgentServerManifest,
  createAgentServerClient,
  DEPRECATIONS_ON,
  provideAgentServer,
  resetDeprecations,
} from "@webmcp-agents/core/agent-server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { voiceRoute } from "../src/cloud/agent-server";
import { createCloudSpeaker } from "../src/cloud/speaker/cloud-speaker";
import { createCloudTranscriber } from "../src/cloud/transcriber";

const manifest: AgentServerManifest = {
  version: 1,
  agents: [],
  chat: { enabled: true, models: ["fast"], default: "fast" },
  transcription: { enabled: true, maxDurationMs: 30_000 },
  speech: { enabled: false },
  realtime: { enabled: true, provider: "openai" },
  telemetry: { enabled: false },
  session: { required: false },
};

/** A 16-bit mono WAV of silence-ish samples. */
function wav(): ArrayBuffer {
  const buffer = new ArrayBuffer(48);
  const view = new DataView(buffer);
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 40, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, 4, true);
  view.setInt16(44, 1000, true);
  return buffer;
}

/** The page's agent server at `/agents`, every request recorded; an engine's own fetch records too. */
function page() {
  const seen: string[] = [];
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input), location.origin).pathname;
    seen.push(`${init.method ?? "GET"} ${path}`);
    if (path === "/agents") return Response.json(manifest);
    if (path === "/agents/transcribe") return Response.json({ text: "Two mugs." });
    if (path === "/agents/speech") return new Response(wav(), { headers: { "content-type": "audio/wav" } });
    return Response.json({ error: "not_found" }, { status: 404 });
  }) as typeof globalThis.fetch;
  const release = provideAgentServer(createAgentServerClient({ endpoint: "/agents", explicit: true, fetch }));
  return { seen, fetch, release };
}

/** One second of a tone, then silence: one phrase to the energy detector. */
async function* phrase(): AsyncGenerator<Float32Array> {
  const rate = 16_000;
  for (let at = 0; at < rate * 1.8; at += 512) {
    const frame = new Float32Array(512);
    if (at < rate) for (let k = 0; k < 512; k++) frame[k] = 0.3 * Math.sin((2 * Math.PI * 220 * (at + k)) / rate);
    yield frame;
  }
}

let release: (() => void) | undefined;
afterEach(() => {
  release?.();
  release = undefined;
  delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
  resetDeprecations();
  vi.restoreAllMocks();
});

describe("voice engines under the provider's endpoint", () => {
  it("send every request under it, with availability from the manifest", async () => {
    const net = page();
    release = net.release;
    // the engines' own fetch is never used for the server's routes
    const own = vi.fn(globalThis.fetch);
    const transcriber = createCloudTranscriber({ fetch: own });
    transcriber.subscribe?.(() => {});
    transcriber.status?.();
    const texts: string[] = [];
    for await (const chunk of transcriber.listen({ audio: phrase(), language: "en", signal: new AbortController().signal }))
      texts.push(chunk.text);
    expect(texts).toEqual(["Two mugs."]);

    // the manifest says speech is off: the speaker says so before any request
    const speaker = createCloudSpeaker({ fetch: own });
    speaker.subscribe?.(() => {});
    speaker.status?.();
    await vi.waitFor(() => expect(speaker.status?.()).toMatchObject({ state: "unavailable", code: "voice_not_configured" }));

    expect(await voiceRoute("realtime", undefined, "/api/realtime", own, "createRealtimeVoice").url()).toBe("/agents/realtime");
    expect(await (await voiceRoute("realtime", undefined, "/api/realtime", own, "createRealtimeVoice").info({})).json()).toEqual({
      enabled: true,
    });

    expect(own).not.toHaveBeenCalled();
    expect(net.seen).toEqual(["GET /agents", "POST /agents/transcribe"]);
    expect(net.seen.every((r) => r.split(" ")[1]!.startsWith("/agents"))).toBe(true);
  });

  it("speak through it when the server offers speech", async () => {
    const net = page();
    release = net.release;
    manifest.speech.enabled = true;
    try {
      const speaker = createCloudSpeaker();
      const said: string[] = [];
      for await (const chunk of speaker.speak({ text: "Done.", language: "en", signal: new AbortController().signal }))
        said.push(chunk.text ?? "");
      expect(said).toEqual(["Done."]);
      expect(net.seen).toEqual(["GET /agents", "POST /agents/speech"]);
    } finally {
      manifest.speech.enabled = false;
    }
  });

  it("an engine's own `endpoint` still wins, and warns once in development", async () => {
    const net = page();
    release = net.release;
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const own = vi.fn(async () => new Response(wav(), { headers: { "content-type": "audio/wav" } })) as unknown as typeof fetch;
    const speaker = createCloudSpeaker({ endpoint: "/api/tts", fetch: own });
    createCloudSpeaker({ endpoint: "/api/tts", fetch: own });
    for await (const _ of speaker.speak({ text: "Done.", language: "en", signal: new AbortController().signal })) {
      // one chunk
    }
    expect(vi.mocked(own).mock.calls.map((c) => String(c[0]))).toContain("/api/tts");
    expect(net.seen).toEqual([]);
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
      "[webmcp-agents] createCloudSpeaker({ endpoint }) is deprecated: set the provider's `endpoint` once (<WebAgentsProvider endpoint>): every engine derives its URL from it. See /docs/more/migration#engine-endpoint",
    ]);
  });
});
