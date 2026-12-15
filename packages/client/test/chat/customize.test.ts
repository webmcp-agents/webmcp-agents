/** The catalog, the translator and the theme helpers, without a page (R-CHAT-2, R-CHAT-3, R-CHAT-6). */
import { describe, expect, it, vi } from "vitest";
import { en } from "../../src/chat/customize/en";
import { extendChatTheme, isSchemedTheme, schemedThemeCss, themeToCssVars } from "../../src/chat/customize/theme";
import { THEME_GROUPS, THEME_TOKENS } from "../../src/chat/customize/tokens";
import { createTranslator, deepMerge, directionOf, safeLocale } from "../../src/chat/customize/translate";
import type { ChatMessagesInput, ChatTheme } from "../../src/chat/customize/types";
import { ar } from "../../src/chat/locales/ar";

describe("createTranslator", () => {
  it("fills a placeholder (R-CHAT-2: a placeholder)", () => {
    const t = createTranslator({ tool: { running: "Working on {tool}…" } });
    expect(t("tool.running", { tool: "add_to_cart" })).toBe("Working on add_to_cart…");
  });

  it("picks Arabic plural forms by the locale's rules, with # as the localized number (R-CHAT-2: Arabic plurals)", () => {
    const steps = "{count, plural, zero {لا خطوات} one {خطوة واحدة} two {خطوتان} few {# خطوات} many {# خطوة} other {# خطوة}}";
    const t = createTranslator({ steps }, "ar");
    const number = new Intl.NumberFormat("ar");
    expect(t("steps", { count: 0 })).toBe("لا خطوات");
    expect(t("steps", { count: 1 })).toBe("خطوة واحدة");
    expect(t("steps", { count: 2 })).toBe("خطوتان");
    expect(t("steps", { count: 3 })).toBe(`${number.format(3)} خطوات`);
    expect(t("steps", { count: 11 })).toBe(`${number.format(11)} خطوة`);
    // the shipped Arabic catalog has every form
    const shipped = createTranslator(ar, "ar");
    expect(new Set([0, 1, 2, 3, 11, 100].map((count) => shipped("steps", { count }))).size).toBe(6);
  });

  it("English plurals, and exact =N forms", () => {
    const t = createTranslator({ steps: "{count, plural, =0 {nothing yet} one {# step} other {# steps}}" });
    expect([0, 1, 2, 1234].map((count) => t("steps", { count }))).toEqual(["nothing yet", "1 step", "2 steps", "1,234 steps"]);
    expect(createTranslator()("steps", { count: 1 })).toBe("1 step");
  });

  it("calls a message function with its values (R-CHAT-2: a function)", () => {
    const t = createTranslator({ steps: ({ count }) => (count === 1 ? "1 step" : `${count} steps`) });
    expect(t("steps", { count: 1 })).toBe("1 step");
    expect(t("steps", { count: 4 })).toBe("4 steps");
  });

  it("a placeholder with no value is empty, never 'undefined' (R-CHAT-2: a value that is not given)", () => {
    const t = createTranslator({ tool: { running: "Working on {tool} for {who}" } });
    expect(t("tool.running", { tool: "x" })).toBe("Working on x for ");
    expect(t("tool.running")).toBe("Working on  for ");
  });

  it("a message function that throws shows English, and the chat keeps working (R-CHAT-2: a function that throws)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = createTranslator({
      composer: {
        send: (() => {
          throw new Error("boom");
        }) as unknown as string,
      },
      launcher: {
        open: () => {
          throw new Error("boom");
        },
      },
      steps: (() => 42) as unknown as string,
    });
    expect(t("composer.send")).toBe("Send");
    expect(t("launcher.open", { title: "Assistant" })).toBe("Open assistant");
    // not a string: English too
    expect(t("steps", { count: 2 })).toBe("2 steps");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("malformed plural syntax is shown as written, never undefined (R-CHAT-2: malformed plural syntax)", () => {
    const noOther = createTranslator({ steps: "{count, plural, one {# step}}" });
    expect(noOther("steps", { count: 1 })).toBe("1 step");
    expect(noOther("steps", { count: 5 })).toBe("");
    const unclosed = createTranslator({ steps: "{count, plural, one {# step} other {# steps}" });
    const out = unclosed("steps", { count: 5 });
    expect(typeof out).toBe("string");
    expect(out).not.toContain("undefined");
    expect(createTranslator({ steps: "{count, plural, one {# step} other {# steps}}" })("steps", { count: "nope" })).toBe("");
  });

  it("a missing or null key shows English; an unknown key is empty, never the key (R-CHAT-1: a missing key)", () => {
    const t = createTranslator({ composer: { send: null, stop: undefined }, title: null } as ChatMessagesInput);
    expect(t("composer.send")).toBe("Send");
    expect(t("composer.stop")).toBe("Stop");
    expect(t("title")).toBe("Assistant");
    expect(t("nope.never" as never)).toBe("");
    expect(t("composer" as never)).toBe("");
  });

  it("an invalid locale falls back to English formatting without throwing (R-CHAT-6: an invalid locale)", () => {
    for (const bad of ["not a locale", "", "x-", "en_US_bad_tag_!!"]) {
      const t = createTranslator({}, bad);
      expect(t.locale).toBe("en");
      expect(t.format.number(1234)).toBe("1,234");
    }
    expect(safeLocale("EN-us")).toBe("en-US");
  });

  it("formats numbers, percents and bytes for the locale", () => {
    const t = createTranslator({}, "en");
    expect(t.format.percent(0.42)).toBe("42%");
    expect(t.format.bytes(380e6)).toBe("380 MB");
    expect(t.format.bytes(1.4e9)).toBe("1.4 GB");
    expect(t.format.bytes(Number.NaN)).toBe("0 MB");
    const de = createTranslator({}, "de");
    expect(de.format.number(1234.5)).toBe("1.234,5");
    const arabic = createTranslator({}, "ar");
    expect(arabic.format.percent(0.42)).toBe(new Intl.NumberFormat("ar", { style: "percent" }).format(0.42));
  });

  it("knows which locales are written right to left", () => {
    for (const rtl of ["ar", "ar-EG", "he", "fa", "ur"]) expect(directionOf(rtl)).toBe("rtl");
    for (const ltr of ["en", "es", "de", "not a locale"]) expect(directionOf(ltr)).toBe("ltr");
  });
});

