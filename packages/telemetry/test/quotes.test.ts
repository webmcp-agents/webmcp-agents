/**
 * Quoted page text in the exported spans (group 4, R-RED-8): a quote is the person's content like their own words.
 * With content recording off nothing of it is exported; with it on, it goes through the same redaction, so a card
 * number someone quoted from the page is masked.
 */
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import type { AgentMessage } from "@webmcp-agents/chat";
import { createChatHandler } from "@webmcp-agents/chat/server";
import { chatRequest, mockModel, readChatStream, text } from "@webmcp-agents/testing/server";
import { describe, expect, test } from "vitest";
import { defineObservability } from "../src/server";

const TRACEPARENT = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
const QUOTED = "Saved card 4242 4242 4242 4242, Stoneware mug";

/** A message quoting a passage with a card number in it, as the session sends it. */
const message: AgentMessage = {
  id: "u1",
  role: "user",
  parts: [
    { type: "quote", text: QUOTED, source: { path: "/account/billing-canary" } },
    { type: "text", text: "is this the mug?" },
  ],
};

/** One quoted turn through the handler with the layer recording as asked; every span's name, attributes and events. */
async function exported(record: boolean): Promise<string> {
  const memory = new InMemorySpanExporter();
  const observability = defineObservability({ exporters: [memory], recordInputs: record, recordOutputs: record, env: {} });
  const handler = createChatHandler({ model: mockModel([text("It is.")]), observability });
  const res = await handler(chatRequest({ messages: [message] }, { headers: { traceparent: TRACEPARENT } }));
  expect(res.status).toBe(200);
  await readChatStream(res);
  await observability.flush();
  const spans = memory.getFinishedSpans();
  expect(spans.length).toBeGreaterThan(0);
  return JSON.stringify(spans.map((s) => ({ name: s.name, attributes: s.attributes, events: s.events })));
}

describe("quotes in spans (R-RED-8)", () => {
  test("content off: no quote text and no quoted page in any span or event", async () => {
    const dump = await exported(false);
    expect(dump).not.toContain("Stoneware");
    expect(dump).not.toMatch(/4242/);
    expect(dump).not.toContain("billing-canary");
    expect(dump).not.toContain("<quote");
  });

  test("content on: the quote is recorded as quoted data, with the card number masked", async () => {
    const dump = await exported(true);
    expect(dump).toContain("Stoneware mug");
    expect(dump).toContain("quote");
    expect(dump).not.toMatch(/4242\s?4242\s?4242\s?4242/);
    expect(dump).not.toMatch(/4242/);
  });
});
