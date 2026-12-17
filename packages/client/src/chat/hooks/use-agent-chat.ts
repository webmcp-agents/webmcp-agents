/**
 * The shell's logic for `<AgentChat>` (design D7): the language and direction, the body-level host and its
 * attributes, the theme, the open state, the session and the voice and selection hooks, the adapter's state in
 * words, the one announcer, and where focus goes when a press removes the control that had it. `AgentChat.tsx` is the
 * markup that reads `useChatShell`'s result. (The file is named after the component, as the lint rule wants; the
 * public `useAgentChat` is `session/use-agent-chat.ts`.)
 */
import type { ChatModelOptions } from "../session/use-chat-adapters";
import { UI_HOST_ATTR } from "@webmcp-agents/core";
import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { WebAgent } from "@webmcp-agents/core/agent";
import { isDelegateTool } from "@webmcp-agents/core/internal";
import type { ChatContextValue } from "../customize/context";
import { chatErrorCode } from "@webmcp-agents/core/internal";
import { isSchemedTheme, schemedThemeCss, themeToCssVars } from "../customize/theme";
import { directionOf, safeLocale } from "../customize/translate";
import type { ChatCustomization, ChatErrorCode, ChatTheme, Translate } from "../customize/types";
import type { TextSelectionOptions } from "../selection/types";
import { useTextSelection } from "../selection/use-text-selection";
import type { ChatRestoreSnapshots } from "../session/restore-snapshot";
import { type AgentChat as AgentChatState, useAgentChat } from "../session/use-agent-chat";
import { findParked, stepName, type ToolPart, toolLabel } from "../lib/tool-step";
import type { AdapterStatus, AgentMessage } from "@webmcp-agents/core/internal";
import type { Speaker, Transcriber, VoiceEngine } from "../voice-types";
import { toCatalog } from "../session/chat-ui";
import type { ChatCatalogInput } from "../ui/types";
import { AUTO_LANGUAGE } from "@webmcp-agents/core/internal";
import { type ReadAloudControls, useReadAloud } from "../voice/read-aloud";
import { type DictationControls, useDictation } from "../voice/use-dictation";
import { useVoiceMode, type VoiceModeControls } from "../voice/voice-mode";
import { adapterLabel, unavailableReason } from "./use-adapter-switcher";
import { type DockSide, type DockState, useDock, useSheetInset } from "./use-dock";
import type { DownloadStatus } from "./use-download-card";
import { messageText } from "../session/restore-journal";
import { publishChatPanel } from "../session/chat-panel";

/** Options of `useChatShell`: `<AgentChat>`'s props. */
export interface UseChatShellOptions extends ChatRestoreSnapshots, ChatCustomization, ChatModelOptions {
  /** The agent for this page (`defineWebAgent`). */
  agent?: WebAgent;
  /** The catalog of components the model may show. */
  ui?: ChatCatalogInput;
  /** Dictation. */
  transcriber?: Transcriber;
  /** Read-aloud. */
  speaker?: Speaker;
  /** Voice mode. */
  voice?: VoiceEngine;
  /** The language dictation recognises and read-aloud and voice mode speak. */
  voiceLanguage?: string;
  /** Quoting page text into the message. */
  textSelection?: boolean | TextSelectionOptions;
  /** Panel title. */
  title?: string;
  /** Open on first render. Default false. */
  defaultOpen?: boolean;
  /** Side (and corner) for the launcher and panel. Default "bottom-right". */
  position?: "bottom-right" | "bottom-left";
  /** "docked" (default) or "floating". */
  layout?: "docked" | "floating";
  /** Starter prompts; `false` hides them. */
  suggestions?: string[] | false;
  /** Extra class on the host element. */
  className?: string;
  /** sessionStorage key for the conversation; `false` keeps it in memory. */
  storageKey?: string | false;
}

/** The download card the shell shows for the current adapter, when it shows one. */
export interface ShellDownload {
  /** The adapter's status. */
  status: DownloadStatus;
  /** The size, kept from `needs-download`. */
  bytes?: number;
  /** Starts (or retries) the download. */
  start(): void;
  /** Aborts it. */
  cancel(): void;
  /** Switches to the other adapter, when there is one. */
  useOther?: () => void;
  /** The other adapter's name. */
  otherLabel?: string;
}

