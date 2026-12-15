import { CONFIRM_ATTR, DECLINE_ATTR } from "@webmcp-agents/core";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type ToolCallCardState, useToolCallCard } from "../../src/chat/hooks/use-tool-call-card";
import type { ToolPart } from "../../src/chat/lib/tool-step";

let captured!: ToolCallCardState;

/** Calls the hook with a part and keeps what it returned. */
function Probe({ part }: { part: ToolPart }) {
  captured = useToolCallCard(part);
  return null;
}

/** One server render of the hook (no DOM, no effects). */
const row = (over: Partial<ToolPart> = {}): ToolCallCardState => {
  const part: ToolPart = { type: "tool", id: "c1", name: "add_to_cart", input: { qty: 2 }, state: "running", ...over };
  renderToString(createElement(Probe, { part }));
  return captured;
};
const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });

describe("useToolCallCard (design D15, D17)", () => {
  it("a running call: closed, a spinner, the running status, the 0.4.0 data attributes", () => {
    const state = row();
    expect(state.open).toBe(false);
    expect(state.icon).toBe("spinner");
    expect(state.status).toBe("running");
    expect(state.data).toEqual({ "data-state": "running", "data-status": "running", "data-agent": undefined });
    expect(state.title).toBe("Running Add to cart");
    expect(state.stateLabel).toBe("Working");
    expect(state.controls).toBeUndefined();
  });

  it("a call parked on core's confirm gate: open, its question, and Confirm / Decline props that carry the markers", () => {
    const state = row({ name: "place_order", input: {}, state: "awaiting-confirmation", confirm: true, prompt: "Click Place order" });
    expect(state.open).toBe(true);
    expect(state.waiting).toBe(true);
    expect(state.prompt).toBe("Click Place order");
    expect(state.data["data-status"]).toBe("awaiting");
    expect(state.controls?.confirmProps[CONFIRM_ATTR]).toBe("place_order");
    expect(state.controls?.declineProps[DECLINE_ATTR]).toBe("place_order");
    expect(state.controls?.confirmProps.type).toBe("button");
    expect(state.promptId).toBe(`${state.stepKey}-prompt`);
  });

  it("a wait only the page can take: open, the page's question, no Confirm or Decline", () => {
    const state = row({ state: "awaiting-confirmation" });
    expect(state.open).toBe(true);
    expect(state.prompt).toBe("Confirm on the page to continue.");
    expect(state.controls).toBeUndefined();
  });

  it("a failed call: the error status and the error text as the result", () => {
    const state = row({ state: "error", error: "Error [failed]: Out of stock" });
    expect(state.status).toBe("error");
    expect(state.icon).toBe("alert");
    expect(state.result).toMatchObject({ text: "Out of stock", failed: true, long: false, expanded: false });
  });

  it("a long result is marked long (the row clamps it until asked)", () => {
    const state = row({ state: "done", output: text("y".repeat(700)) });
    expect(state.result.long).toBe(true);
    expect(state.icon).toBe("check");
  });

  it("a delegate call: flagged as an agent, its run as steps, open while a call inside waits", () => {
    const inner: ToolPart = { type: "tool", id: "p", name: "pay", input: {}, state: "awaiting-confirmation", confirm: true };
    const state = row({
      name: "delegate_to_checkout",
      input: { task: "Pay" },
      agent: { id: "checkout", messages: [{ id: "a", role: "assistant", parts: [inner] }] },
    });
    expect(state.delegate).toBe(true);
    expect(state.data["data-agent"]).toBe(true);
    expect(state.input.text).toBe("Pay");
    expect(state.nested).toEqual([{ kind: "tool", part: inner }]);
    expect(state.open).toBe(true);
    // the row itself does not wait: its question and buttons are the nested call's
    expect(state.waiting).toBe(false);
  });
});
