/** The DGA preset's values, without a page (R-THEME-1, R-THEME-3, R-THEME-4; design D13). */
import { describe, expect, it } from "vitest";
import { extendChatTheme, schemedThemeCss, themeToCssVars } from "../../src/chat/customize/theme";
import { THEME_GROUPS } from "../../src/chat/customize/tokens";
import type { ChatTheme } from "../../src/chat/customize/types";
import { dga, NEUTRAL, SA_GREEN, TYPE } from "../../src/chat/themes/dga";

describe("dga()", () => {
  it("is one theme per scheme, with the same keys in both", () => {
    const theme = dga();
    expect(Object.keys(theme).sort()).toEqual(["dark", "light"]);
    const keys = (t: ChatTheme) => Object.keys(themeToCssVars(t)).sort();
    expect(keys(theme.dark)).toEqual(keys(theme.light));
  });

  it("only sets keys the theme knows (none is dropped as unknown)", () => {
    for (const scheme of Object.values(dga())) {
      for (const [group, values] of Object.entries(scheme)) {
        const known = THEME_GROUPS[group as keyof typeof THEME_GROUPS] as readonly string[];
        expect(known, group).toBeDefined();
        for (const key of Object.keys(values as object)) expect(known, `${group}.${key}`).toContain(key);
      }
    }
  });

  it("returns new objects on every call", () => {
    const a = dga();
    const b = dga();
    expect(a.light).not.toBe(b.light);
    expect(a.light.color).not.toBe(b.light.color);
    (a.light.color as Record<string, string>).accent = "red";
    expect(b.light.color?.accent).toBe("#1b8354");
    expect(dga().light.color?.accent).toBe("#1b8354");
  });

  describe("R-THEME-4", () => {
    const { light, dark } = dga();

    it("the primary button: SA green, hovered, pressed, selected, and the disabled look", () => {
      expect(light.color).toMatchObject({
        accent: "#1b8354",
        accentInk: "#ffffff",
        primaryHover: "#166a45",
        primaryPressed: "#104631",
        primarySelected: "#14573a",
        disabledBg: "#e5e7eb",
        disabledInk: "#9da4ae",
      });
    });

    it("focus: a 2 px #161616 ring in light, white in dark, with a 1 px gap of the surface", () => {
      expect(light.color?.focusRing).toBe("#161616");
      expect(dark.color?.focusRing).toBe("#ffffff");
      expect(light.color?.focusRingGap).toBe("#ffffff");
      expect(dark.color?.focusRingGap).toBe("#0c111b");
      expect(light.size).toMatchObject({ focusRing: "2px", focusRingGap: "1px", focusOffset: "1px" });
    });

    it("the input: #9da4ae, #384250 hovered, a 2 px #0c111b underline focused, that grows in 0.2 s", () => {
      expect(light.color).toMatchObject({
        inputLine: "#9da4ae",
        inputLineHover: "#384250",
        inputUnderline: "#0c111b",
        inputLineError: "#b42318",
        inputLineReadonly: "#d2d6db",
      });
      expect(light.size?.inputUnderline).toBe("2px");
      expect(light.motion).toMatchObject({ durationUnderline: "0.2s", ease: "ease-in-out" });
    });

    it("shape and type: 4 px controls, 24/32/40 px heights, IBM Plex Sans Arabic at 14 px on a 20 px line", () => {
      expect(light.radius).toMatchObject({ control: "4px", card: "8px", panel: "16px", pill: "9999px", composer: "4px" });
      expect(light.size).toMatchObject({ controlSm: "24px", controlMd: "32px", controlLg: "40px" });
      expect(light.font).toMatchObject({ size: "14px", lineHeight: "20px", sizeInput: "16px", weight: "500", weightStrong: "600" });
      expect(light.font?.family?.startsWith('"IBM Plex Sans Arabic", "IBM Plex Sans", system-ui')).toBe(true);
    });

    it("the space scale is DGA's: 2, 4, 6, 8, 12, 16, 20 px", () => {
      expect(light.space).toMatchObject({ xxs: "2px", xs: "4px", sm: "6px", md: "8px", lg: "12px", xl: "16px", xxl: "20px" });
    });

    it("shadows are DGA's xs, md and 2xl", () => {
      expect(light.shadow?.control).toBe("0px 1px 2px 0px rgba(16, 24, 40, 0.05)");
      expect(light.shadow?.panel).toBe("0px 24px 48px -12px rgba(16, 24, 40, 0.18)");
      expect(dark.shadow).toEqual(light.shadow);
    });

    it("dark: DGA's dark surfaces, text and borders, and the primary stays #1b8354", () => {
      expect(dark.color).toMatchObject({
        bg: "#0c111b",
        soft: "#1f2a37",
        line: "#6c727e",
        fg: "#ffffff",
        muted: "#e5e7eb",
        accent: "#1b8354",
        primaryHover: "#166a45",
        primaryPressed: "#104631",
        disabledBg: "#384250",
        disabledInk: "#9da4ae",
        inputLine: "#6c727e",
        inputLineHover: "#e5e7eb",
        inputUnderline: "#fcfcfd",
      });
    });

    it("the danger states and the links follow DGA's scales", () => {
      expect(light.color).toMatchObject({
        danger: "#d92c20",
        dangerHover: "#b42318",
        dangerPressed: "#7a2619",
        dangerSelected: "#912018",
        link: "#1b8354",
        linkHover: "#166a45",
        linkPressed: "#14573a",
      });
    });

    it("the scales name DGA's steps", () => {
      expect(SA_GREEN[600]).toBe("#1b8354");
      expect(NEUTRAL[950]).toBe("#0c111b");
      expect(TYPE.family).toContain('"Noto Sans Arabic"');
    });
  });

  it("font: false leaves every font key out, in both schemes (the page's font stays)", () => {
    const { light, dark } = dga({ font: false });
    expect(light.font).toBeUndefined();
    expect(dark.font).toBeUndefined();
    expect(Object.keys(themeToCssVars(light)).some((name) => name.startsWith("--wa-chat-font-"))).toBe(false);
    // the rest is untouched
    expect(light.color?.accent).toBe("#1b8354");
    expect(dga({ font: true }).light.font?.family).toBe(TYPE.family);
  });

  it("becomes the chat's variables, light first and dark under the dark rules", () => {
    const css = schemedThemeCss(dga(), ".wa-chat");
    expect(css).toContain("--wa-chat-color-accent:#1b8354");
    expect(css).toContain("--wa-chat-color-bg:#0c111b");
    expect(css).toContain('.wa-chat:not([data-theme="light"])');
  });

  it("extends with extendChatTheme: one override changes both schemes, the rest is DGA's (R-THEME-3)", () => {
    const theme = extendChatTheme(dga(), { color: { accent: "#0f62fe" } });
    expect(theme.light.color?.accent).toBe("#0f62fe");
    expect(theme.dark.color?.accent).toBe("#0f62fe");
    expect(theme.light.color?.primaryHover).toBe("#166a45");
    expect(theme.dark.color?.bg).toBe("#0c111b");

    const night = extendChatTheme(dga(), { dark: { color: { bg: "#000000" } } });
    expect(night.dark.color?.bg).toBe("#000000");
    expect(night.light.color?.bg).toBe("#ffffff");
  });
});
