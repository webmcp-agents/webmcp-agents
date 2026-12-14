/**
 * The public shapes of chat customization: the parts, the theme, the message catalog and the replaceable components.
 * Plain data where it can be (a theme and a catalog are valid JSON), so a page can load them from a CMS.
 */
import type { ComponentType, CSSProperties, KeyboardEvent, PointerEvent, ReactNode, RefObject } from "react";
import type { WebAgentStep } from "../agent";
import type { ConfirmProps, DeclineProps } from "../session/confirm-controls";
import type { MicButtonProps } from "../components/MicButton";
import type { QuoteButtonProps } from "../components/QuoteButton";
import type { QuoteChipProps } from "../components/QuoteChip";
import type { ReadAloudProps } from "../components/ReadAloud";
import type { VoiceControlProps } from "../components/VoiceControl";
import type { AdapterStatus, AgentAdapter, AgentMessage, AgentPart, ModelChoice, QuoteInput } from "../types";
import type { ChatUICall } from "../ui/types";
import type { CHAT_PARTS } from "./parts";
import type { THEME_GROUPS } from "./tokens";

/**
 * Every element the chat renders. Also the value of its `data-wa-part` attribute, the key of `classNames` and
 * `styles`, and what a CSS selector targets: `[data-wa-part="toolCard"][data-state="awaiting-confirmation"]`.
 * The drawing inside an icon (`<path>`, `<rect>`) belongs to its `icon`. The list is `CHAT_PARTS`.
 */
export type ChatPart = (typeof CHAT_PARTS)[number];

type Group<K extends readonly string[]> = Partial<Record<K[number], string>>;

/**
 * The colours of every interactive state (design D10), part of `ChatTheme.color`. Each is optional and derives from
 * the base colours unless set, so a theme that sets only `accent` keeps the looks of the chat before these existed.
 * The five button variants: `primary` (filled with `accent`: Send, Confirm), `neutral` (filled with `soft`),
 * `subtle` (no surface until hovered: the header's icon buttons), `outline` (bordered: the suggestions), `danger`.
 */
export interface ChatStateColors {
  /** The primary button hovered. Default: `accent` mixed with 12% `fg`. */
  primaryHover?: string;
  /** The primary button pressed. Default: `accent` mixed with 20% `fg`. */
  primaryPressed?: string;
  /** The primary button selected (pressed in, `aria-pressed`). Default: `primaryPressed`. */
  primarySelected?: string;
  /** The neutral button's text and icon. Default: `fg`. */
  neutralInk?: string;
  /** The neutral button hovered. Default: `soft` mixed with 6% `fg`. */
  neutralHover?: string;
  /** The neutral button pressed. Default: `soft` mixed with 12% `fg`. */
  neutralPressed?: string;
  /** The neutral button selected. Default: `neutralPressed`. */
  neutralSelected?: string;
  /** The subtle (icon) button's text and icon at rest. Default: `muted`; hovered it takes `fg`. */
  subtleInk?: string;
  /** The subtle button hovered. Default: `soft`. */
  subtleHover?: string;
  /** The subtle button pressed. Default: `soft` mixed with 6% `fg`. */
  subtlePressed?: string;
  /** The subtle button selected (a toggle that is on). Default: `soft`. */
  subtleSelected?: string;
  /** The outline button's text. Default: `fg`. */
  outlineInk?: string;
  /** The outline button hovered. Default: `soft`. */
  outlineHover?: string;
  /** The outline button pressed. Default: `soft` mixed with 6% `fg`. */
  outlinePressed?: string;
  /** The outline button selected. Default: `soft`. */
  outlineSelected?: string;
  /** The danger button's text and icon. Default: `bg`. */
  dangerInk?: string;
  /** The danger button hovered. Default: `danger` mixed with 12% `fg`. */
  dangerHover?: string;
  /** The danger button pressed. Default: `danger` mixed with 20% `fg`. */
  dangerPressed?: string;
  /** The danger button selected. Default: `dangerPressed`. */
  dangerSelected?: string;
  /** A disabled filled button's surface. Default: what 40% opacity drew: `accent` 40% over `bg`. */
  disabledBg?: string;
  /** A disabled filled button's text and icon. Default: `accentInk` 40% over `bg`. */
  disabledInk?: string;
  /** A disabled subtle, outline or link button's text and icon. Default: `muted` 40% over `bg`. */
  disabledInkSubtle?: string;
  /** A disabled control's border. Default: `line` at 40%. */
  disabledLine?: string;
  /** A field's border hovered. Default: `inputLine` (no change). */
  inputLineHover?: string;
  /** A field's border while focused. Default: `focusRing`. */
  inputLineFocus?: string;
  /** An invalid field's border. Default: `danger`. */
  inputLineError?: string;
  /** A read-only field's border. Default: `inputLine`. */
  inputLineReadonly?: string;
  /** The underline drawn inside a focused field's bottom edge, `size.inputUnderline` thick (0 by default). Default: `focusRing`. */
  inputUnderline?: string;
  /** A link in the thread. Default: `accent`. */
  link?: string;
  /** A link hovered. Default: `link`. */
  linkHover?: string;
  /** A link pressed. Default: `linkHover`. */
  linkPressed?: string;
  /** The focus ring's inner stroke, between the control and the ring, `size.focusRingGap` thick (0 by default). Default: transparent. */
  focusRingGap?: string;
  /**
   * A warning: the frame and title of a `show_notice` with `tone: "warning"`. Default: amber, `#b45309` in light
   * (4.5:1 on white) and `#fbbf24` in dark.
   */
  warning?: string;
  /** Voice mode's End button. Default: `danger`. */
  voiceEnd?: string;
  /** The text and icon on End. Default: white. */
  voiceEndInk?: string;
}

