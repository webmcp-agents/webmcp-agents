/**
 * The DGA preset (`@webmcp-agents/client/themes/dga`): the chat in the identity of the Saudi Digital Government
 * Authority's "Platforms Code" design system, light and dark (design D13).
 *
 * Source: every value is a literal copied from `@platformscode/core` version 0.0.53 (MIT licence), files
 * `dist/core/core.css` (the `:root` and `[data-theme=dark]` variables) and
 * `dist/collection/components/<dga-button-v2|dga-text-input|dga-textarea|dga-link|dga-chip>/*.css` (the states),
 * read on 2026-12-13 from https://cdn.jsdelivr.net/npm/@platformscode/core@0.0.53/. The package is not a dependency:
 * the values are stable and none of its code is needed. Each constant names the package variable it copies.
 *
 * Where this file differs from the package, it says so beside the value:
 * - the focus ring: the package draws `outline: 2px solid` with no offset; DGA's official drawing shows a 1 px gap
 *   between the control and the 2 px ring, and the preset follows the drawing (`FOCUS`);
 * - the dark danger and dark link colours: the package keeps `#d92c20` / `#1b8354` on its dark surfaces, where they
 *   read at under 4.5:1 as text; the preset takes lighter steps of the same scales (`DARK_READABLE`);
 * - the button states: the package's button CSS puts the `selected` colour on `:active` and the `pressed` one on
 *   `:visited`; the preset maps them by their names (pressed = pressed while held, selected = pressed in).
 *
 * Nothing here is imported by the chat's main entry: an app that never imports this file ships none of it (R-THEME-2).
 */
import type { ChatTheme } from "../customize/types";

/** The white and the black of DGA's base palette (`--colors-base-white`, `--colors-base-black`). */
export const BASE = { white: "#ffffff", black: "#161616" } as const;

/**
 * The SA flag green, DGA's primary scale (`--colors-primary-sa-flag-<step>`). `600` is the brand primary (the
 * package names it `600-primary`); `700` / `900` / `800` are the primary button hovered / pressed / selected.
 */
export const SA_GREEN = {
  25: "#f7fdf9",
  50: "#f3fcf6",
  100: "#dff6e7",
  200: "#b8eacb",
  300: "#88d8ad",
  400: "#54c08a",
  500: "#25935f",
  600: "#1b8354",
  700: "#166a45",
  800: "#14573a",
  900: "#104631",
  950: "#092a1e",
} as const;

/** The neutral scale (`--colors-neutral-<step>`): text, surfaces, borders and the disabled look in both schemes. */
export const NEUTRAL = {
  25: "#fcfcfd",
  50: "#f9fafb",
  100: "#f3f4f6",
  200: "#e5e7eb",
  300: "#d2d6db",
  400: "#9da4ae",
  500: "#6c727e",
  600: "#4d5761",
  700: "#384250",
  800: "#1f2a37",
  900: "#111927",
  950: "#0c111b",
} as const;

/** The red scale (`--colors-red-<step>`): errors and destructive actions. */
export const RED = {
  25: "#fffbfa",
  50: "#fef3f2",
  100: "#fee4e2",
  200: "#fecdca",
  300: "#fca19b",
  400: "#f97066",
  500: "#f04437",
  600: "#d92c20",
  700: "#b42318",
  800: "#912018",
  900: "#7a2619",
  950: "#54150c",
} as const;

/** The green scale (`--colors-green-<step>`): success, apart from the brand green. */
export const GREEN = {
  25: "#f6fef9",
  50: "#ecfdf3",
  100: "#dcfae6",
  200: "#abefc6",
  300: "#75dfa6",
  400: "#47cd89",
  500: "#17b169",
  600: "#069454",
  700: "#067647",
  800: "#085d3a",
  900: "#074c30",
  950: "#053321",
} as const;

