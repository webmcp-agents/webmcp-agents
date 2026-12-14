/**
 * `createRealtimeVoice` in app code (task 2.5, R-VOICE-1): it still builds the engine, and warns once in development
 * that the agent server's `voice.realtime` replaces it (the chat then loads the provider's package itself).
 */
import { DEPRECATIONS_ON, resetDeprecations } from "@webmcp-agents/core/agent-server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealtimeVoice, realtimeEngine } from "../src/realtime";
import { fakeModel } from "./realtime-fakes";

describe("createRealtimeVoice", () => {
  afterEach(() => {
    delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
    resetDeprecations();
    vi.restoreAllMocks();
  });

  it("still builds the engine, and warns once in development", () => {
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const voice = createRealtimeVoice({ model: fakeModel() });
    createRealtimeVoice({ model: fakeModel() });
    expect(typeof voice.start).toBe("function");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/^\[webmcp-agents\] createRealtimeVoice is deprecated: .*#create-realtime-voice$/);
  });

  it("the chat's own path (realtimeEngine) never warns", () => {
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    realtimeEngine({ model: fakeModel() });
    expect(warn).not.toHaveBeenCalled();
  });
});