/** The control sizes and the state strokes of `ChatTheme.size` (design D10), each optional. */
export interface ChatControlSizes {
  /** A small control's height (an inline icon button). Default: `target` (24px, the minimum target). */
  controlSm?: string;
  /** A medium control's height (the header's buttons). Default: `control` (32px). */
  controlMd?: string;
  /** A large control's height (Send, the message box's one line). Default: `inputMinHeight` (40px). */
  controlLg?: string;
  /** The underline inside a focused field's bottom edge. Default 0 (none). */
  inputUnderline?: string;
  /** The focus ring's inner gap (`color.focusRingGap`). Default 0 (none). */
  focusRingGap?: string;
  /** The width of one bar of voice mode's wave. Default 3px. */
  waveBar?: string;
  /** The widest a status line under a button grows. Default 256px. */
  statusMax?: string;
  /**
   * The least an icon button measures under a coarse pointer (`@media (pointer: coarse)`: touch), whatever its size
   * with a mouse (WCAG 2.5.5 asks 44 px). Default 44px.
   */
  targetCoarse?: string;
}

/**
 * A serializable theme: every key maps to one `--wa-chat-*` variable (`color.accentInk` → `--wa-chat-color-accent-ink`).
 * Any CSS value works (`"oklch(0.62 0.19 255)"`, `"var(--brand)"`, `"clamp(…)"`). Keys that are not tokens are
 * ignored, and a value holding `;`, `{` or `}` is dropped, so JSON from a CMS can never write an invalid property.
 */
export interface ChatTheme {
  /** Colors. `accent` is the launcher, the send button and the person's bubble. Default: the 0.4.0 palette. */
  color?: Group<(typeof THEME_GROUPS)["color"]> & ChatStateColors;
  /** Type. `size` is the body text (14px), `sizeInput` the composer (16px: no zoom on iOS). */
  font?: Group<(typeof THEME_GROUPS)["font"]>;
  /** Corner radii. `bubble`, `card` and `control` follow `panel` (2, 4 and 6 px less) unless set. */
  radius?: Group<(typeof THEME_GROUPS)["radius"]> & {
    /** The message box: a pill on one line, a rounded box as it grows. Default 24px. */
    composer?: string;
    /** Send and Stop. Default: `pill` (round); DGA's preset squares them to its 4 px buttons. */
    send?: string;
  };
  /**
   * Spacing: `gap` (the floating chat's distance from the edges), `pad` (the panel's padding), `padBubble`, a scale
   * `xxs`…`xxl` (2–14 px), `insetBottom`. `insetLeft` / `insetRight` are written by the chat on `<html>` while it
   * docks (the room the page makes): read them to keep your own fixed UI clear.
   */
  space?: Group<(typeof THEME_GROUPS)["space"]>;
  /** Sizes: the floating panel (`width`, `maxHeight`), the docked panel's first width (`dockWidth`), controls, borders. */
  size?: Group<(typeof THEME_GROUPS)["size"]> & ChatControlSizes;
  /** Shadows of the panel, the launcher, the floating "jump" button (`card`), the chosen switch and the restore chip. */
  shadow?: Group<(typeof THEME_GROUPS)["shadow"]>;
  /** Easing, durations and the distances things move. Reduced motion turns movement off whatever these say. */
  motion?: Group<(typeof THEME_GROUPS)["motion"]> & {
    /** One swing of voice mode's wave when it has no level to follow. Default 0.9s. */
    durationWave?: string;
    /** A field's border and focus underline changing (the message box). Default: `durationFast`. */
    durationUnderline?: string;
  };
  /** The chat's stacking order. Default: just under the agent cursor (`calc(var(--agent-z) - 2)`). */
  z?: string;
  /** The resize handle's stacking order inside the panel. Default 1. */
  zHandle?: string;
}

/** One theme, or one per color scheme (applied with `prefers-color-scheme`, or forced by `colorScheme`). */
export type ChatThemeInput = ChatTheme | { light?: ChatTheme; dark?: ChatTheme };

/**
 * A string, or a function of its values (for word order and plurals a template cannot express). A string may hold
 * `{name}` placeholders and ICU-style plurals: `"{count, plural, one {# step} other {# steps}}"`.
 */
export type Message<V = never> = [V] extends [never] ? string : string | ((values: V) => string);