/** The blue scale (`--colors-blue-<step>`): information. */
export const BLUE = {
  25: "#f5faff",
  50: "#eff8ff",
  100: "#d1e9ff",
  200: "#b2ddff",
  300: "#84caff",
  400: "#53b0fd",
  500: "#2e90fa",
  600: "#156fee",
  700: "#175cd3",
  800: "#1849a9",
  900: "#194084",
  950: "#102a56",
} as const;

/** The yellow scale (`--colors-yellow-<step>`): warnings (`color.warning`: 700 in light, 400 in dark). */
export const YELLOW = {
  25: "#fffcf5",
  50: "#fffaeb",
  100: "#fef0c7",
  200: "#fedf89",
  300: "#fec84b",
  400: "#fdb022",
  500: "#f79009",
  600: "#dc6803",
  700: "#b54707",
  800: "#93370c",
  900: "#7a2e0e",
  950: "#4e1d09",
} as const;

/** DGA's spacing scale by name (`--spacing-xxs` … `--spacing-3xl`): 2, 4, 6, 8, 12, 16, 20, 24 px. */
export const SPACING = {
  xxs: "2px",
  xs: "4px",
  sm: "6px",
  md: "8px",
  lg: "12px",
  xl: "16px",
  "2xl": "20px",
  "3xl": "24px",
} as const;

/** DGA's radius scale by name (`--radius-xs` … `--radius-full`). Controls, fields and chips use `sm`. */
export const RADIUS = {
  xs: "2px",
  sm: "4px",
  md: "8px",
  lg: "16px",
  xl: "24px",
  full: "9999px",
} as const;

/** DGA's shadow scale (`--shadow-<step>`), the same in both schemes. */
export const SHADOW = {
  xs: "0px 1px 2px 0px rgba(16, 24, 40, 0.05)",
  sm: "0px 1px 2px 0px rgba(16, 24, 40, 0.06), 0px 1px 3px 0px rgba(16, 24, 40, 0.10)",
  md: "0px 2px 4px -2px rgba(16, 24, 40, 0.06), 0px 4px 8px -2px rgba(16, 24, 40, 0.10)",
  lg: "0px 4px 6px -2px rgba(16, 24, 40, 0.03), 0px 12px 16px -4px rgba(16, 24, 40, 0.08)",
  xl: "0px 8px 8px -4px rgba(16, 24, 40, 0.03), 0px 20px 24px -4px rgba(16, 24, 40, 0.08)",
  "2xl": "0px 24px 48px -12px rgba(16, 24, 40, 0.18)",
  "3xl": "0px 32px 64px -12px rgba(16, 24, 40, 0.14)",
} as const;

/** The button and field heights (`.dga-btn--sm/--md/--lg`, `.input--md/--lg`): 24, 32 and 40 px. */
export const CONTROL_HEIGHT = { sm: "24px", md: "32px", lg: "40px" } as const;

/**
 * The focus indicator: a 2 px ring of `--border-black` (`#161616`; white in dark). The package draws it as
 * `outline: 2px solid var(--border-black)` right on the control's edge; DGA's official drawing puts a 1 px gap of
 * the surface's colour between the control and the ring, which the preset follows (`gap`, `offset`).
 */
export const FOCUS = { ring: "2px", gap: "1px", offset: "1px" } as const;

/**
 * The type: DGA's font stack (the package's `font` shorthands), and its text styles (`.text-xs-*` 12/18,
 * `.text-sm-*` 14/20, `.text-md-*` 16/24) and weights (regular 400, medium 500, semibold 600).
 */
export const TYPE = {
  family: '"IBM Plex Sans Arabic", "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", "Noto Sans Arabic", sans-serif',
  xs: "12px",
  sm: "14px",
  md: "16px",
  /** 20 px for the 14 px body text (`.text-sm-*`). */
  lineHeightSm: "20px",
  /** 18/12 and 24/16: the ratio of `.text-xs-*` and `.text-md-*`. */
  lineHeightRatio: "1.5",
  medium: "500",
  semibold: "600",
} as const;

