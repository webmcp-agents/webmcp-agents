/**
 * The agent server's `telemetry` option (task 1.13, R-SRV-10, R-EXP-8 server side): one layer exports the server's
 * spans for every feature and serves the browser's relay at `POST <base>/telemetry`; the manifest says it is on.
 * Without it, `/telemetry` is 404 and the manifest says it is off.
 */
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { createWebMCPAgentServer } from "@webmcp-agents/server";
import { mockTranscriptionModel, transcriptionRequest } from "@webmcp-agents/server/testing";
import { chatRequest, mockModel, readChatStream, text } from "@webmcp-agents/server/testing";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { otlpBody } from "../../src/telemetry/browser/exporters";
import type { SpanRecord } from "../../src/telemetry/browser/types";
import { defineObservability } from "../../../server/src/observability";

const BASE = "http://localhost/api/agents";
const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const RUN_SPAN = "00f067aa0ba902b7";

const runSpan = (): SpanRecord => ({
  name: "invoke_agent shopper",
  traceId: TRACE_ID,
  spanId: RUN_SPAN,
  startTime: 1_764_000_000_000,
  endTime: 1_764_000_001_500,
  attributes: { "gen_ai.operation.name": "invoke_agent", "webmcp.conversation.id": "conv-s", "webmcp.run.id": "run-s" },
  events: [],
  status: { code: "unset" },
});

/** The page's spans as `observeAgents` posts them: JSON, with the page's Origin (and its session cookie, when on). */
const spansRequest = (headers: Record<string, string> = {}) =>
  new Request(`${BASE}/telemetry`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: new URL(BASE).origin, ...headers },
    body: JSON.stringify(otlpBody({ "service.name": "shop.example" }, [runSpan()])),
  });

function serverWithTelemetry(extra: Parameters<typeof createWebMCPAgentServer>[0] = {}) {
  const memory = new InMemorySpanExporter();
  const telemetry = defineObservability({ serviceName: "field-store", exporters: [memory], env: {} });
  const server = createWebMCPAgentServer({
    models: { fast: mockModel([text("Hello.")]) },
    voice: { transcription: { model: mockTranscriptionModel(["Add two mugs."]) } },
    session: false,
    env: {},
    telemetry,
    ...extra,
  });
  return { server, memory, telemetry };
}

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("the telemetry option (R-SRV-10)", () => {
  test("the manifest says it is on, and the relay accepts the page's spans into the exporter", async () => {
    const { server, memory, telemetry } = serverWithTelemetry();
    expect(server.manifest.telemetry).toEqual({ enabled: true });
    const res = await server.fetch(spansRequest());
    expect(res.status).toBe(202);
    await telemetry.flush();
    const relayed = memory.getFinishedSpans().find((s) => s.name === "invoke_agent shopper");
    expect(relayed?.spanContext()).toMatchObject({ traceId: TRACE_ID, spanId: RUN_SPAN });
  });

  test("chat and transcription requests produce server spans through the same layer", async () => {
    const { server, memory, telemetry } = serverWithTelemetry();
    const traceparent = `00-${TRACE_ID}-${RUN_SPAN}-01`;
    await readChatStream(await server.fetch(chatRequest({ messages: ["hi"] }, { url: `${BASE}/chat`, headers: { traceparent } })));
    expect((await server.fetch(transcriptionRequest({ url: `${BASE}/transcribe`, headers: { traceparent } }))).status).toBe(200);
    await telemetry.flush();
    const names = memory.getFinishedSpans().map((s) => s.name);
    expect(names.some((n) => n.startsWith("chat "))).toBe(true);
    expect(names).toContain("transcription mock/mock-transcription");
  });

  test("with sessions on, the relay needs the session the manifest started, and never spends the limits", async () => {
    const { server, memory, telemetry } = serverWithTelemetry({ session: { secret: "s".repeat(32) }, limits: { perMinute: 1 } });
    expect((await server.fetch(spansRequest())).status).toBe(401);
    const cookie = (await server.fetch(new Request(BASE))).headers.get("set-cookie")!.split(";")[0]!;
    for (let i = 0; i < 3; i++) expect((await server.fetch(spansRequest({ cookie }))).status).toBe(202);
    await telemetry.flush();
    expect(memory.getFinishedSpans().filter((s) => s.name === "invoke_agent shopper")).toHaveLength(3);
  });

  test("without it: the manifest says off and /telemetry is 404", async () => {
    const server = createWebMCPAgentServer({ models: { fast: mockModel([text("Hello.")]) }, session: false, env: {} });
    expect(server.manifest.telemetry).toEqual({ enabled: false });
    expect((await server.fetch(spansRequest())).status).toBe(404);
  });
});