/** Every failure the chat can explain, by code. `unknown` is the fallback for anything else. */
export type ChatErrorCode =
  | "chat_disabled"
  | "rate_limited"
  | "daily_limit"
  | "bad_request"
  | "network"
  | "session"
  // the chat's `model` names a model the server does not define
  | "unknown_model"
  | "busy"
  | "provider_auth"
  | "model_unavailable"
  | "provider_limit"
  | "request_too_large"
  | "max_steps"
  | "aborted"
  | "run_failed"
  // the microphone (dictation, a voice conversation): blocked, absent, an insecure page, any other capture failure
  | "microphone_blocked"
  | "microphone_missing"
  | "microphone_insecure"
  | "microphone_failed"
  // a voice engine: an endpoint without its key, a language it lacks, WebGPU missing, none in this browser, a phrase
  // over the endpoint's limit, any other failure
  | "voice_not_configured"
  | "voice_language_unsupported"
  | "voice_needs_webgpu"
  | "voice_unavailable"
  // the server offers voice mode, and the page cannot load its provider's package
  | "voice_mode_unavailable"
  | "voice_limit"
  | "voice_failed"
  // read-aloud: no voice speaks the reply's language, a text over the speech endpoint's limit, any other synthesis failure
  | "speech_language"
  | "speech_too_long"
  | "speech_failed"
  | "unknown";

/**
 * Every user-visible string, `aria-label`, `placeholder`, `title` and screen-reader announcement of the chat. No
 * string exists outside this object. The English defaults are `en`; a page overrides any part (`ChatMessagesInput`).
 */
