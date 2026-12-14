import { BRIDGE_LIMITS } from "@webmcp-agents/core/internal";
import { describe, expect, it } from "vitest";
import { LIMITS } from "../src/validate";

// A hosted voice session's tool traffic keeps the typed chat's caps (the page enforces BRIDGE_LIMITS, the chat route LIMITS)
describe("the bridge's caps", () => {
  it("are the chat request's limits", () => {
    expect(BRIDGE_LIMITS).toMatchObject({
      structuredContentBytes: LIMITS.structuredContentBytes,
      tools: LIMITS.tools,
      description: LIMITS.description,
      schemaBytes: LIMITS.schemaBytes,
    });
    // MAX_TOOL_TEXT (packages/core/src/internal/wire.ts) caps a typed tool result at 4000 too
    expect(BRIDGE_LIMITS.text).toBe(4000);
  });
});
