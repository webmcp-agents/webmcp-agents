import { LIMITS, REALTIME_BRIDGE_INSTRUCTIONS, REALTIME_BRIDGE_TOOLS } from "@webmcp-agents/chat/server";
import { describe, expect, it } from "vitest";
import { BRIDGE_INSTRUCTIONS, BRIDGE_LIMITS, BRIDGE_TOOLS } from "../src/bridge";

// chat cannot import voice, so the realtime endpoint keeps its own copy of the bridge: the two must never drift
describe("the realtime endpoint's copy of the bridge tools", () => {
  it("has the same definitions and instruction line as the voice package", () => {
    expect(REALTIME_BRIDGE_TOOLS).toEqual(BRIDGE_TOOLS);
    expect(REALTIME_BRIDGE_INSTRUCTIONS).toBe(BRIDGE_INSTRUCTIONS);
  });

  it("keeps the same caps as the chat's request limits", () => {
    expect(BRIDGE_LIMITS).toMatchObject({
      structuredContentBytes: LIMITS.structuredContentBytes,
      tools: LIMITS.tools,
      description: LIMITS.description,
      schemaBytes: LIMITS.schemaBytes,
    });
    // MAX_TOOL_TEXT (packages/chat/src/adapter/wire.ts) is not exported: 4000 there too
    expect(BRIDGE_LIMITS.text).toBe(4000);
  });
});
