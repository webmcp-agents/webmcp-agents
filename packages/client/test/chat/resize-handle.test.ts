import { describe, expect, it } from "vitest";
import { RESIZE_STEP, resizeKeyWidth } from "../../src/chat/hooks/use-resize-handle";

const limits = { min: 320, max: 900 };

describe("resizeKeyWidth", () => {
  it("widens with the arrow that points away from the docked edge", () => {
    expect(resizeKeyWidth("ArrowLeft", false, "right", 400, limits)).toBe(400 + RESIZE_STEP.small);
    expect(resizeKeyWidth("ArrowRight", false, "right", 400, limits)).toBe(400 - RESIZE_STEP.small);
    expect(resizeKeyWidth("ArrowRight", false, "left", 400, limits)).toBe(400 + RESIZE_STEP.small);
    expect(resizeKeyWidth("ArrowLeft", false, "left", 400, limits)).toBe(400 - RESIZE_STEP.small);
  });

  it("takes bigger steps with Shift, and Home / End go to the limits", () => {
    expect(resizeKeyWidth("ArrowLeft", true, "right", 400, limits)).toBe(400 + RESIZE_STEP.big);
    expect(resizeKeyWidth("Home", false, "right", 400, limits)).toBe(320);
    expect(resizeKeyWidth("End", false, "left", 400, limits)).toBe(900);
  });

  it("ignores every other key", () => {
    expect(resizeKeyWidth("ArrowUp", false, "right", 400, limits)).toBeUndefined();
    expect(resizeKeyWidth("a", false, "right", 400, limits)).toBeUndefined();
  });
});