/** What `useChatShell` returns: everything `AgentChat`'s markup reads. */
export interface ChatShellState {
  /** The context every part reads. */
  ctx: ChatContextValue;
  /** The body-level host (`.wa-chat`), or null before it is created. Overlays portal into it. */
  host: HTMLElement | null;
  /**
   * The full-viewport layer React Aria overlays render into (tooltips, the select's popover), or null before it mounts.
   * The host is a 0×0 fixed box, so an overlay positioned against it would land off-screen; the layer gives them the
   * viewport to measure against while staying inside `.wa-chat` (its tokens and scoped utilities).
   */
  overlays: HTMLElement | null;
  /** Ref callback for the overlay layer's element. */
  setOverlays: (el: HTMLElement | null) => void;
  /** A schemed theme's CSS (light and dark rules), or `""`. */
  themeCss: string;
  /** The adapters, the session, the models (`useAgentChat`). */
  chat: AgentChatState;
  /** The panel's title. */
  title: string;
  /** The title's id (the panel's accessible name). */
  titleId: string;
  /** The panel's id (the launcher's `aria-controls`). */
  panelId: string;
  /** The panel is open. */
  open: boolean;
  /** Opens or closes the panel. */
  toggle(): void;
  /** Closes the panel and puts focus on the launcher. */
  close(): void;
  /** The panel's keydown: Escape closes it. */
  onPanelKeyDown(e: KeyboardEvent): void;
  /** The launcher's name ("Open assistant" / "Close assistant"). */
  launcherLabel: string;
  /** The built-in launcher's ref (focus returns to it on close). */
  launcherRef: RefObject<HTMLButtonElement | null>;
  /** The message box's ref. */
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** "docked" or "floating". */
  layout: "docked" | "floating";
  /** The docked panel's width and whether it is docked now. */
  dock: DockState;
  /** The physical side the dock takes. */
  side: DockSide;
  /** The panel's landmark: a side region beside the page while docked, a non-modal dialog otherwise (UX review S2). */
  panelRole: "complementary" | "dialog";
  /** The draft. */
  draft: string;
  /** Sets the draft. */
  setDraft(text: string): void;
  /** Sends a message (with the pending quotes); `false` while a restore is under way. */
  send(text: string): boolean;
  /** Starts a new conversation; focus moves to the composer (the New chat button goes away; UX review S1). */
  reset(): void;
  /** Stops the run, and marks the reply it cut off "Stopped" (UX review M12). */
  stop(): void;
  /**
   * The reply the person stopped with Stop, marked "Stopped" until the next turn (UX review M12). Kept in the shell,
   * not in the conversation: a reload drops the mark, and nothing about it reaches the model.
   */
  stoppedId: string | null;
  /** Restores the conversation to before a user message. */
  restore(messageId: string): void;
  /** Retries the failed run, when retrying can help; focus moves to the composer (the error goes away). */
  retry?: () => void;
  /** A run streams. */
  streaming: boolean;
  /** Show the working indicator. */
  thinking: boolean;
  /** Switching adapter or model is off (a reply or a download runs). */
  busy: boolean;
  /** The starter prompts. */
  suggestions: readonly string[];
  /** Why the composer cannot send (the adapter is not ready), in the page's language, or null. */
  unavailable: string | null;
  /** The adapter's download card, when it shows one. */
  download?: ShellDownload;
  /** The one announcer's text: a parked call, else the finished reply or read-aloud's state (UX review M2, M13). */
  announcement: string;
  /** The last run's failure, by code. */
  errorCode?: ChatErrorCode;
  /** The server's explanation (development only). */
  errorDetail?: string;
  /** The "restored" note shows. */
  restoredNote: boolean;
  /** Dictation. */
  dictation: DictationControls;
  /** The transcriber's model name, for its button and card. */
  transcriberName?: string;
  /** Read-aloud. */
  readAloud: ReadAloudControls;
  /** Voice mode, with its toggle stopping dictation and read-aloud first. */
  voice: VoiceModeControls;
  /** Voice mode is offered: the engine is there and the adapter can answer (UX review S10). */
  voiceOffered: boolean;
  /** A voice session runs. */
  voiceOn: boolean;
  /** The language voice features speak. */
  spokenLanguage: string;
  /** Text selection (quotes). */
  quoting: ReturnType<typeof useTextSelection>;
  /** The boxes the quote button must not cover (the launcher, the open panel). */
  quoteAvoid(): DOMRect[];
}