export interface ChatMessages {
  /** The panel's heading. Default "Assistant". The `title` prop, when given, wins. */
  title: string;
  /** The launcher's accessible name. Default "Open {title}" / "Close {title}", the title in lower case. */
  launcher: { open: Message<{ title: string }>; close: Message<{ title: string }> };
  /** The header's icon buttons. */
  header: { close: string; newChat: string };
  /** The message box. `label` is its accessible name, `placeholder` the hint inside it. */
  composer: {
    placeholder: string;
    send: string;
    stop: string;
    label: string;
    /** The placeholder while a question the model asked in the thread waits: the person may answer it or write instead. */
    placeholderAnswer: string;
  };
  /** The empty conversation: an optional heading (`title`, empty by default: not shown) and the paragraph. */
  empty: { title: string; hint: string };
  /**
   * The adapter switcher: its group name (`label`) and the names of built-in adapters (`cloud` before the endpoint
   * reports its model, `cloudNamed` after; `onDevice`). `unavailable` is the tooltip of an adapter that cannot run.
   */
  adapter: { label: string; cloud: string; cloudNamed: Message<{ model: string }>; onDevice: string; unavailable: string };
  /**
   * The model picker: its `label`, an option's suffixes (`recommended`, `cached`, applied to `{model}`), and the line
   * under it (`sizeCached`, `sizeDownload`, `onDevice`). `size` formats a byte count (`formatted` is already
   * localized, e.g. "1.4 GB"); `pick` names the select when there is no visible label.
   */
  model: {
    label: string;
    pick: string;
    recommended: Message<{ model: string }>;
    cached: Message<{ model: string }>;
    onDevice: string;
    sizeCached: Message<{ size: string }>;
    sizeDownload: Message<{ size: string }>;
    size: Message<{ bytes: number; formatted: string }>;
  };
  /**
   * The on-device model: the offer, the download and the load. `percent` is 0–100, `formatted` the localized percent
   * ("42%"); `size`, `done`, `total` are localized byte counts.
   */
  download: {
    offer: string;
    size: Message<{ size: string }>;
    sizeUnknown: string;
    privacy: string;
    start: string;
    /** Closes an offer nobody has to take now (a voice download), and returns to the control that opened it. */
    notNow: string;
    useOther: Message<{ adapter: string }>;
    otherFallback: string;
    title: string;
    loadingTitle: string;
    starting: string;
    firstStart: string;
    alreadyHere: string;
    downloading: Message<{ percent: number; formatted: string }>;
    loading: Message<{ percent: number; formatted: string }>;
    progress: Message<{ percent: number; formatted: string }>;
    progressBytes: Message<{ percent: number; formatted: string; done: string; total: string }>;
    label: string;
    loadingLabel: string;
    cancel: string;
    failed: string;
    loadFailed: string;
    retry: string;
    ready: string;
  };
  /**
   * A tool call's card: its state chip (each a function of `{tool}`, the tool's readable name), the prompt while it
   * waits for the person, the "Show me" link, a sub-agent's name (`agent`), and labels for custom cards.
   */
  tool: {
    running: Message<{ tool: string }>;
    awaitingConfirmation: Message<{ tool: string }>;
    /** A call the chat shows itself (a catalog component) waiting for the person's answer. */
    awaitingAnswer: Message<{ tool: string }>;
    done: Message<{ tool: string }>;
    failed: Message<{ tool: string }>;
    cancelled: Message<{ tool: string }>;
    confirmOnPage: string;
    showOnPage: string;
    /** The card's buttons for a call parked on the confirm gate: confirm it, or decline it, from the chat. */
    confirm: string;
    decline: string;
    /** Their accessible names: the action, the tool's readable name and its prompt (what the person approves). */
    confirmLabel: Message<{ tool: string; prompt: string }>;
    declineLabel: Message<{ tool: string; prompt: string }>;
    agent: Message<{ agent: string }>;
    /** A skill load's name on its card (`load_skill`, answered on the server): `{name}` is the skill's name. */
    skill: Message<{ name: string }>;
    /** A skill file read's name on its card (`read_skill_file`): the file's relative `{path}` and the skill's `{name}`. */
    skillFile: Message<{ name: string; path: string }>;
    input: string;
    output: string;
    showDetails: string;
    hideDetails: string;
    /** Read in place of a masked value (drawn as dots) in a call's input or result. */
    hidden: string;
    /** Where a call ran, on its row (R-ORIGIN-1): the page, or the server. */
    onPage: string;
    onServer: string;
    /** A finished server call whose tool shows no `display` line. */
    serverDone: string;
    /** A finished server call's `display` line. */
    serverResult: Message<{ display: string }>;
    /** The question of a `confirm: true` server call waiting in the chat. */
    confirmServer: Message<{ tool: string }>;
  };
  /** A sub-agent's run, for custom cards (the built-in card names the agent with `tool.agent`). */
  subagent: { working: Message<{ agent: string }>; finished: Message<{ agent: string }> };
  /**
   * The model's thoughts: the row while it thinks (`thinking`), its title once done (`thoughtFor`, the whole
   * seconds in `{seconds}`, plural-aware; `thoughtBriefly` under one second), and `show` / `hide` (also the title
   * of a restored conversation's row, whose duration is not known).
   */
  reasoning: {
    thinking: string;
    show: string;
    hide: string;
    thoughtFor: Message<{ seconds: number }>;
    thoughtBriefly: string;
  };
  /**
   * A step's title in the built-in steps list (a tool call, a skill, a sub-agent's run): one sentence that says what
   * happens or happened, so the state is never colour alone. `{tool}` is the tool's name in words, `{agent}` a
   * sub-agent's. `error` names the failure's text in the opened row.
   */
  step: {
    running: Message<{ tool: string }>;
    done: Message<{ tool: string }>;
    failed: Message<{ tool: string }>;
    cancelled: Message<{ tool: string }>;
    awaitingConfirmation: Message<{ tool: string }>;
    awaitingAnswer: Message<{ tool: string }>;
    waitingForYou: Message<{ tool: string }>;
    agentRunning: Message<{ agent: string }>;
    agentDone: Message<{ agent: string }>;
    agentFailed: Message<{ agent: string }>;
    agentCancelled: Message<{ agent: string }>;
    /** A call the person refused (Decline in the chat or on the page): "You declined {tool}". */
    declined: Message<{ tool: string }>;
    error: string;
    /** The label of a long result that is cut short, and of the control that shows it whole. */
    showMore: string;
    showLess: string;
  };
  /** A code block's copy button (a tool's input and result): its name, and what it says (and announces) once copied. */
  code: { copy: string; copied: string };
  /** A step count, for custom parts: `"{count, plural, one {# step} other {# steps}}"`. */
  steps: Message<{ count: number }>;
  /** Keyed by error code (adapter, session and server). `unknown` is the fallback. */
  errors: Record<ChatErrorCode, string>;
  /** The error's button: run the interrupted turn again. */
  retry: string;
  /**
   * Screen-reader announcements (a visually hidden live region). `waitingToConfirm` is read once when a tool parks
   * on the confirm gate (the card offers Confirm and Decline); `waitingForYou` when a tool waits on the page for
   * something only the person can do there; the others are for custom announcers.
   */
  live: {
    thinking: string;
    answered: string;
    toolStarted: Message<{ tool: string }>;
    waitingForYou: Message<{ tool: string }>;
    waitingToConfirm: Message<{ tool: string }>;
  };
  /** The message list: its accessible name, the "working" indicator, and the button back to the newest message. */
  conversation: {
    label: string;
    working: string;
    jumpToLatest: string;
    /** The same button's label when something arrived while the person was scrolled up. */
    newMessages: string;
    /** Under a reply the person stopped with Stop (voice mode's barge-in says `voice.mode.cutShort` instead). */
    stopped: string;
    /** The working indicator's visible label beside its spinner (`working` is what the status announces). */
    workingLabel: string;
    /** Read before each of the person's messages by screen readers, so the two sides of the conversation are told apart. */
    youSaid: string;
    /** Read before each of the assistant's messages by screen readers. */
    assistantSaid: string;
  };
  /** The line above the composer while the adapter gets ready (`notReady`: the registry block's catch-all). */
  status: {
    connecting: string;
    needsDownload: string;
    notReady: string;
    /** A spinner's name when nothing more specific is known. */
    loading: string;
  };
  /**
   * The registry blocks' trace lines (`@webmcp-agents` shadcn registry): a tool call (`{tool}`, its name in words),
   * a call parked on the page, a sub-agent's run (`{agent}`), and reasoning once it is done (`thought`).
   */
  trace: {
    running: Message<{ tool: string }>;
    waiting: Message<{ tool: string }>;
    done: Message<{ tool: string }>;
    doneNote: string;
    cancelled: Message<{ tool: string }>;
    failed: Message<{ tool: string }>;
    confirmTitle: string;
    confirmFallback: Message<{ tool: string }>;
    agentRunning: Message<{ agent: string }>;
    agentDone: Message<{ agent: string }>;
    agentCancelled: Message<{ agent: string }>;
    agentFailed: Message<{ agent: string }>;
    agentBadge: string;
    thought: string;
  };
  /** The suggestions row: its accessible name and the one built-in suggestion. */
  suggestions: { label: string; fallback: string };
  /** The docked panel's resize handle. */
  resize: string;
  /** The resize handle's tooltip: how to use it. */
  resizeHint: string;
  /**
   * The UI catalog's built-in components (`@webmcp-agents/chat/ui`): their buttons, the form's field messages, the
   * line that says how a question ended (`answered` with `{answer}`, the answer in words), a notice's tone said in
   * words, the name of a group the model gave no title (`untitled`) and the hint on a link that opens a new tab.
   */
  ui: {
    confirm: string;
    decline: string;
    submit: string;
    skip: string;
    choose: string;
    required: string;
    fieldRequired: string;
    invalidEmail: string;
    invalidNumber: string;
    pickOne: string;
    yes: string;
    no: string;
    answered: Message<{ answer: string }>;
    confirmed: string;
    declined: string;
    dismissed: string;
    untitled: string;
    opensInNewTab: string;
    /** The mark on a field the person may leave empty. */
    optional: string;
    tone: { info: string; success: string; warning: string; error: string };
  };
  /**
   * Restore (0.4.0): the per-message button (`button`, with `{message}`, the message cut to 42 characters, or
   * `untitled`), its tooltip (`hint`), the confirm step (`confirm`, `confirmQuestion` naming the pair, `cancel`) and
   * the note after it (`done`).
   */
  restore: {
    button: Message<{ message: string }>;
    hint: string;
    untitled: string;
    confirm: string;
    confirmQuestion: string;
    cancel: string;
    done: string;
  };
  /**
   * Voice. `mic`: the composer's microphone button, its accessible name per state (`start`, `preparing`, `stop`,
   * `stopping`) and what is announced once (`started`, `stopped`, `discarded`). `languageUnsupported` names the
   * transcriber (`{model}`) and the language in words (`{language}`). `download`: the speech model's offer in the
   * download card (`offer`, `privacy`), and `fallbackModel` when the transcriber has no name.
   */
  voice: {
    mic: {
      start: string;
      preparing: string;
      stop: string;
      stopping: string;
      started: string;
      stopped: string;
      discarded: string;
      /** The button that drops the words dictated so far (Escape does the same). */
      discard: string;
    };
    /**
     * The microphone picker of the registry's mic-selector block: the trigger's name (`{device}`), the menu's heading,
     * the system default entry, and an input the browser has not named yet (`{number}`).
     */
    device: { label: Message<{ device: string }>; menu: string; default: string; unnamed: Message<{ number: number }> };
    languageUnsupported: Message<{ model: string; language: string }>;
    download: { offer: Message<{ model: string }>; privacy: string; fallbackModel: string };
    /**
     * Read-aloud, the speaker button on a reply: its accessible name per state (`start`, `preparing`, `stop`), what is
     * announced once (`started`, `stopped`), `generated` (the button's tooltip: the voice is synthetic, as Supertonic
     * 3's license asks), `unsupported` (no voice speaks `{language}`), and the on-device voice's download offer
     * (`offer` with the size in `{size}`, `privacy`).
     */
    read: {
      start: string;
      preparing: string;
      stop: string;
      started: string;
      stopped: string;
      generated: string;
      unsupported: Message<{ language: string }>;
      offer: Message<{ size: string }>;
      privacy: string;
    };
    /**
     * Voice mode: the button's name (`start`, `end`), mute (`mute`, `unmute`), the state in words (`state`), why a
     * session ended (`ended`, by its reason; `error` takes the failure in `{reason}`), the line spoken once when a
     * gated tool waits for a click (`needsClick`, the tool in words in `{tool}`, its prompt in `{prompt}`), the one
     * download offer for every model (`download.offer` lists `{models}`, each an `item` with `{model}` and `{size}`;
     * `fallbackModels` when the engine names none) and `cutShort`, the mark on a reply the person talked over.
     */
    mode: {
      start: string;
      end: string;
      /** The End button's visible text while a session runs ("End"); `end` is its accessible name. */
      hangUp: string;
      mute: string;
      unmute: string;
      state: { connecting: string; listening: string; thinking: string; speaking: string; muted: string };
      ended: { user: string; idle: string; "max-duration": string; disconnected: string; error: Message<{ reason: string }> };
      needsClick: Message<{ tool: string; prompt: string }>;
      download: {
        offer: Message<{ models: string }>;
        item: Message<{ model: string; size: string }>;
        privacy: string;
        fallbackModels: string;
      };
      cutShort: string;
    };
  };
  /**
   * Text selection: the quote button (`button`), the chips' list name (`list`), a chip's remove button (`remove`, the
   * quote's start in `{quote}`), the shortened mark (`shortened`), what is announced (`added`, `removed`), and why a
   * quote was not added (`limit` with `{max}`, `duplicate`).
   */
  quote: {
    button: string;
    list: string;
    remove: Message<{ quote: string }>;
    shortened: string;
    added: string;
    removed: string;
    limit: Message<{ max: number }>;
    duplicate: string;
  };
}

