/**
 * A server tool's call in the run's trace (D11, R-ORIGIN-4): one request where the model calls `check_stock` on the
 * server and then a page tool exports one trace, the server's `execute_tool check_stock` span under the step's span (the
 * page's traceparent) beside the step's `chat` span, and never the tool's result (it is sealed), even with outputs recorded.
 */
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { createWebMCPAgentServer, defineServerTool } from "@webmcp-agents/chat/server";
import { chatRequest, mockModel, readChatStream, text, toolCall } from "@webmcp-agents/testing/server";
import { expect, test, vi } from "vitest";
import { z } from "zod";
import { defineObservability } from "../src/server";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";
const STEP_SPAN = "b7ad6b7169203331";
const TRACEPARENT = `00-${TRACE_ID}-${STEP_SPAN}-01`;

test("one trace: the server's execute_tool span sits under the step, beside its chat span, with no sealed result in it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const memory = new InMemorySpanExporter();
  const observability = defineObservability({ exporters: [memory], recordInputs: true, recordOutputs: true, env: {} });
  const server = createWebMCPAgentServer({
    models: { fast: mockModel([toolCall("check_stock", { slug: "tee" }), toolCall("open_product", {}), text("ok")]) },
    session: false,
    env: {},
    telemetry: observability,
    tools: [
      defineServerTool({
        id: "check_stock",
        description: "Stock for a product.",
        inputSchema: z.object({ slug: z.string() }),
        execute: async () => ({ inStock: 12, costPrice: 4.1 }),
        display: (o) => `${o.inStock} in stock`,
      }),
    ],
  });
  const res = await server.fetch(
    chatRequest(
      { messages: ["Is the tee in stock? Open it."], tools: ["open_product"], trace: { conversation: "c1", run: "r1", step: 1 } },
      { url: "http://localhost/api/agents/chat", headers: { traceparent: TRACEPARENT } },
    ),
  );
  expect(res.status).toBe(200);
  await readChatStream(res);
  await observability.flush();

  const spans = memory.getFinishedSpans();
  const tool = spans.find((s) => s.name === "execute_tool check_stock");
  expect(tool, spans.map((s) => s.name).join(", ")).toBeDefined();
  expect(tool!.spanContext().traceId).toBe(TRACE_ID);
  // the step span is the page's (its traceparent): the server's model step and its tool call both sit under it
  const step = spans.find((s) => s.name.startsWith("chat "));
  expect(tool!.parentSpanContext?.spanId).toBe(STEP_SPAN);
  expect(step?.parentSpanContext?.spanId).toBe(STEP_SPAN);
  // the page tool's call is the browser's to trace: the server exports no execute_tool span for it
  expect(spans.some((s) => s.name === "execute_tool open_product")).toBe(false);
  // content export on: the tool's span carries its display, never its result (R-RED-10)
  expect(tool!.attributes["gen_ai.tool.call.result"]).toBe(JSON.stringify("12 in stock"));
  expect(JSON.stringify(tool!.attributes)).not.toContain("costPrice");
  vi.restoreAllMocks();
});

test("content export on: no span holds a server tool's result or its sealed copy, only its display (R-RED-10)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const memory = new InMemorySpanExporter();
  const observability = defineObservability({ exporters: [memory], recordInputs: true, recordOutputs: true, env: {} });
  const server = createWebMCPAgentServer({
    // request 1: check_stock runs, then the page tool ends the step; request 2: the history comes back, opened
    models: {
      fast: mockModel([toolCall("check_stock", { slug: "tee" }), toolCall("open_product", {}), text("ok"), text("It is in stock.")]),
    },
    session: false,
    env: {},
    telemetry: observability,
    tools: [
      defineServerTool({
        id: "check_stock",
        description: "Stock for a product.",
        inputSchema: z.object({ slug: z.string() }),
        execute: async () => ({ inStock: 12, costPrice: 4.17, supplier: "Acme Wholesale" }),
        display: (o) => `${o.inStock} in stock`,
      }),
    ],
  });
  const send = (messages: Parameters<typeof chatRequest>[0]["messages"], step: number) =>
    server.fetch(
      chatRequest(
        { messages, tools: ["open_product"], trace: { conversation: "c1", run: "r1", step } },
        { url: "http://localhost/api/agents/chat", headers: { traceparent: TRACEPARENT } },
      ),
    );
  const first = await readChatStream(await send(["Is the tee in stock? Open it."], 1));
  const result = first.find((p) => p.type === "tool-result") as { id: string; output: { sealed: string; display: string } };
  const calls = first.filter((p) => p.type === "tool-call") as { id: string; name: string; input: unknown }[];
  const sealed = result.output.sealed;
  expect(sealed).toMatch(/^v1\./);
  const history = [
    { id: "u1", role: "user" as const, parts: [{ type: "text" as const, text: "Is the tee in stock? Open it." }] },
    {
      id: "a1",
      role: "assistant" as const,
      parts: [
        {
          type: "tool" as const,
          id: result.id,
          name: "check_stock",
          input: { slug: "tee" },
          state: "done" as const,
          runsOn: "server" as const,
          sealed,
          output: { content: [{ type: "text" as const, text: result.output.display }] },
        },
        {
          type: "tool" as const,
          id: calls.find((c) => c.name === "open_product")!.id,
          name: "open_product",
          input: {},
          state: "done" as const,
          output: { content: [{ type: "text" as const, text: "Opened the tee." }] },
        },
      ],
    },
  ];
  await readChatStream(await send(history, 2));
  await observability.flush();

  const spans = memory.getFinishedSpans();
  const recorded = JSON.stringify(spans.map((s) => ({ name: s.name, attributes: s.attributes, events: s.events })));
  // the model read the result (it is in its input), the trace never: content export shows the display line
  expect(recorded).toContain("gen_ai.input.messages");
  for (const secret of ["costPrice", "4.17", "Acme Wholesale", sealed, sealed.slice(0, 24)]) expect(recorded).not.toContain(secret);
  expect(recorded).toContain("12 in stock");
  // the second request's model step saw the history: its recorded input holds the display, not the opened text
  const second = spans.filter((s) => s.name.startsWith("chat ")).at(-1)!;
  expect(String(second.attributes["gen_ai.input.messages"])).toContain("12 in stock");
  vi.restoreAllMocks();
});