describe("deepMerge", () => {
  it("lays a partial override at any depth over the base, without changing either", () => {
    const merged = deepMerge(en, { composer: { send: "Go" }, errors: { network: "Offline." } });
    expect(merged.composer).toEqual({ ...en.composer, send: "Go" });
    expect(merged.errors.network).toBe("Offline.");
    expect(en.composer.send).toBe("Send");
  });

  it("takes only known keys of a usable kind: JSON can't add __proto__ or replace a group with a string", () => {
    const evil = JSON.parse('{"__proto__": {"polluted": true}, "composer": "nope", "errors": {"network": 5}, "extra": "x"}');
    const merged = deepMerge(en, evil) as typeof en & { extra?: string };
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(merged.composer).toEqual(en.composer);
    expect(merged.errors.network).toBe(en.errors.network);
    expect(merged.extra).toBeUndefined();
  });
});

describe("themeToCssVars", () => {
  it("maps each theme key to its variable (R-CHAT-3: a theme value becomes a variable)", () => {
    expect(themeToCssVars({ color: { accent: "red", accentInk: "#fff" }, radius: { panel: "20px" }, z: "10", zHandle: "2" })).toEqual({
      "--wa-chat-color-accent": "red",
      "--wa-chat-color-accent-ink": "#fff",
      "--wa-chat-radius-panel": "20px",
      "--wa-chat-z": "10",
      "--wa-chat-z-handle": "2",
    });
  });

  it("ignores keys that are not tokens and values that would break a declaration (R-CHAT-3: an unknown theme key)", () => {
    const fromJson = JSON.parse(
      '{"color": {"accent": "red; background: url(x)", "bg": "blue", "nope": "x"}, "nope": {"a": "b"}, "radius": "12px", "font": {"family": "Inter !important"}, "size": {"width": 400}}',
    ) as ChatTheme;
    expect(themeToCssVars(fromJson)).toEqual({ "--wa-chat-color-bg": "blue", "--wa-chat-size-width": "400" });
    expect(themeToCssVars(null as unknown as ChatTheme)).toEqual({});
  });

  it("every theme key has a token, and the token list has no duplicates", () => {
    expect(new Set(THEME_TOKENS).size).toBe(THEME_TOKENS.length);
    expect(THEME_TOKENS).toContain("color-accent");
    expect(THEME_TOKENS).toContain("z");
  });

  it("a { light, dark } theme becomes scoped rules: dark under the same conditions as the built-in palette", () => {
    const input = { light: { color: { accent: "#0f62fe", bg: "#fff" } }, dark: { color: { accent: "#78a9ff" } } };
    expect(isSchemedTheme(input)).toBe(true);
    expect(isSchemedTheme({ color: { accent: "red" } })).toBe(false);
    const css = schemedThemeCss(input, '.wa-chat[data-wa-theme="t1"]');
    // in token order: bg before accent
    expect(css).toContain('.wa-chat[data-wa-theme="t1"]{--wa-chat-color-bg:#fff;--wa-chat-color-accent:#0f62fe;}');
    expect(css).toContain('@media (prefers-color-scheme: dark){.wa-chat[data-wa-theme="t1"]:not([data-theme="light"]){');
    expect(css).toContain('.wa-chat[data-wa-theme="t1"][data-theme="dark"]');
    // light's bg is reset in dark: it falls back to the dark default instead of staying white
    expect(css).toContain("--wa-chat-color-bg:initial;");
  });
});