/** A partial at any depth: what `messages` takes. */
export type DeepPartial<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> | null }
    : T;

/**
 * A partial override of the catalog, at any depth. Plain JSON is valid: `{name}` placeholders and plurals are
 * interpolated. A key left out, or set to `null`, shows the English default.
 */
export type ChatMessagesInput = DeepPartial<ChatMessages>;

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string | ((values: never) => string)
    ? `${P}${K}`
    : T[K] extends object
      ? Leaves<T[K], `${P}${K}.`>
      : never;
}[keyof T & string];

/** A catalog entry by its path: `"composer.send"`, `"errors.network"`, `"tool.running"`. */
export type MessageKey = Leaves<ChatMessages>;

/** Values a message is filled with. Numbers are formatted for the locale. */
export type MessageValues = Record<string, string | number | boolean | undefined>;

/** Locale-aware formatting, the same the chat uses. */
export interface ChatFormat {
  /** A number, grouped for the locale: `1234` → "1,234". */
  number(value: number): string;
  /** A fraction as a percent, rounded: `0.42` → "42%". */
  percent(fraction: number): string;
  /** A byte count, in MB under a gigabyte, else GB with one decimal: "380 MB", "1.4 GB". */
  bytes(bytes: number): string;
}

/**
 * Look up a message by key and fill it. Never returns `undefined` or the key: a missing entry is the English default,
 * an unknown key is `""`, and a message function that throws falls back to English.
 */