/**
 * The panel's open state, kept in sessionStorage under `key`. Read after the first render (the server's HTML and the
 * first render match) but before the first paint (a layout effect), so a panel saved closed never flashes open or
 * docks the page; written only when it is changed, never by an effect (StrictMode runs effects twice in
 * development, and an effect would save the not-yet-restored state over the saved one).
 */
function useOpen(defaultOpen: boolean, key: string | false): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(defaultOpen);
  useLayoutEffect(() => {
    if (!key) return;
    try {
      const saved = sessionStorage.getItem(key);
      if (saved !== null) setOpen(saved === "1");
    } catch {
      // storage blocked: the chat starts as `defaultOpen`
    }
  }, [key]);
  const change = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!key) return;
      try {
        sessionStorage.setItem(key, next ? "1" : "0");
      } catch {
        // storage blocked or full: only the open state is lost
      }
    },
    [key],
  );
  return [open, change];
}

/** The page's language and direction (`<html lang>`, `<html dir>`), read in the browser. */
function pageLanguage(): { lang?: string; dir?: "ltr" | "rtl" } {
  if (typeof document === "undefined") return {};
  const html = document.documentElement;
  const dir = html.getAttribute("dir")?.toLowerCase();
  return { lang: html.lang || undefined, dir: dir === "rtl" || dir === "ltr" ? dir : undefined };
}

/** The body-level host the chat renders into (so it sits above the page, outside its layout). */
function useHost(): HTMLElement | null {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.setAttribute(UI_HOST_ATTR, "chat");
    document.body.append(el);
    setHost(el);
    return () => el.remove();
  }, []);
  return host;
}

/** CSS properties whose numbers take no unit (React's list, cut to what a chat root plausibly sets). */
const UNITLESS = new Set(["opacity", "zIndex", "flex", "flexGrow", "flexShrink", "order", "fontWeight", "lineHeight", "zoom"]);

/** What the host carries: classes, hooks, direction, scheme and the theme's variables. */
interface HostAttributes {
  className: string;
  position: string;
  layout: string;
  dir: "ltr" | "rtl";
  lang: string;
  colorScheme: ChatCustomization["colorScheme"];
  themeId?: string;
  vars: Record<string, string>;
  style?: CSSProperties;
}

/**
 * Keep the host's attributes in sync, before paint (a layout effect), so the first frame already has the theme. Only
 * what this chat set is removed again: an app's own attributes on the host are left alone.
 */
function useHostAttributes(host: HTMLElement | null, attrs: HostAttributes): void {
  const applied = useRef<string[]>([]);
  const forced = useRef(false);
  const { className, position, layout, dir, lang, colorScheme, themeId, vars, style } = attrs;
  useLayoutEffect(() => {
    if (!host) return;
    host.className = className;
    if (!host.className) host.removeAttribute("class");
    host.setAttribute("data-wa-part", "root");
    host.dataset.position = position;
    host.dataset.layout = layout;
    host.dir = dir;
    host.lang = lang;
    // "auto" leaves `data-theme` to the page (0.4.0); only a value this chat set is taken back
    if (colorScheme === "light" || colorScheme === "dark") {
      host.dataset.theme = colorScheme;
      forced.current = true;
    } else if (forced.current) {
      delete host.dataset.theme;
      forced.current = false;
    }
    if (themeId) host.dataset.waTheme = themeId;
    else delete host.dataset.waTheme;
    // inline: the theme's variables, then the page's `styles.root`
    for (const name of applied.current) host.style.removeProperty(name);
    const set: string[] = [];
    for (const [name, value] of Object.entries(vars)) {
      host.style.setProperty(name, value);
      set.push(name);
    }
    for (const [key, value] of Object.entries(style ?? {})) {
      if (value === undefined || value === null) continue;
      const name = key.startsWith("--") ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      host.style.setProperty(name, typeof value === "number" && !UNITLESS.has(key) && !key.startsWith("--") ? `${value}px` : String(value));
      set.push(name);
    }
    applied.current = set;
  }, [host, className, position, layout, dir, lang, colorScheme, themeId, vars, style]);
}