describe("state tokens (design D10)", () => {
  it("every state color and control size maps to its variable", () => {
    const theme: ChatTheme = {
      color: {
        primaryHover: "#111",
        primaryPressed: "#222",
        primarySelected: "#333",
        neutralInk: "#010101",
        subtleHover: "#020202",
        outlineSelected: "#030303",
        dangerPressed: "#040404",
        disabledBg: "#050505",
        disabledInk: "#060606",
        disabledInkSubtle: "#070707",
        disabledLine: "#080808",
        inputLineHover: "#090909",
        inputLineFocus: "#0a0a0a",
        inputLineError: "#0b0b0b",
        inputLineReadonly: "#0c0c0c",
        inputUnderline: "#0d0d0d",
        link: "#0e0e0e",
        linkHover: "#0f0f0f",
        linkPressed: "#101010",
        focusRingGap: "#fff",
      },
      size: { controlSm: "32px", controlMd: "36px", controlLg: "44px", inputUnderline: "2px", focusRingGap: "2px" },
    };
    expect(themeToCssVars(theme)).toMatchObject({
      "--wa-chat-color-primary-hover": "#111",
      "--wa-chat-color-primary-pressed": "#222",
      "--wa-chat-color-primary-selected": "#333",
      "--wa-chat-color-neutral-ink": "#010101",
      "--wa-chat-color-subtle-hover": "#020202",
      "--wa-chat-color-outline-selected": "#030303",
      "--wa-chat-color-danger-pressed": "#040404",
      "--wa-chat-color-disabled-bg": "#050505",
      "--wa-chat-color-disabled-ink": "#060606",
      "--wa-chat-color-disabled-ink-subtle": "#070707",
      "--wa-chat-color-disabled-line": "#080808",
      "--wa-chat-color-input-line-hover": "#090909",
      "--wa-chat-color-input-line-focus": "#0a0a0a",
      "--wa-chat-color-input-line-error": "#0b0b0b",
      "--wa-chat-color-input-line-readonly": "#0c0c0c",
      "--wa-chat-color-input-underline": "#0d0d0d",
      "--wa-chat-color-link": "#0e0e0e",
      "--wa-chat-color-link-hover": "#0f0f0f",
      "--wa-chat-color-link-pressed": "#101010",
      "--wa-chat-color-focus-ring-gap": "#fff",
      "--wa-chat-size-control-sm": "32px",
      "--wa-chat-size-control-md": "36px",
      "--wa-chat-size-control-lg": "44px",
      "--wa-chat-size-input-underline": "2px",
      "--wa-chat-size-focus-ring-gap": "2px",
    });
  });

  it("every state family has its hover, pressed and selected keys", () => {
    for (const family of ["primary", "neutral", "subtle", "outline", "danger"]) {
      for (const state of ["Hover", "Pressed", "Selected"]) expect(THEME_GROUPS.color).toContain(`${family}${state}`);
    }
  });
});

describe("extendChatTheme (design D11)", () => {
  it("lays a flat override over both schemes of a schemed base", () => {
    const base = { light: { color: { accent: "#0f62fe", bg: "#fff" } }, dark: { color: { accent: "#78a9ff", bg: "#000" } } };
    expect(extendChatTheme(base, { color: { accent: "#e11d48" } })).toEqual({
      light: { color: { accent: "#e11d48", bg: "#fff" } },
      dark: { color: { accent: "#e11d48", bg: "#000" } },
    });
  });

  it("a dark-only override leaves light alone", () => {
    const base = { light: { color: { bg: "#fff" } }, dark: { color: { bg: "#111" } } };
    expect(extendChatTheme(base, { dark: { color: { bg: "#000" } } })).toEqual({
      light: { color: { bg: "#fff" } },
      dark: { color: { bg: "#000" } },
    });
  });

  it("merges group by group, key by key: the base's other keys and groups stay", () => {
    const merged = extendChatTheme(
      { color: { accent: "red", bg: "white" }, radius: { panel: "12px" }, z: "10" },
      { color: { accent: "blue" }, font: { size: "15px" } },
    );
    expect(merged).toEqual({ color: { accent: "blue", bg: "white" }, radius: { panel: "12px" }, font: { size: "15px" }, z: "10" });
  });

  it("later overrides win, undefined values are skipped, and no argument changes", () => {
    const base: ChatTheme = { color: { accent: "red" } };
    const first: ChatTheme = { color: { accent: "green", bg: "black" } };
    const merged = extendChatTheme(base, first, { color: { accent: "blue", bg: undefined } });
    expect(merged).toEqual({ color: { accent: "blue", bg: "black" } });
    expect(base).toEqual({ color: { accent: "red" } });
    expect(first).toEqual({ color: { accent: "green", bg: "black" } });
  });

  it("a schemed override on a flat base splits the result by scheme", () => {
    expect(extendChatTheme({ color: { accent: "red" } }, { light: { color: { bg: "#fff" } } })).toEqual({
      light: { color: { accent: "red", bg: "#fff" } },
      dark: { color: { accent: "red" } },
    });
  });
});
