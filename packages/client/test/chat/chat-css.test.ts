/**
 * The stylesheet, read as files (so a Node test: a browser test cannot read it). The hand-written CSS
 * (`src/styles/tokens.css` and `src/styles/layout.css`): R-CHAT-3, no raw value outside a token declaration,
 * logical properties only, every token read; R-CHAT-7, the 18 names of 0.4.0 still declared. The component sources
 * (design D5): no arbitrary-value utility, no physical left/right utility. The compiled `src/styles/chat.css` (built by
 * test/global-setup.ts, the file `dist/chat.css` copies): no `@layer`, every token read, every rule inside the chat.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { THEME_TOKENS } from "../../src/chat/customize/tokens";

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const layout = read("../../src/chat/styles/layout.css");
const source = `${read("../../src/chat/styles/tokens.css")}\n${layout}`;
const compiled = read("../../src/chat/styles/chat.css");
/** The stylesheet without comments, and without the preludes of media queries (a breakpoint can't be a variable). */
const css = source
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/@media[^{]+\{/g, "@media {")
  .replace(/@supports[^{]+\{/g, "@supports {");
/** `value` with every parenthesized group (nested too) collapsed to one word. */
const flat = (value: string): string => {
  let out = value;
  while (/\([^()]*\)/.test(out)) out = out.replace(/\([^()]*\)/g, "f");
  return out;
};
/** What is left once every `--wa-chat-*` declaration (where raw values belong) is taken out. */
const outsideTokens = css.replace(/--wa-chat-[\w-]+\s*:[^;]+;/g, "");

/** The 18 variable names of 0.4.0 (design §5.3, the mapping table). */
const OLD_NAMES = [
  "accent",
  "accent-ink",
  "bg",
  "fg",
  "muted",
  "soft",
  "line",
  "danger",
  "success",
  "font",
  "radius",
  "shadow",
  "width",
  "gap",
  "ease",
  "z",
  "inset-left",
  "inset-right",
];

describe("the hand-written CSS (tokens.css, layout.css)", () => {
  it("has no raw color, length, duration or z-index outside token declarations (R-CHAT-3: no raw value)", () => {
    expect(outsideTokens).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/i);
    expect(outsideTokens).not.toMatch(/(?<![\w-])-?\d*\.?\d+(?:px|rem|em|lh)\b/);
    // viewport units only as the whole viewport (100vw, 100dvh: an extent, not a size)
    expect(outsideTokens).not.toMatch(/(?<![\w.-])(?!100(?:d?v[wh])\b)-?\d*\.?\d+d?v[wh]\b/);
    expect(outsideTokens).not.toMatch(/(?<![\w-])\d*\.?\d+m?s\b/);
    expect(outsideTokens).not.toMatch(/z-index\s*:\s*-?\d/);
    // the design's own check, as written there
    expect(outsideTokens).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|oklch\(|\b\d+px\b(?!\s*\))/i);
  });

  it("uses logical properties only: no physical side, no physical shorthand (R-CHAT-3, R-CHAT-6)", () => {
    expect(css).not.toMatch(/(?<![\w-])(left|right|top|bottom)\s*:/);
    expect(css).not.toMatch(/(margin|padding|border)-(left|right|top|bottom)\b/);
    expect(css).not.toMatch(/text-align\s*:\s*(left|right)/);
    // four-value margin/padding/inset/border-width shorthands name physical sides in order
    for (const m of outsideTokens.matchAll(/(?<![\w-])(margin|padding|inset|border-width)\s*:\s*([^;]+);/g)) {
      const parts = flat(m[2]!).trim().split(/\s+/);
      expect(parts.length > 2 && new Set(parts).size > 1, `${m[1]}: ${m[2]}`).toBe(false);
    }
  });

  it("reads every token, with its default, through a private variable resolved on the chat's root (R-CHAT-3)", () => {
    for (const token of THEME_TOKENS) {
      if (token === "z") continue; // `--wa-chat-z` is a 0.4.0 name too: declared and read as is
      if (token === "space-inset-left" || token === "space-inset-right") {
        expect(css, token).toContain(`var(--wa-chat-${token}, var(--wa-chat-${token.replace("space-", "")}))`);
        continue;
      }
      expect(css, token).toMatch(new RegExp(`--wa-chat--${token}:\\s*var\\(\\s*--wa-chat-${token},`));
    }
    expect(css).toContain("z-index: var(--wa-chat-z)");
  });

  it("never declares a public token itself, so a value set above the chat (:root) wins", () => {
    for (const token of THEME_TOKENS) {
      if (token === "z") continue;
      expect(css, token).not.toMatch(new RegExp(`(^|[\\s;{])--wa-chat-${token}\\s*:`));
    }
  });

  it("still declares the 18 names of 0.4.0, and each feeds its token (R-CHAT-7: an old variable)", () => {
    for (const name of OLD_NAMES) {
      // set by the chat at run time (the docked width, the room the page makes), read here with a fallback
      if (name === "inset-left" || name === "inset-right" || name === "width") {
        expect(css, name).toMatch(new RegExp(`var\\(--wa-chat-${name}[,)]`));
        continue;
      }
      expect(css, name).toMatch(new RegExp(`--wa-chat-${name}\\s*:`));
    }
    expect(css).toContain("--wa-chat--color-accent: var(--wa-chat-color-accent, var(--wa-chat-accent));");
    expect(css).toContain("--wa-chat--color-accent-ink: var(--wa-chat-color-accent-ink, var(--wa-chat-accent-ink));");
    expect(css).toContain("--wa-chat--font-family: var(--wa-chat-font-family, var(--wa-chat-font));");
    expect(css).toContain("--wa-chat--radius-panel: var(--wa-chat-radius-panel, var(--wa-chat-radius));");
    expect(css).toContain("--wa-chat--shadow-panel: var(--wa-chat-shadow-panel, var(--wa-chat-shadow));");
    expect(css).toContain("--wa-chat--space-gap: var(--wa-chat-space-gap, var(--wa-chat-gap));");
    expect(css).toContain("--wa-chat--motion-ease: var(--wa-chat-motion-ease, var(--wa-chat-ease));");
  });

  it("stays unlayered, so an app's plain element rules never beat it", () => {
    expect(css).not.toMatch(/@layer/);
  });
});

describe("layout.css (design D5)", () => {
  /** Each style rule's selector list, comments, at-rule preludes and keyframe steps left out. */
  const selectors = [...layout.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(^|[{};])\s*([^{};@]+?)\s*\{/g)]
    .map((m) => m[2]!.trim())
    .filter((s) => !/^(from|to|\d+%)$/.test(s));

  it("selects parts, never a 0.4.0 class: the class is dropped when `unstyled`, the part name never is", () => {
    expect(selectors.length).toBeGreaterThan(10);
    expect(layout).not.toMatch(/wa-chat__/);
  });

  it("keeps every rule under the chat's root, at the weight of one class unless the root's attributes narrow it", () => {
    for (const list of selectors) {
      for (const sel of list.split(/,(?![^(]*\))/).map((s) => s.trim())) {
        if (sel === ".wa-chat") continue; // the phone breakpoint's 0.4.0 gap
        expect(sel, sel).toMatch(/(^|\s):where\(\.wa-chat\)\s|^\.wa-chat\[|^html\[data-wa-chat-resizing\] :where\(\.wa-chat\)\s/);
      }
    }
  });

  it("marks the trace in forced colours: each row's start rule, the waiting row in the system highlight (UX review T11)", () => {
    const forced = layout.slice(layout.indexOf("@media (forced-colors: active)"));
    expect(forced).toMatch(/\[data-wa-part="toolCard"\][^{]*\{[^}]*CanvasText/);
    expect(forced).toMatch(/\[data-state="awaiting-confirmation"\]\s*\{[^}]*Highlight/);
  });
});

/** Every `wa:` utility written in the component sources (components, primitives, catalog components, hooks). */
function utilities(): { file: string; utility: string }[] {
  const root = fileURLToPath(new URL("../../src/chat/", import.meta.url));
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  const files = ["components", "primitives", "ui/components", "hooks"].flatMap((dir) => {
    try {
      return walk(join(root, dir)).filter((f) => /\.tsx?$/.test(f));
    } catch {
      return []; // a folder a later group adds
    }
  });
  return files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(/(?<![\w-])wa:[^\s"'`]+/g)].map((m) => ({ file: file.slice(root.length), utility: m[0] })),
  );
}

/** The utility itself, without its variants (`wa:data-hovered:bg-x` → `bg-x`); brackets in a variant are skipped. */
function base(utility: string): string {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < utility.length; i++) {
    const c = utility[i];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === ":" && depth === 0) start = i + 1;
  }
  return utility.slice(start).replace(/^!|!$/g, "");
}

describe("the component sources (design D5)", () => {
  const found = utilities();

  it("are written with the utilities", () => {
    expect(found.some((u) => u.file.startsWith("primitives/"))).toBe(true);
  });

  it("use no arbitrary values: every length, color and duration comes from a token", () => {
    const arbitrary = found.filter((u) => base(u.utility).includes("["));
    expect(arbitrary.map((u) => `${u.file}: ${u.utility}`)).toEqual([]);
  });

  it("use no physical left/right utility: start/end, so RTL mirrors", () => {
    const physical =
      /^-?(?:left|right|ml|mr|pl|pr|scroll-m[lr]|scroll-p[lr]|border-[lr]|rounded-(?:[lr]|tl|tr|bl|br)|text-(?:left|right)|float-(?:left|right)|clear-(?:left|right))(?:-|$)/;
    const hits = found.filter((u) => physical.test(base(u.utility)));
    expect(hits.map((u) => `${u.file}: ${u.utility}`)).toEqual([]);
  });
});

describe("the compiled stylesheet (design D4, D5)", () => {
  it("has no @layer, so an app's unlayered rules never beat it", () => {
    expect(compiled).not.toMatch(/@layer/);
  });

  it("reads every theme token", () => {
    for (const token of THEME_TOKENS) {
      if (token === "z") continue;
      if (token === "space-inset-left" || token === "space-inset-right") {
        expect(compiled, token).toContain(`var(--wa-chat-${token}`);
        continue;
      }
      expect(compiled, token).toMatch(new RegExp(`--wa-chat--${token}:\\s*var\\(\\s*--wa-chat-${token},`));
    }
  });

  it("scopes every utility to the chat", () => {
    const rules = [...compiled.matchAll(/^(\.wa\\:[^{]+)\{/gm)].map((m) => m[1]!.trim());
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) expect(rule).toContain(":where(.wa-chat, .wa-chat *)");
  });
});