/** The adapter's state as the composer's reason, or null when it is ready. */
export function adapterReason(status: AdapterStatus, t: Translate): string | null {
  const percent = (progress: number) => ({ percent: Math.round(progress * 100), formatted: t.format.percent(progress) });
  if (status.state === "ready") return null;
  if (status.state === "unavailable") return unavailableReason(status, t);
  if (status.state === "error") return status.error || t("errors.unknown");
  if (status.state === "loading")
    return status.progress === undefined ? t("status.connecting") : t("download.loading", percent(status.progress));
  if (status.state === "downloading") return t("download.downloading", percent(status.progress));
  return t("status.needsDownload");
}

/** The most an announced reply says: a long reply is cut, the log has the rest. */
const ANNOUNCE_MAX = 300;

/** A finished reply's words for the announcer, cut to `ANNOUNCE_MAX` characters. */
export function replyAnnouncement(message: AgentMessage | undefined): string {
  if (message?.role !== "assistant") return "";
  const text = messageText(message).replace(/\s+/g, " ").trim();
  return text.length > ANNOUNCE_MAX ? `${text.slice(0, ANNOUNCE_MAX - 1)}…` : text;
}

/** `<AgentChat>`'s state and actions. */
export function useChatShell({
  model,
  llm,
  agent,
  title: titleProp,
  defaultOpen = false,
  position = "bottom-right",
  layout = "docked",
  suggestions,
  className,
  storageKey,
  getSnapshot,
  applySnapshot,
  theme,
  colorScheme,
  messages,
  locale: localeProp,
  dir: dirProp,
  classNames,
  styles,
  components,
  unstyled = false,
  ui,
  transcriber,
  speaker,
  voice,
  voiceLanguage,
  textSelection,
}: UseChatShellOptions): ChatShellState {
  // ---------- 1. language and direction: the props, else the page's ----------
  const [page, setPage] = useState<{ lang?: string; dir?: "ltr" | "rtl" }>({});
  useLayoutEffect(() => setPage(pageLanguage()), []);
  const locale = safeLocale(localeProp ?? page.lang);
  const dir = dirProp ?? (localeProp ? directionOf(locale) : (page.dir ?? (page.lang ? directionOf(locale) : "ltr")));

  // one state source, shared with custom UIs: the adapter choice, the session, the adapter's status and models
  const chat = useAgentChat({ model, llm, agent, storageKey, getSnapshot, applySnapshot, messages, locale, ui });
  const { adapters: all, adapter: current, selectAdapter: choose, session, t } = chat;
  const title = titleProp ?? t("title");

  // ---------- 2. the context every part reads ----------
  // the catalog call behind a tool part (`ui`): one stable function reading the session's latest
  const uiCallRef = useRef(session.uiCall);
  uiCallRef.current = session.uiCall;
  const uiCall = useCallback<NonNullable<ChatContextValue["uiCall"]>>((p) => uiCallRef.current(p), []);
  const answerRef = useRef(session.answerServerCall);
  answerRef.current = session.answerServerCall;
  const answerServerCall = useCallback<NonNullable<ChatContextValue["answerServerCall"]>>(
    (p, approve, event) => answerRef.current(p, approve, event),
    [],
  );
  const ctx = useMemo<ChatContextValue>(
    () => ({
      t,
      messages: t.messages,
      locale: t.locale,
      dir,
      classNames: classNames ?? {},
      styles: styles ?? {},
      components: components ?? {},
      unstyled,
      uiCall: toCatalog(ui)?.length ? uiCall : undefined,
      answerServerCall,
    }),
    [t, dir, classNames, styles, components, unstyled, ui, uiCall, answerServerCall],
  );

  // ---------- 3. the host: classes, hooks, theme ----------
  const host = useHost();
  const themeKey = useId().replace(/[^\w-]/g, "");
  const schemed = !unstyled && theme ? isSchemedTheme(theme) : false;
  const themeCss = useMemo(
    () =>
      schemed && theme ? schemedThemeCss(theme as { light?: ChatTheme; dark?: ChatTheme }, `.wa-chat[data-wa-theme="${themeKey}"]`) : "",
    [schemed, theme, themeKey],
  );
  const vars = useMemo(() => (!unstyled && theme && !schemed ? themeToCssVars(theme as ChatTheme) : {}), [unstyled, theme, schemed]);
  // the physical side the dock takes: `position` read in the chat's own direction
  const side: DockSide = (position === "bottom-left") === (dir === "rtl") ? "right" : "left";
  useHostAttributes(host, {
    className: [unstyled ? undefined : "wa-chat", className, classNames?.root].filter(Boolean).join(" "),
    position,
    layout,
    dir,
    lang: t.locale,
    colorScheme,
    themeId: themeCss ? themeKey : undefined,
    vars,
    style: styles?.root,
  });

  // ---------- 4. open state, dock, voice and selection ----------
  const [open, setOpen] = useOpen(defaultOpen, storageKey === false ? false : `${storageKey ?? "web-agents:chat"}:open`);
  const dock = useDock(open && layout === "docked", side, host);
  useSheetInset(open, host);
  const panelId = useId();
  const titleId = useId();
  const launcherRef = useRef<HTMLButtonElement>(null);
  // what had focus when the panel was opened from outside the chat (useChatPanel): closing returns it there when the
  // chat has no launcher of its own to take it
  const openerRef = useRef<HTMLElement | null>(null);
  const [overlays, setOverlays] = useState<HTMLElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  // dictation into the draft; closing the panel stops it. A second voice control (read-aloud's speaker button on a
  // message) hooks in beside this one: its own hook from ../voice, rendered from MessageList, not the composer.
  // the app's engines win; without one, the agent server's when its manifest offers the feature (D13)
  const auto = voiceLanguage === AUTO_LANGUAGE;
  const spokenLanguage = auto ? t.locale : (voiceLanguage ?? t.locale);
  // "auto" reaches only a transcriber that detects the language itself (the hook keeps the locale for the others)
  const dictation = useDictation({
    chat,
    transcriber,
    language: auto ? AUTO_LANGUAGE : spokenLanguage,
    value: draft,
    setValue: setDraft,
    inputRef,
    open,
  });
  // read-aloud on finished replies: stopped by sending, a new conversation and closing (R-TTS-2)
  const readAloud = useReadAloud({ chat, speaker, language: spokenLanguage, open });
  // voice mode: one microphone and one speaker at a time. Starting it stops dictation (the words so far stay in the box)
  // and read-aloud, in the same press; while it runs neither is offered (their buttons are not rendered), so neither
  // can start until it ends. Escape, closing the chat and unmounting end it (the hook).
  const voiceMode = useVoiceMode({ chat, engine: voice, language: spokenLanguage, open });
  const voiceOn = voiceMode.state !== "idle";
  // dictating over a reply being read aloud records the speaker: starting dictation stops read-aloud first
  const dictationControls: DictationControls = {
    ...dictation,
    toggle: () => {
      if (dictation.state === "idle") readAloud.stop();
      dictation.toggle();
    },
  };
  const voiceControls: VoiceModeControls = {
    ...voiceMode,
    toggle: () => {
      if (!voiceOn) {
        if (dictation.state !== "idle") dictation.stop();
        readAloud.stop();
        // one model at a time: a typed reply still streaming stops before the voice session starts
        if (streaming) stop();
      }
      voiceMode.toggle();
    },
  };
  // text selection: quotes ride on the next send, whether its words were typed or dictated. Off while voice mode runs:
  // a spoken turn carries no chips, and the button must never sit over (or take focus from) the voice control
  const quoting = useTextSelection({ textSelection: textSelection ?? false, open: open && !voiceOn, inputRef, t });
  const [restoredNote, setRestoredNote] = useState(false);
  const restoredTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoring = useRef(false);

  // Opening puts the cursor in the composer, unless page text is selected: focusing the box would drop that selection
  // before the quote button can offer it (R-SEL-1); the button's press moves the focus instead.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on opening only
  useEffect(() => {
    if (open && !quoting.selectionPending()) inputRef.current?.focus();
  }, [open]);

  useEffect(
    () => () => {
      if (restoredTimer.current) clearTimeout(restoredTimer.current);
    },
    [],
  );

  function clearRestoredNote() {
    if (restoredTimer.current) clearTimeout(restoredTimer.current);
    restoredTimer.current = null;
    setRestoredNote(false);
  }

  function showRestoredNote() {
    clearRestoredNote();
    setRestoredNote(true);
    restoredTimer.current = setTimeout(() => {
      restoredTimer.current = null;
      setRestoredNote(false);
    }, 4000);
  }

  async function restoreTo(messageId: string) {
    restoring.current = true;
    let result: Awaited<ReturnType<typeof session.restore>>;
    try {
      result = await session.restore(messageId);
    } finally {
      restoring.current = false;
    }
    if (!result) return;
    // keep a half-written message: the restored text goes first, the draft after it
    setDraft((draftNow) => (draftNow.trim() ? `${result.restoredText}\n\n${draftNow}` : result.restoredText));
    showRestoredNote();
    inputRef.current?.focus();
  }

  // a send pressed while dictating goes out once the dictation has finished, with every word it heard
  const sendAfterDictation = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: when dictation ends
  useEffect(() => {
    if (dictation.state !== "idle" || !sendAfterDictation.current) return;
    sendAfterDictation.current = false;
    if (draft.trim() && send(draft)) setDraft("");
  }, [dictation.state]);

  // ---------- 5. the one announcer (UX review M2, M13) ----------
  const streaming = session.status === "streaming";
  const last = session.messages.at(-1);
  const [said, setSaid] = useState("");
  const wasStreaming = useRef(false);
  // the finished reply, said once (the log is not a live region: a streamed reply read word by word, or not at all)
  // biome-ignore lint/correctness/useExhaustiveDependencies: when a run ends
  useEffect(() => {
    if (wasStreaming.current && !streaming) {
      const reply = replyAnnouncement(session.messages.at(-1));
      if (reply) setSaid(reply);
    }
    wasStreaming.current = streaming;
  }, [streaming]);
  // read-aloud's "Reading aloud…" / "Stopped reading.", said once each (R-TTS-10)
  useEffect(() => {
    const kind = readAloud.announcement?.kind;
    if (kind) setSaid(t(kind === "started" ? "voice.read.started" : "voice.read.stopped"));
  }, [readAloud.announcement, t]);
  // a sub-agent's run starting and ending, said once each (UX review T13): its row changes in place, unannounced
  const delegates = useRef(new Map<string, ToolPart["state"]>());
  useEffect(() => {
    for (const p of last?.parts ?? []) {
      if (p.type !== "tool" || !isDelegateTool(p.name)) continue;
      const before = delegates.current.get(p.id);
      delegates.current.set(p.id, p.state);
      if (before === p.state) continue;
      const agent = { agent: stepName(p, t) };
      if (before === undefined && p.state === "running") setSaid(t("subagent.working", agent));
      else if (before !== undefined && p.state === "done") setSaid(t("subagent.finished", agent));
    }
  }, [last, t]);
  // a tool parked on the page for the person's click, at any depth (a sub-agent's call too, UX review T2): said once
  // by its label (the row changes in place), with Confirm and Decline offered here too when core's confirm gate is
  // the one waiting. It wins while it waits.
  const parked = findParked(last?.parts);
  const parkedText = parked ? t(parked.confirm ? "live.waitingToConfirm" : "live.waitingForYou", { tool: toolLabel(parked.name) }) : "";

  // the "Stopped" mark: on the reply Stop cut off, gone once another message follows it (or a new chat)
  const [stoppedId, setStoppedId] = useState<string | null>(null);
  useEffect(() => {
    if (stoppedId && last?.id !== stoppedId) setStoppedId(null);
  }, [last?.id, stoppedId]);

  function stop() {
    if (streaming && last?.role === "assistant") setStoppedId(last.id);
    session.stop();
  }

  /** `false` while a restore is under way: the session won't send, so the composer keeps the text (merged after). */
  function send(text: string): boolean {
    if (restoring.current) return false;
    // still dictating: the last phrase is still being heard or transcribed. Stop, and send once its words are in the
    // box (sending now lost them, and they then reappeared in the emptied box)
    if (dictation.state !== "idle") {
      sendAfterDictation.current = true;
      dictation.stop();
      return false;
    }
    clearRestoredNote();
    readAloud.stop();
    setSaid("");
    session.send(text, quoting.inputs.length ? { quotes: quoting.inputs } : undefined);
    quoting.clear();
    return true;
  }

  function reset() {
    clearRestoredNote();
    readAloud.stop();
    quoting.clear();
    setSaid("");
    session.reset();
    // the New chat button goes with the messages: focus the composer, never <body>
    inputRef.current?.focus();
  }

  function close() {
    // commit first: the launcher is hidden while the panel is open, and a hidden button can't take focus
    flushSync(() => setOpen(false));
    const opener = openerRef.current;
    openerRef.current = null;
    if (launcherRef.current) launcherRef.current.focus();
    else if (opener?.isConnected) opener.focus();
  }

  function openFromOutside() {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && !host?.contains(active) ? active : null;
    setOpen(true);
  }

  // the app's own controls (useChatPanel) open and close this panel, through the latest close / open
  const publishedId = useId();
  const panelControls = useRef({ close, openFromOutside });
  panelControls.current = { close, openFromOutside };
  useLayoutEffect(() => {
    publishChatPanel(publishedId, {
      open,
      setOpen: (next) => (next ? panelControls.current.openFromOutside() : panelControls.current.close()),
    });
  }, [open, publishedId]);
  useLayoutEffect(() => () => publishChatPanel(publishedId, null), [publishedId]);

  function onPanelKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  }

  // ---------- 6. the adapter's state, worded; the model download (opt-in, cancellable) ----------
  const status = session.adapterStatus;
  const unavailable = adapterReason(status, t);
  const downloadCtrl = useRef<AbortController | null>(null);
  const size = useRef<number | undefined>(undefined);
  if (status.state === "needs-download") size.current = status.bytes;
  const other = all.find((a) => a.id !== current.id);
  const busy = streaming || status.state === "downloading" || (status.state === "loading" && status.progress !== undefined);
  // a cached model loading from disk (`loading` with progress) shows the same card, worded as a load
  const showsCard =
    !!current.prepare &&
    (status.state === "needs-download" ||
      status.state === "downloading" ||
      status.state === "error" ||
      (status.state === "loading" && status.progress !== undefined));
  const download: ShellDownload | undefined = showsCard
    ? {
        status: status as DownloadStatus,
        bytes: size.current,
        start: () => {
          downloadCtrl.current?.abort();
          const ctrl = new AbortController();
          downloadCtrl.current = ctrl;
          chat.prepare?.(ctrl.signal).catch(() => {}); // failures show as the adapter's "error" status
        },
        cancel: () => downloadCtrl.current?.abort(),
        useOther: other ? () => choose(other.id) : undefined,
        otherLabel: other ? adapterLabel(other, t) : undefined,
      }
    : undefined;

  // a call under way, or waiting for the person (on the page, or in a catalog component): not "thinking"
  const busyTool = last?.parts.some(
    (p) => p.type === "tool" && (p.state === "running" || p.state === "awaiting-confirmation" || p.state === "awaiting-answer"),
  );
  const thinking = streaming && !busyTool && !(last?.role === "assistant" && last.parts.at(-1)?.type === "text");
  const errorCode = session.status === "error" && session.error ? chatErrorCode(session.error.code) : undefined;
  // not while voice mode runs: Retry runs the typed model next to the live voice session
  const canRetry = errorCode && errorCode !== "chat_disabled" && !voiceOn;

  return {
    ctx,
    host,
    overlays,
    setOverlays,
    themeCss,
    chat,
    title,
    titleId,
    panelId,
    open,
    toggle: () => (open ? close() : setOpen(true)),
    close,
    stop,
    stoppedId,
    onPanelKeyDown,
    launcherLabel: t(open ? "launcher.close" : "launcher.open", { title }),
    launcherRef,
    inputRef,
    layout,
    dock,
    side,
    panelRole: dock.active ? "complementary" : "dialog",
    draft,
    setDraft,
    send,
    reset,
    restore: (id) => void restoreTo(id),
    retry: canRetry
      ? () => {
          session.retry();
          inputRef.current?.focus();
        }
      : undefined,
    streaming,
    thinking,
    busy,
    suggestions: suggestions === false ? [] : (suggestions ?? chat.suggestions),
    unavailable,
    download,
    announcement: parkedText || said,
    errorCode,
    // the server's own words (development only): not catalog text, shown as is under the translated sentence
    errorDetail: errorCode ? session.error?.detail : undefined,
    restoredNote,
    dictation: dictationControls,
    transcriberName: dictation.name,
    readAloud,
    voice: voiceControls,
    voiceOffered: voiceMode.available && status.state !== "unavailable",
    voiceOn,
    spokenLanguage,
    quoting,
    quoteAvoid: () => {
      const panel = document.getElementById(panelId);
      const boxes = [launcherRef.current?.getBoundingClientRect()];
      if (panel && !panel.hidden) boxes.push(panel.getBoundingClientRect());
      return boxes.filter((r): r is DOMRect => !!r && r.width > 0 && r.height > 0);
    },
  };
}
