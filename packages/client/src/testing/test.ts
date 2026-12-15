/**
 * `test` from `@webmcp-agents/core/testing`, with the fixtures that need the chat or the telemetry layer: `runs` and
 * `spans`. Each is loaded on use, so a test that destructures neither pays for nothing.
 */
import { test as base } from "@webmcp-agents/core/testing";
import { deferCleanup, once, type RunLog } from "@webmcp-agents/core/testing/internal";
import { loadChat } from "./chat-peer";
import type { SpansFixture } from "./observe-spans";

/** The fixtures this entry's `test` adds to `@webmcp-agents/core/testing`'s. */
export interface ClientFixtures {
  /**
   * Every `AgentRunEvent` of the test (the chat's, `useWebAgent`'s, `agent.invoke`'s, sub-agents'), redacted as a
   * listener sees them by default; recording stops after the test.
   */
  runs: RunLog;
  /**
   * Every browser span of the test (`observeAgents` into a memory exporter, redacted as it would be exported), with
   * `flush()` to wait for the buffered ones.
   */
  spans: SpansFixture;
}

/**
 * `test` with every kit fixture: `tools`, `events`, `user`, `mount`, `redactor`, and here `runs` and `spans`.
 *
 * @example
 * test("one trace per run", async ({ runs, spans }) => {
 *   await shopper.invoke("Add a mug", { llm: mockAdapter([toolCall("add_to_cart"), text("Added.")]) });
 *   expect(runs).toHaveCalledTools(["add_to_cart"]);
 *   expect(spans).toBeOneTrace();
 * });
 */
export const test = base.extend<ClientFixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Vitest reads the fixtures a fixture needs from this pattern
  runs: async ({}, use) => {
    // loaded on use: a test that never destructures `runs` loads no chat, and a missing React fails here with a sentence
    const [{ recordRuns }] = await Promise.all([import("./record-runs"), loadChat("The runs fixture")]);
    const log = recordRuns();
    const stop = once(() => log.stop());
    deferCleanup(stop);
    await use(log);
    await stop();
  },
  // biome-ignore lint/correctness/noEmptyPattern: see above
  spans: async ({}, use) => {
    const { observeSpans } = await import("./observe-spans");
    const spans = observeSpans();
    const stop = once(() => spans.stop());
    deferCleanup(stop);
    await use(spans);
    await stop();
  },
});