/**
 * The only motion DGA specifies: a field's focus underline grows in `transition: clip-path 0.2s ease-in-out`
 * (`.input::after`, `.dga-textarea::after`).
 */
export const MOTION = { duration: "0.2s", ease: "ease-in-out" } as const;

/**
 * Dark values the preset takes from DGA's scales instead of the package's dark block, so text keeps 4.5:1 on DGA's
 * dark surfaces (R-THEME-5). The package's dark danger (`#d92c20`) reads 3.9:1 on `#0c111b` and its dark link
 * (`#1b8354`) 4.0:1; a lighter red carries dark ink, the way the chat's own dark danger does, and the link takes the
 * next lighter greens (the direction of DGA's own link hover and press).
 */
export const DARK_READABLE = {
  danger: RED[400],
  dangerHover: RED[300],
  dangerPressed: RED[200],
  dangerSelected: RED[300],
  link: SA_GREEN[400],
  linkHover: SA_GREEN[300],
  linkPressed: SA_GREEN[200],
} as const;

/** Options of {@link dga}. */
export interface DgaThemeOptions {
  /**
   * Set the font keys (`font.family`, sizes, line heights, weights) to DGA's type: IBM Plex Sans Arabic at 14 px on a
   * 20 px line. The app loads the font itself; `false` leaves every font key out, so the chat keeps the page's or the
   * default font and type scale. Default `true`.
   */
  font?: boolean;
}

/** What both schemes share: shape, spacing, sizes, shadows and motion. */
const shared = {
  radius: {
    control: RADIUS.sm,
    card: RADIUS.md,
    bubble: RADIUS.md,
    panel: RADIUS.lg,
    pill: RADIUS.full,
    launcher: RADIUS.full,
    // DGA's text fields and text areas are 4 px boxes, not pills
    composer: RADIUS.sm,
    // Send and Stop are DGA buttons: 4 px, like every other button, not the chat's round default
    send: RADIUS.sm,
  },
  space: {
    xxs: SPACING.xxs,
    xs: SPACING.xs,
    sm: SPACING.sm,
    md: SPACING.md,
    lg: SPACING.lg,
    xl: SPACING.xl,
    xxl: SPACING["2xl"],
    pad: SPACING.lg,
    padBubble: `${SPACING.md} ${SPACING.lg}`,
    gap: SPACING["3xl"],
  },
  size: {
    controlSm: CONTROL_HEIGHT.sm,
    controlMd: CONTROL_HEIGHT.md,
    controlLg: CONTROL_HEIGHT.lg,
    target: CONTROL_HEIGHT.sm,
    control: CONTROL_HEIGHT.md,
    icon: CONTROL_HEIGHT.md,
    button: CONTROL_HEIGHT.lg,
    inputMinHeight: CONTROL_HEIGHT.lg,
    border: "1px",
    focusRing: FOCUS.ring,
    focusRingGap: FOCUS.gap,
    focusOffset: FOCUS.offset,
    // the 2 px line `.input::after` draws along a focused field's bottom edge
    inputUnderline: "2px",
  },
  shadow: { control: SHADOW.xs, card: SHADOW.md, panel: SHADOW["2xl"] },
  // the field's focus underline (and its border) at DGA's 0.2 s; every other motion keeps the chat's durations
  motion: { durationUnderline: MOTION.duration, ease: MOTION.ease },
} satisfies ChatTheme;

/** DGA's type, set only with `font: true`. */
const type = {
  family: TYPE.family,
  size: TYPE.sm,
  sizeSmall: TYPE.xs,
  sizeXSmall: TYPE.xs,
  sizeTitle: TYPE.md,
  sizeInput: TYPE.md,
  lineHeight: TYPE.lineHeightSm,
  lineHeightTight: TYPE.lineHeightRatio,
  weight: TYPE.medium,
  weightStrong: TYPE.semibold,
} satisfies ChatTheme["font"];

