/**
 * The public shapes of chat customization: the parts, the theme, the message catalog and the replaceable components.
 * Plain data where it can be (a theme and a catalog are valid JSON), so a page can load them from a CMS.
 */
import type { ComponentType, CSSProperties, KeyboardEvent, ReactNode, RefObject } from "react";
import type { WebAgentStep } from "../agent";
import type { ConfirmProps, DeclineProps } from "../session/confirm-controls";
import type { MicButtonProps } from "../components/MicButton";
import type { QuoteButtonProps } from "../components/QuoteButton";
import type { QuoteChipProps } from "../components/QuoteChip";
import type { ReadAloudProps } from "../components/ReadAloud";
import type { VoiceControlProps } from "../components/VoiceControl";
import type { AdapterStatus, AgentMessage, AgentPart, ModelChoice } from "../types";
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
 * A serializable theme: every key maps to one `--wa-chat-*` variable (`color.accentInk` → `--wa-chat-color-accent-ink`).
 * Any CSS value works (`"oklch(0.62 0.19 255)"`, `"var(--brand)"`, `"clamp(…)"`). Keys that are not tokens are
 * ignored, and a value holding `;`, `{` or `}` is dropped, so JSON from a CMS can never write an invalid property.
 */
export interface ChatTheme {
  /** Colors. `accent` is the launcher, the send button and the person's bubble. Default: the 0.4.0 palette. */
  color?: Group<(typeof THEME_GROUPS)["color"]>;
  /** Type. `size` is the body text (14px), `sizeInput` the composer (16px: no zoom on iOS). */
  font?: Group<(typeof THEME_GROUPS)["font"]>;
  /** Corner radii. `bubble`, `card` and `control` follow `panel` (2, 4 and 6 px less) unless set. */
  radius?: Group<(typeof THEME_GROUPS)["radius"]>;
  /**
   * Spacing: `gap` (the floating chat's distance from the edges), `pad` (the panel's padding), `padBubble`, a scale
   * `xxs`…`xxl` (2–14 px), `insetBottom`. `insetLeft` / `insetRight` are written by the chat on `<html>` while it
   * docks (the room the page makes): read them to keep your own fixed UI clear.
   */
  space?: Group<(typeof THEME_GROUPS)["space"]>;
  /** Sizes: the floating panel (`width`, `maxHeight`), the docked panel's first width (`dockWidth`), controls, borders. */
  size?: Group<(typeof THEME_GROUPS)["size"]>;
  /** Shadows of the panel, the launcher, the floating "jump" button (`card`), the chosen switch and the restore chip. */
  shadow?: Group<(typeof THEME_GROUPS)["shadow"]>;
  /** Easing, durations and the distances things move. Reduced motion turns movement off whatever these say. */
  motion?: Group<(typeof THEME_GROUPS)["motion"]>;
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
  composer: { placeholder: string; send: string; stop: string; label: string };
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
  };
  /** A sub-agent's run, for custom cards (the built-in card names the agent with `tool.agent`). */
  subagent: { working: Message<{ agent: string }>; finished: Message<{ agent: string }> };
  /** The model's reasoning, for a custom `Reasoning` part (the built-in chat does not show reasoning). */
  reasoning: { thinking: string; show: string; hide: string };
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
  conversation: { label: string; working: string; jumpToLatest: string };
  /** The line above the composer while the adapter gets ready (`notReady`: the registry block's catch-all). */
  status: { connecting: string; needsDownload: string; notReady: string };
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
  | "quote";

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
  /** The model's reasoning. Not shown unless you pass one. */
  Reasoning: ComponentType<PartProps & { text: string }>;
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
}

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
  /** BCP 47. Drives number, byte and percent formatting, plural rules and the direction. Default: `<html lang>`, else "en". */
  locale?: string;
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
