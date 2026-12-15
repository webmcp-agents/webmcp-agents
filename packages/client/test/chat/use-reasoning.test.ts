import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createTranslator } from "../../src/chat/customize/translate";
import { type ReasoningState, reasoningTitle, type UseReasoningOptions, useReasoning } from "../../src/chat/hooks/use-reasoning";

const t = createTranslator({}, "en");
let captured!: ReasoningState;

/** Calls the hook with its options and keeps what it returned. */
function Probe({ options }: { options: UseReasoningOptions }) {
  captured = useReasoning(options);
  return null;
}

/** One server render of the hook (no effects run: what a first render, or a restored conversation, sees). */
const reasoning = (options: UseReasoningOptions): ReasoningState => {
  renderToString(createElement(Probe, { options }));
  return captured;
};

describe("reasoningTitle (design D16)", () => {
  it("says the model is thinking while it streams", () => {
    expect(reasoningTitle({ streaming: true, durationMs: undefined, open: false }, t)).toBe("Thinking");
  });

  it("says how long it thought, in whole seconds, plural-aware", () => {
    expect(reasoningTitle({ streaming: false, durationMs: 1200, open: false }, t)).toBe("Thought for 1 second");
    expect(reasoningTitle({ streaming: false, durationMs: 5400, open: true }, t)).toBe("Thought for 5 seconds");
    expect(reasoningTitle({ streaming: false, durationMs: 300, open: false }, t)).toBe("Thought for a moment");
  });

  it("falls back to Show / Hide reasoning without a duration (a restored conversation)", () => {
    expect(reasoningTitle({ streaming: false, durationMs: undefined, open: false }, t)).toBe("Show reasoning");
    expect(reasoningTitle({ streaming: false, durationMs: undefined, open: true }, t)).toBe("Hide reasoning");
  });
});

describe("useReasoning", () => {
  it("is closed by default, streaming or not", () => {
    expect(reasoning({ text: "Let me look", streaming: true }).open).toBe(false);
    expect(reasoning({ text: "Let me look", streaming: false }).open).toBe(false);
  });

  it("has no duration for thoughts it never saw stream (restored)", () => {
    const state = reasoning({ text: "Old thoughts", streaming: false });
    expect(state.durationMs).toBeUndefined();
    expect(state.title).toBe("Show reasoning");
    expect(state.hasText).toBe(true);
  });

  it("knows when there is nothing to open yet", () => {
    const state = reasoning({ text: "  ", streaming: true });
    expect(state.hasText).toBe(false);
    expect(state.title).toBe("Thinking");
  });
});