/** Light: the package's `:root` variables. */
const lightColor = {
  bg: BASE.white, // --background-white
  fg: BASE.black, // --text-default
  muted: NEUTRAL[500], // --text-secondary-paragraph
  soft: NEUTRAL[100], // --background-neutral-100
  line: NEUTRAL[300], // --border-neutral-primary
  accent: SA_GREEN[600], // --button-background-primary-default
  accentInk: BASE.white, // --text-oncolor-primary
  danger: RED[600], // --button-background-danger-primary-default
  success: GREEN[700], // --text-success
  warning: YELLOW[700], // --text-warning (5.4:1 on white)
  inputBg: BASE.white, // --form-field-background-default
  inputLine: NEUTRAL[400], // --form-field-border-default
  focusRing: BASE.black, // --border-black
  // --background-error-25: the light red the package also offers; red 600 text keeps 4.7:1 on it (4.5:1 on red 50 does not)
  errorBg: RED[25],
  micActive: RED[600],
  micLevel: SA_GREEN[600],
  readAloudActive: SA_GREEN[600],
  voiceActive: SA_GREEN[600],
  voiceSpeaking: BLUE[600], // --background-info
  voiceEnd: RED[600],
  voiceEndInk: BASE.white,
  // primary (--button-background-primary-*)
  primaryHover: SA_GREEN[700],
  primaryPressed: SA_GREEN[900],
  primarySelected: SA_GREEN[800],
  // neutral, the package's "secondary" (--button-background-neutral-*; its hover equals its rest in light)
  neutralInk: BASE.black,
  neutralHover: NEUTRAL[100],
  neutralPressed: NEUTRAL[200],
  neutralSelected: NEUTRAL[200],
  // subtle (.dga-btn--subtle: --text-default on nothing, the neutral backgrounds when hovered and pressed)
  subtleInk: BASE.black,
  subtleHover: NEUTRAL[100],
  subtlePressed: NEUTRAL[200],
  subtleSelected: NEUTRAL[200],
  // outline (.dga-btn--secondary-outline)
  outlineInk: BASE.black,
  outlineHover: NEUTRAL[100],
  outlinePressed: NEUTRAL[200],
  outlineSelected: NEUTRAL[200],
  // danger (.dga-btn--des-primary, --button-background-danger-primary-*)
  dangerInk: BASE.white,
  dangerHover: RED[700],
  dangerPressed: RED[900],
  dangerSelected: RED[800],
  // disabled (--background-disabled, --text-default-disabled, --border-disabled)
  disabledBg: NEUTRAL[200],
  disabledInk: NEUTRAL[400],
  disabledInkSubtle: NEUTRAL[400],
  disabledLine: NEUTRAL[400],
  // fields (--form-field-border-*): focus keeps the border and adds the underline
  inputLineHover: NEUTRAL[700],
  inputLineFocus: NEUTRAL[400],
  inputLineError: RED[700],
  inputLineReadonly: NEUTRAL[300], // --border-neutral-primary
  inputUnderline: NEUTRAL[950], // --form-field-border-pressed
  // links (--link-primary-*). Readability wins over the literal value (design D13): DGA's hover (SA green 400,
  // #54c08a, 2.3:1 on white) and pressed (SA green 300, #88d8ad, 1.7:1) fail AA as text. 500 fails too (3.9:1) and
  // 600 is the link at rest, so hover and pressed take the next darker steps, which pass and still differ from it.
  link: SA_GREEN[600],
  linkHover: SA_GREEN[700], // DGA: SA_GREEN[400]
  linkPressed: SA_GREEN[800], // DGA: SA_GREEN[300]
  focusRingGap: BASE.white,
} satisfies ChatTheme["color"];

