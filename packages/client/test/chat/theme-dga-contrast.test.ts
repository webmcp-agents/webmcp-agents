/**
 * The DGA preset is readable (R-THEME-5): every documented text pair is at least 4.5:1 (WCAG 1.4.3 AA) and the focus
 * ring at least 3:1 (WCAG 1.4.11) against the surfaces it is drawn on, in light and in dark. The pairs are the ones
 * `docs/more/chat-theme-dga.mdx` lists; change both together.
 *
 * Not measured, as WCAG allows: disabled controls (their text is exempt). Nothing else is left out: where DGA's own value
 * fails (the light link's hover and press), the preset takes a step of the same scale that passes (design D13).
 */
import { describe, expect, it } from "vitest";
import type { ChatTheme } from "../../src/chat/customize/types";
import { dga } from "../../src/chat/themes/dga";

/** WCAG 2.x relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const channels = (hex.slice(1).match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio of two `#rrggbb` colours, 1 to 21. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

type Color = NonNullable<ChatTheme["color"]>;
type Key = keyof Color;

/** Text (or an icon that carries meaning) on the surface it sits on: `[ink, surface, where]`. */
const TEXT_PAIRS: [Key, Key, string][] = [
  ["fg", "bg", "body text on the panel"],
  ["fg", "soft", "the assistant's bubble"],
  ["fg", "inputBg", "the message box's text"],
  ["muted", "bg", "secondary text on the panel"],
  ["muted", "inputBg", "the message box's placeholder"],
  ["accentInk", "accent", "Send, the person's bubble"],
  ["accentInk", "primaryHover", "Send hovered"],
  ["accentInk", "primaryPressed", "Send pressed"],
  ["accentInk", "primarySelected", "a primary toggle pressed in"],
  ["neutralInk", "soft", "a neutral button"],
  ["neutralInk", "neutralHover", "a neutral button hovered"],
  ["neutralInk", "neutralPressed", "a neutral button pressed"],
  ["neutralInk", "neutralSelected", "a neutral button selected"],
  ["subtleInk", "bg", "an icon button"],
  ["subtleInk", "subtleHover", "an icon button hovered"],
  ["subtleInk", "subtlePressed", "an icon button pressed"],
  ["subtleInk", "subtleSelected", "an icon button selected"],
  ["outlineInk", "bg", "a suggestion"],
  ["outlineInk", "outlineHover", "a suggestion hovered"],
  ["outlineInk", "outlinePressed", "a suggestion pressed"],
  ["outlineInk", "outlineSelected", "a suggestion selected"],
  ["dangerInk", "danger", "a destructive button"],
  ["dangerInk", "dangerHover", "a destructive button hovered"],
  ["dangerInk", "dangerPressed", "a destructive button pressed"],
  ["dangerInk", "dangerSelected", "a destructive button selected"],
  ["danger", "bg", "an error on the panel"],
  ["danger", "errorBg", "an error in its box"],
  ["success", "bg", "a step that succeeded"],
  ["link", "bg", "a link in the thread"],
  ["linkHover", "bg", "a link hovered"],
  ["linkPressed", "bg", "a link pressed"],
  ["warning", "bg", "a warning notice"],
  ["voiceEndInk", "voiceEnd", "voice mode's End"],
];

/** The surfaces the focus ring is drawn against (the ring sits outside the control, on what is around it). */
const RING_SURFACES: Key[] = ["bg", "soft", "inputBg", "accent"];

describe.each(["light", "dark"] as const)("the DGA preset in %s", (scheme) => {
  const color = dga()[scheme].color as Color;
  const value = (key: Key): string => {
    const v = color[key];
    if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`${scheme} color.${key} is not a #rrggbb literal: ${v}`);
    return v;
  };

  it.each(TEXT_PAIRS)("%s on %s (%s) is at least 4.5:1", (ink, surface) => {
    expect(contrast(value(ink), value(surface))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(RING_SURFACES)("the focus ring against %s is at least 3:1", (surface) => {
    expect(contrast(value("focusRing"), value(surface))).toBeGreaterThanOrEqual(3);
  });

  it("the ring's gap is the panel's colour, so the ring reads against it too", () => {
    expect(value("focusRingGap")).toBe(value("bg"));
    expect(contrast(value("focusRing"), value("focusRingGap"))).toBeGreaterThanOrEqual(3);
  });
});

describe("the contrast helper", () => {
  it("measures WCAG's known pairs", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#ffffff", "#ffffff")).toBe(1);
    // DGA's primary with white text
    expect(contrast("#1b8354", "#ffffff")).toBeCloseTo(4.75, 2);
  });
});