export type Translate = ((key: MessageKey, values?: MessageValues) => string) & {
  /** The locale actually used (an invalid tag falls back to "en"). */
  readonly locale: string;
  /** The merged catalog (English under the overrides). */
  readonly messages: ChatMessages;
  /** Formatting for that locale. */
  readonly format: ChatFormat;
};

/** The names of the chat's built-in icons. */
export type IconName =
  | "chat"
  | "close"
  | "send"
  | "stop"
  | "reset"
  | "down"
  | "restore"
  | "check"
  | "cancel"
  | "mic"
  | "micOff"
  | "speaker"
  | "voice"
  | "hangUp"
  | "quote"
  | "chevronDown"
  | "chevronRight"
  | "spinner"
  | "copy"
  | "search"
  | "alert"
  | "info";

/** Props every replaceable part receives. Spread `partProps` on your root element to keep the hooks and a11y. */
export interface PartProps {
  /** `data-wa-part`, the part's classes (the built-in ones and yours) and its `styles` entry. */
  partProps: { "data-wa-part": ChatPart; className?: string; style?: CSSProperties };
  /** The merged catalog. */
  messages: ChatMessages;
  /** The translate function for this chat's catalog and locale. */
  t: Translate;
  /** What the built-in part would render inside itself, when it has content: wrap it or leave it out. */
  children?: ReactNode;
}