/** Dark: the package's `[data-theme=dark]` variables, except `DARK_READABLE`. */
const darkColor = {
  bg: NEUTRAL[950], // --background-white
  fg: BASE.white, // --text-default
  muted: NEUTRAL[200], // --text-secondary-paragraph
  soft: NEUTRAL[800], // --background-neutral-100
  line: NEUTRAL[500], // --border-neutral-primary
  accent: SA_GREEN[600],
  accentInk: BASE.white,
  danger: DARK_READABLE.danger,
  success: GREEN[600], // --text-success
  warning: YELLOW[400], // the lighter yellow DGA's dark surfaces use (10.3:1 on neutral 950)
  inputBg: NEUTRAL[800], // --form-field-background-default
  inputLine: NEUTRAL[500], // --form-field-border-default
  focusRing: BASE.white, // --border-black
  errorBg: NEUTRAL[800], // --background-error-50
  micActive: DARK_READABLE.danger,
  micLevel: SA_GREEN[600],
  readAloudActive: SA_GREEN[600],
  voiceActive: SA_GREEN[600],
  voiceSpeaking: BLUE[600], // --background-info
  // a filled button with white ink: the package's red reads 4.8:1 there
  voiceEnd: RED[600],
  voiceEndInk: BASE.white,
  primaryHover: SA_GREEN[700],
  primaryPressed: SA_GREEN[900],
  primarySelected: SA_GREEN[800],
  neutralInk: BASE.white,
  neutralHover: NEUTRAL[700],
  neutralPressed: NEUTRAL[600],
  neutralSelected: NEUTRAL[700],
  subtleInk: BASE.white,
  subtleHover: NEUTRAL[800],
  subtlePressed: NEUTRAL[600],
  subtleSelected: NEUTRAL[700],
  outlineInk: BASE.white,
  outlineHover: NEUTRAL[800],
  outlinePressed: NEUTRAL[600],
  outlineSelected: NEUTRAL[700],
  dangerInk: NEUTRAL[950],
  dangerHover: DARK_READABLE.dangerHover,
  dangerPressed: DARK_READABLE.dangerPressed,
  dangerSelected: DARK_READABLE.dangerSelected,
  disabledBg: NEUTRAL[700],
  disabledInk: NEUTRAL[400],
  disabledInkSubtle: NEUTRAL[400],
  disabledLine: NEUTRAL[400],
  inputLineHover: NEUTRAL[200],
  inputLineFocus: NEUTRAL[500],
  // the package keeps red 700 here (2.2:1 on the dark field); the readable red marks the field as the text does
  inputLineError: DARK_READABLE.danger,
  inputLineReadonly: NEUTRAL[500],
  inputUnderline: NEUTRAL[25], // --form-field-border-pressed
  link: DARK_READABLE.link,
  linkHover: DARK_READABLE.linkHover,
  linkPressed: DARK_READABLE.linkPressed,
  focusRingGap: NEUTRAL[950],
} satisfies ChatTheme["color"];

/**
 * The DGA theme, one theme per color scheme: pass it as `theme`, or build on it with `extendChatTheme`. It sets the
 * colours and every interactive state, radius, spacing, control sizes, shadows, the focus indicator, the field's
 * focus underline and its 0.2 s motion, Send's 4 px corners, the warning colour, and (unless `font: false`) the type. Each call returns new objects.
 *
 * @example
 * import { dga } from "@webmcp-agents/client/themes/dga";
 * <AgentChat theme={dga()} />
 */
export function dga(options: DgaThemeOptions = {}): { light: ChatTheme; dark: ChatTheme } {
  const font = options.font === false ? undefined : { ...type };
  const scheme = (color: ChatTheme["color"]): ChatTheme => ({
    color: { ...color },
    ...(font ? { font: { ...font } } : {}),
    radius: { ...shared.radius },
    space: { ...shared.space },
    size: { ...shared.size },
    shadow: { ...shared.shadow },
    motion: { ...shared.motion },
  });
  return { light: scheme(lightColor), dark: scheme(darkColor) };
}
