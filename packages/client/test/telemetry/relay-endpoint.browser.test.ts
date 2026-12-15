/**
 * The relay under the provider's `endpoint` (task 2.2, R-EXP-8, R-MAN-4): with no exporter given, `observeAgents()`
 * posts the page's spans to the agent server's `{endpoint}/telemetry` (`endpoint="/agents"` here, as
 * `<WebAgentsProvider endpoint="/agents">` sets it), and sends nothing when the manifest says telemetry is off.
 */
import { defineWebAgent } from "@webmcp-agents/core/agent";
import { type AgentServerManifest, createAgentServerClient, provideAgentServer } from "@webmcp-agents/core/agent-server";
import { expect, test } from "@webmcp-agents/core/testing";
import { mockAdapter, text } from "../../src/testing";
import { afterEach, describe } from "vitest";
import { observeAgents } from "../../src/telemetry";

const agent = defineWebAgent({ id: "relayed", instructions: "Answer." });

/** The page's agent server at `/agents`: every request recorded. */
function page(telemetry: boolean) {
  const seen: string[] = [];
  const manifest: AgentServerManifest = {
    version: 1,
    agents: [],
    chat: { enabled: true },
    transcription: { enabled: false },
    speech: { enabled: false },
    realtime: { enabled: false },
    telemetry: { enabled: telemetry },
    session: { required: false },
  };
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input), location.origin).pathname;
    seen.push(`${init.method ?? "GET"} ${path}`);
    return path === "/agents" ? Response.json(manifest) : new Response(null, { status: 202 });
  }) as typeof globalThis.fetch;
  return { seen, release: provideAgentServer(createAgentServerClient({ endpoint: "/agents", explicit: true, fetch })) };
}

let release: (() => void) | undefined;
afterEach(() => {
  release?.();
  release = undefined;
});

describe("the relay from the provider's endpoint (R-EXP-8)", () => {
  test("spans go to {endpoint}/telemetry, with no URL given", async () => {
    const net = page(true);
    release = net.release;
    const stop = observeAgents();
    await agent.invoke("Hi.", { llm: mockAdapter([text("Hello.")]) });
    await stop.flush();
    await expect.poll(() => net.seen).toEqual(["GET /agents", "POST /agents/telemetry"]);
    stop();
  });

  test("telemetry off on the server: nothing is sent", async () => {
    const net = page(false);
    release = net.release;
    const stop = observeAgents();
    await agent.invoke("Hi.", { llm: mockAdapter([text("Hello.")]) });
    await stop.flush();
    await new Promise((r) => setTimeout(r, 50));
    expect(net.seen).toEqual(["GET /agents"]);
    stop();
  });
});