/** The parts an app can replace with its own component (`components={{ ToolCard }}`). */
export interface ChatComponents {
  /** The round button that opens and closes the panel. */
  Launcher: ComponentType<PartProps & { open: boolean; toggle(): void; busy: boolean }>;
  /** The panel's header: the title, New chat (`canReset`) and Close. */
  Header: ComponentType<PartProps & { title: string; titleId: string; close(): void; reset(): void; canReset: boolean }>;
  /** One message of the conversation; `children` are its rendered parts. */
  Message: ComponentType<PartProps & { message: AgentMessage }>;
  /** Plain text (model or person): paragraphs, never HTML. */
  Text: ComponentType<PartProps & { text: string; streaming: boolean }>;
  /**
   * A tool call. `call` is redacted (sensitive fields masked); `part` is the raw part; `children` the nested run.
   * `confirmProps` / `declineProps`: only while core's confirm gate waits on this call; spread each on a button of
   * your own and the person's click on it confirms or declines (there is no handler to call).
   */
  ToolCard: ComponentType<
    PartProps & {
      call: WebAgentStep;
      part: Extract<AgentPart, { type: "tool" }>;
      confirmProps?: ConfirmProps;
      declineProps?: DeclineProps;
    }
  >;
  /**
   * A catalog call (`ui`): `call` is the component, its checked input, its state and `answer`; `children` the
   * component's own rendering. Wrap it, or render `call` your own way (`call.answer(outcome, value)` answers it).
   */
  UIComponent: ComponentType<PartProps & { call: ChatUICall }>;
  /**
   * The model's thoughts. The built-in row is closed by default; yours replaces it. `streaming`: the model is still
   * thinking. `durationMs`: how long it thought, once it is done and when known (a restored conversation has none).
   */
  Reasoning: ComponentType<PartProps & { text: string; streaming: boolean; durationMs?: number }>;
  /** Starter prompts for an empty conversation. */
  Suggestions: ComponentType<PartProps & { items: readonly string[]; pick(text: string): void }>;
  /**
   * The message box. `unavailable` says why it is disabled (the adapter is not ready), or is `null`.
   * `awaitingAnswer`: a catalog component waits for the person while `busy`; `send()` still works (it answers the
   * question `cancel` and sends), so offer Send when there is text and Stop when there is none.
   */
  Composer: ComponentType<
    PartProps & {
      value: string;
      setValue(v: string): void;
      send(): void;
      stop(): void;
      busy: boolean;
      awaitingAnswer: boolean;
      unavailable: string | null;
      inputRef: RefObject<HTMLTextAreaElement | null>;
      /** The microphone button, when the chat has a `transcriber`: place it (it brings its own state and press). */
      mic?: ReactNode;
      /**
       * The voice-mode control, when the chat has `voice`. The built-in composer shows it as the main button while the
       * box is empty, and Send once there is text.
       */
      voice?: ReactNode;
      /** A voice session runs (keep `voice` shown; its own button ends it). */
      voiceActive?: boolean;
      /** The dictation model's download card while it is offered or downloading. */
      download?: ReactNode;
      /** The pending quote chips (`textSelection`), to place above the message box. */
      quotes?: ReactNode;
      /**
       * Call first in the message box's keydown: Backspace at the start of an empty box removes the last chip. Returns
       * true when it handled the key.
       */
      onQuoteKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
    }
  >;
  /** The on-device model's offer, download progress, load, or failure. */
  DownloadCard: ComponentType<
    PartProps & {
      status: Extract<AdapterStatus, { state: "needs-download" | "downloading" | "loading" | "error" }>;
      bytes?: number;
      start(): void;
      cancel(): void;
      /** Not now, where the offer can wait (a voice download): closes it and returns focus to its control. */
      dismiss?: () => void;
      useOther?: () => void;
      otherLabel?: string;
      /** The heading in place of the default offer ("Download Whisper base to dictate"). */
      title?: string;
      /** The privacy line in place of the default one (dictation's model: speech stays on the device). */
      privacy?: string;
    }
  >;
  /**
   * The composer's microphone (dictation, with a `transcriber`): its `state`, the press (`toggle`, call it from the
   * click itself), the input `level` to poll while listening, its accessible `label`, whether it is `unavailable`,
   * the failure `message` and the live region's `announcement`, all in the page's language.
   */
  MicButton: ComponentType<PartProps & MicButtonProps>;
  /**
   * A finished reply's read-aloud button (with a `speaker`): the `message`, its `state` (`idle`, `preparing`,
   * `playing`), the press (`toggle`, call it from the click itself: the audio starts in that gesture), its accessible
   * `label`, the tooltip `hint` (says the voice is generated), whether it is `unavailable`, and the `failure` of the
   * last press, all in the page's language.
   */
  ReadAloud: ComponentType<PartProps & ReadAloudProps>;
  /**
   * Voice mode's control (with a `voice` engine): its `state` (`idle`, `connecting`, `listening`, `thinking`,
   * `speaking`), `muted`, the press (`toggle`, call it from the click itself: the microphone is asked for in it),
   * `toggleMute`, the input `level` to poll while listening, the accessible `label` and `muteLabel`, the state in words
   * (`stateLabel`), whether it is `unavailable`, why the last session ended (`message`) and the live region's
   * `announcement`, all in the page's language.
   */
  VoiceControl: ComponentType<PartProps & VoiceControlProps>;
  /**
   * The quote button at the end of the person's selection (`textSelection`): the `offer` (where the selection ends;
   * place it with `placeQuoteButton`), `quote` (call it from the press), the `label`, and `holdProps`: spread them on
   * the button, or the press drops the selection before `quote` reads it.
   */
  QuoteButton: ComponentType<PartProps & QuoteButtonProps>;
  /**
   * One quote chip: the `quote` (`text`, `shortened`, `source`), `remove` (the composer's chips only, not a sent
   * message's), `removeLabel` (names the quote) and `shortenedLabel`, in the page's language.
   */
  QuoteChip: ComponentType<PartProps & QuoteChipProps>;
  /** Which model the adapter runs, when it offers several. */
  ModelPicker: ComponentType<PartProps & { models: readonly ModelChoice[]; select(id: string): void; disabled: boolean }>;
  /** The empty conversation; `children` are the suggestions and the download card. */
  Empty: ComponentType<PartProps>;
  /**
   * The last run's failure, by code; `retry` is absent when retrying cannot help (chat not configured). `detail`: the
   * server's explanation (development only), shown as is.
   */
  Error: ComponentType<PartProps & { code: ChatErrorCode; retry?(): void; detail?: string }>;
  /** An icon, hidden from assistive tech (its button is named). */
  Icon: ComponentType<{ name: IconName; size?: number }>;
  /** The restore control of one user message (0.4.0): idle, or asking to confirm. */
  Restore: ComponentType<PartProps & { message: AgentMessage; confirming: boolean; ask(): void; confirm(): void; cancel(): void }>;
  /**
   * The adapter switcher, when the chat has several adapters: its group `label`, the `adapters` in order, the
   * `selected` id, `select` (call it from the person's choice), and whether switching is `disabled` (a run streams).
   */
  AdapterSwitcher: ComponentType<PartProps & ChatAdapterSwitcherProps>;
  /** The working indicator, while the agent works: `label` is the status it announces (`role="status"`). */
  Working: ComponentType<PartProps & { label: string }>;
  /**
   * The button back to the newest message: `visible` while the person has scrolled away from it, `jump` (scrolls
   * to the end and follows it again) and its `label`.
   */
  JumpButton: ComponentType<PartProps & { visible: boolean; jump(): void; label: string }>;
  /** The docked panel's resize handle: a focusable splitter. Spread `onPointerDown` and `onKeyDown` on it. */
  ResizeHandle: ComponentType<PartProps & ChatResizeHandleProps>;
  /**
   * A list of quote chips: the composer's pending quotes (`remove` given) or a sent message's (`sent`, no
   * `remove`). `notice` and `announcement` are the composer's only (why a quote was refused, the live region).
   */
  Quotes: ComponentType<PartProps & ChatQuotesProps>;
  /**
   * A tool's result (or error) inside its row: `text` already redacted and without the `Error [code]:` prefix,
   * `failed` for an error, `long` when the built-in row would clamp it. `call` and `part` as `ToolCard` gets them.
   */
  ToolResult: ComponentType<
    PartProps & { call: WebAgentStep; part: Extract<AgentPart, { type: "tool" }>; text: string; failed: boolean; long: boolean }
  >;
}

/** One adapter as the adapter switcher shows it. */
export interface ChatAdapterChoice {
  /** The adapter's id (`select` takes it). */
  id: string;
  /** Its name in the page's language. */
  label: string;
  /** Whether it can run now (`ready`), is getting ready (`pending`: loading, downloading) or cannot (`off`). */
  state: "ready" | "pending" | "off";
  /** Why it cannot run, in the page's language, when `state` is `off`. */
  unavailable?: string;
  /** The adapter itself. */
  adapter: AgentAdapter;
}

/** What `components.AdapterSwitcher` receives besides `PartProps`. */
export interface ChatAdapterSwitcherProps {
  /** The group's accessible name. */
  label: string;
  /** Every adapter, in the order the chat was given them. */
  adapters: readonly ChatAdapterChoice[];
  /** The selected adapter's id. */
  selected: string;
  /** Switch to an adapter. */
  select(id: string): void;
  /** Switching is off (a run streams). */
  disabled: boolean;
}

/** What `components.ResizeHandle` receives besides `PartProps`. */
export interface ChatResizeHandleProps {
  /** The physical side the panel is docked on (its edge away from the page is the other one). */
  side: "left" | "right";
  /** The panel's width now, in CSS pixels (`aria-valuenow`). */
  width: number;
  /** The narrowest and widest the panel may be (`aria-valuemin` / `aria-valuemax`). */
  min: number;
  max: number;
  /** The handle's accessible name. */
  label: string;
  /** Its tooltip: how to use it. */
  hint: string;
  /** Set a width (clamped). */
  resize(width: number): void;
  /** Starts a drag: spread on the handle. */
  onPointerDown(e: PointerEvent<HTMLElement>): void;
  /** Arrow keys (Shift for bigger steps), Home and End: spread on the handle. */
  onKeyDown(e: KeyboardEvent<HTMLElement>): void;
}

/** What `components.Quotes` receives besides `PartProps`. */
export interface ChatQuotesProps {
  /** The quotes in order; the composer's carry an `id`. */
  quotes: readonly (QuoteInput & { id?: string })[];
  /** Remove a pending quote by id; absent on a sent message's list. */
  remove?: (id: string) => void;
  /** A sent message's quotes (read only). */
  sent: boolean;
  /** The list's accessible name. */
  label: string;
  /** Why the last quote was not added, or null (the composer's list only). */
  notice: string | null;
  /** The live region's text (the composer's list only; "" otherwise). */
  announcement: string;
}

/**
 * A locale: one this package has words for (offered by the editor), or any other BCP 47 tag. `(string & {})` keeps the
 * suggestions while accepting every string.
 */
export type ChatLocale = "en" | "ar" | "es" | (string & {});

/** What `<AgentChat>` takes to look and read the way a page wants. Every key is optional. */
export interface ChatCustomization {
  /** CSS variable values, as one theme or one per scheme. Applied on the chat's root, so nothing else on the page changes. */
  theme?: ChatThemeInput;
  /**
   * Force a scheme. Default "auto": `data-theme="dark"` on the chat or on any ancestor forces dark;
   * `data-theme="light"` on the chat's own root forces light (on an ancestor it does not: the OS decides);
   * otherwise the OS (`prefers-color-scheme`). "light" and "dark" set `data-theme` on the chat's own root.
   */
  colorScheme?: "auto" | "light" | "dark";
  /** Overrides of the message catalog (any depth, plain JSON or functions). Missing keys stay English. */
  messages?: ChatMessagesInput;
  /**
   * BCP 47. Drives number, byte and percent formatting, plural rules and the direction. Default: `<html lang>`, else "en".
   * The editor offers the languages this package has words for (`en` built in, `ar` and `es` from `/locales/*`); any
   * other tag is accepted and shows English until `messages` gives it words.
   */
  locale?: ChatLocale;
  /** Text direction. Default: from `locale` (ar, he, fa, ur and their regions → "rtl"), else `<html dir>`, else "ltr". */
  dir?: "ltr" | "rtl";
  /** Extra classes per part, added to the built-in ones. */
  classNames?: Partial<Record<ChatPart, string>>;
  /** Inline styles per part. */
  styles?: Partial<Record<ChatPart, CSSProperties>>;
  /** Your own components in place of built-in parts. */
  components?: Partial<ChatComponents>;
  /**
   * Render with no library styling: no `wa-chat*` classes and no theme variables, only `data-wa-part` hooks, your
   * `classNames` and `styles`, and every role, label and key binding. Do not import `chat.css`. Default false.
   */
  unstyled?: boolean;
}
