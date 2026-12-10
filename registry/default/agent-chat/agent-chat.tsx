"use client";
/**
 * The web-agents chat on shadcn/ui's AI patterns: a floating panel with the thread (Message Scroller + Message +
 * Bubble), the assistant's parts (text through Streamdown, Reasoning, Tool, Subagent), Suggestion chips, a Prompt Input
 * with the Model Selector in its footer. State comes from `useAgentChat`; every tool call still runs on the live page
 * under the agent cursor, and anything confirm-gated waits for the person's click there. With `ui` (a catalog from
 * `@webmcp-agents/chat/ui`) the model can also ask and show things in the thread, rendered by the agent-ui block.
 * With `transcriber` the composer gets dictation (the agent-speech-input block), with `voice` a voice-mode bar (the
 * agent-conversation-bar block); one microphone at a time: starting voice mode stops dictation and hides it until
 * voice mode ends. Both run on the chat's hooks (`useDictation`, `useVoiceMode`), never on microphone code of their own;
 * the agent-mic-selector block beside the dictation button picks the input both of them open.
 * With `textSelection` the person can quote page text into a message: a "Quote in chat" button at the end of a
 * selection (or Alt+Shift+Q), chips above the message box, the quoted passages marked on the page; on the chat's
 * `useTextSelection`, off while voice mode runs.
 *
 * The code is yours: restyle or rearrange it like any shadcn component.
 */
import {
  type AgentChatState,
  type ChatPart,
  createCloudAdapter,
  directionOf,
  libraryUIRects,
  type PlaceRect,
  placeQuoteButton,
  QUOTE_HIGHLIGHT,
  type QuoteOffer,
  type QuotePart,
  quoteExcerpt,
  selectedModel,
  type TextSelectionControls,
  type TextSelectionOptions,
  type Transcriber,
  type UseAgentChatOptions,
  useAgentChat,
  useDictation,
  useTextSelection,
  useVoiceMode,
  type VoiceEngine,
} from "@webmcp-agents/chat";
import { CheckIcon, MessageSquareIcon, PlusIcon, QuoteIcon, SendIcon, SquareIcon, Undo2Icon, XIcon } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { AgentConversationBar, dictationAllowed, exclusiveVoiceToggle } from "@/components/web-agents/agent-conversation-bar";
import { AgentMicSelector } from "@/components/web-agents/agent-mic-selector";
import { AgentModelSelector } from "@/components/web-agents/agent-model-selector";
import { AgentReasoning } from "@/components/web-agents/agent-reasoning";
import { AgentSpeechInput, AgentVoiceDownload } from "@/components/web-agents/agent-speech-input";
import { AgentSubagent } from "@/components/web-agents/agent-subagent";
import { AgentTool } from "@/components/web-agents/agent-tool";
import { AgentUI } from "@/components/web-agents/agent-ui";

const DEFAULT_ADAPTERS = [createCloudAdapter()];

/**
 * The block's props: `useAgentChat`'s (with `messages` and `locale`: every string comes from the chat's catalog, as in
 * `<AgentChat>`), plus `classNames` per part (the same part names as `<AgentChat>`'s `data-wa-part`).
 */
export interface AgentChatBlockProps extends Partial<UseAgentChatOptions> {
  /** The panel's heading. Default: the catalog's `title` ("Assistant"). */
  title?: string;
  defaultOpen?: boolean;
  /** Which corner. Default "bottom-right". */
  position?: "bottom-right" | "bottom-left";
  /** Extra classes per part, added after the block's own. */
  classNames?: Partial<Record<ChatPart, string>>;
  /**
   * Dictation into the message box: `createLocalTranscriber` (on the device, downloaded once after the person agrees),
   * `createBrowserTranscriber` (the browser's own recognition) or `createCloudTranscriber` (your `/api/transcribe`) from
   * `@webmcp-agents/voice`. The microphone is asked for only when the person presses the button. Default: none.
   */
  transcriber?: Transcriber;
  /**
   * Voice mode: a conversation by speech in the same thread, with `createCascadeVoice`, `createRealtimeVoice` (your
   * `/api/realtime`) or `createElevenLabsVoice` from `@webmcp-agents/voice`. Default: none.
   */
  voice?: VoiceEngine;
  /** The language dictation and voice mode use (BCP 47). Default: `locale`. */
  voiceLanguage?: string;
  /**
   * Let the person quote text they select on the page into their message (`true`, or `{ shortcut }`: the keyboard
   * shortcut, default "Alt+Shift+Q", `false` for none). Password and other sensitive fields, the chat itself and
   * anything inside `[data-agent-no-quote]` are never quotable. Default off: no listener at all.
   */
  textSelection?: boolean | TextSelectionOptions;
}

/** The page's mark on a quoted passage (the CSS Custom Highlight API): the chat's token, else the system's. */
const HIGHLIGHT_CSS = `::highlight(${QUOTE_HIGHLIGHT}){background-color:var(--wa-chat-color-quote-highlight,Mark);color:inherit}`;

/** A press that keeps the page's selection and focus, so the button can still read what was selected. */
const hold = (e: { preventDefault(): void }) => e.preventDefault();

/**
 * The "Quote in chat" button at the end of the selection: in the top layer (`popover="manual"`), placed inside the
 * viewport and never over the open panel (where the microphone and voice controls are); hidden when no place is free.
 * It sits in the panel's `data-web-agents-ui` host: pressing it never counts as the person taking over from the agent cursor.
 */
function QuoteSelectionButton({
  offer,
  quote,
  label,
  avoid,
  className,
}: {
  offer: QuoteOffer;
  quote(): void;
  label: string;
  avoid(): readonly PlaceRect[];
  className?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; hidden?: true } | null>(null);
  const avoidRef = useRef(avoid);
  avoidRef.current = avoid;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // never over library UI: the panel (`avoid`: it holds this button, so its host is skipped below) and any other host
    const avoid = [...avoidRef.current(), ...libraryUIRects(el.ownerDocument, el)];
    setAt(placeQuoteButton(offer, { width: el.offsetWidth, height: el.offsetHeight }, undefined, avoid));
    if ("showPopover" in el && !el.matches(":popover-open")) {
      try {
        el.showPopover();
      } catch {
        // detached mid-render: the fixed position still holds
      }
    }
  }, [offer]);
  return (
    <Button
      ref={ref}
      type="button"
      size="sm"
      popover="manual"
      data-wa-part="quoteButton"
      data-touch={offer.touch || undefined}
      className={cn("fixed m-0 shadow-lg", className)}
      style={{
        inset: "auto",
        left: at?.x ?? offer.rect.right,
        top: at?.y ?? offer.rect.bottom,
        visibility: at && !at.hidden ? undefined : "hidden",
      }}
      onPointerDown={hold}
      onMouseDown={hold}
      onClick={quote}
    >
      <QuoteIcon /> {label}
    </Button>
  );
}

/** The pending quotes above the message box, each with a remove button naming it; the notice; what to announce. */
function QuoteChipList({
  quoting,
  t,
  classNames,
}: {
  quoting: TextSelectionControls;
  t: AgentChatState["t"];
  classNames: Partial<Record<ChatPart, string>>;
}) {
  return (
    <>
      {quoting.quotes.length > 0 && (
        <ul aria-label={t("quote.list")} data-wa-part="quotes" className={cn("mb-2 flex flex-col gap-1", classNames.quotes)}>
          {quoting.quotes.map((q) => (
            <QuoteItem key={q.id} quote={q} t={t} classNames={classNames} remove={() => quoting.remove(q.id)} />
          ))}
        </ul>
      )}
      {quoting.notice && (
        <p data-wa-part="quoteNotice" className={cn("mb-2 text-xs text-muted-foreground", classNames.quoteNotice)}>
          {quoting.notice}
        </p>
      )}
      <span role="status" className="sr-only">
        {quoting.announcement}
      </span>
    </>
  );
}

/** A sent message's quotes: its `data-quote` parts (the chat's quote parts, as UI message parts), in order. */
const sentQuotes = (m: AgentChatState["messages"][number]): Omit<QuotePart, "type">[] =>
  m.parts.flatMap((p) => (p.type === "data-quote" ? [p.data as Omit<QuotePart, "type">] : []));

/** One quote: pending (with its remove button) or sent (on the person's message). */
function QuoteItem({
  quote,
  t,
  classNames,
  remove,
}: {
  quote: Omit<QuotePart, "type">;
  t: AgentChatState["t"];
  classNames: Partial<Record<ChatPart, string>>;
  remove?: () => void;
}) {
  const removeLabel = t("quote.remove", { quote: quoteExcerpt(quote.text) });
  return (
    <li
      data-wa-part="quoteChip"
      data-shortened={quote.shortened || undefined}
      data-sent={!remove || undefined}
      className={cn("flex min-w-0 items-start gap-1 border-s-2 border-primary/50 ps-2 text-xs text-muted-foreground", classNames.quoteChip)}
    >
      <span
        data-wa-part="quoteText"
        dir="auto"
        className={cn("line-clamp-2 min-w-0 flex-1 whitespace-pre-wrap break-words", classNames.quoteText)}
      >
        {quote.text}
      </span>
      {quote.shortened && (
        <span data-wa-part="quoteShortened" className={cn("shrink-0 italic", classNames.quoteShortened)}>
          {t("quote.shortened")}
        </span>
      )}
      {remove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          data-wa-part="quoteRemove"
          className={classNames.quoteRemove}
          aria-label={removeLabel}
          title={removeLabel}
          onClick={remove}
        >
          <XIcon />
        </Button>
      )}
    </li>
  );
}

/** The parts of one assistant message. */
function Parts({ message, chat }: { message: AgentChatState["messages"][number]; chat: AgentChatState }) {
  const { t } = chat;
  return (
    <>
      {message.parts.map((part, i) => {
        // a message's parts only grow at the end, so the position is a stable key for parts without an id
        const key = part.type === "dynamic-tool" ? part.toolCallId : `${message.id}-${i}`;
        if (part.type === "text") return part.text.trim() ? <Streamdown key={key}>{part.text}</Streamdown> : null;
        if (part.type === "reasoning") return <AgentReasoning key={key} part={part} t={t} />;
        if (part.type !== "dynamic-tool") return null;
        const phase = chat.toolPhase(part);
        if (phase?.ui) return <AgentUI key={key} call={phase.ui} t={t} />;
        return part.toolName.startsWith("delegate_to_") ? (
          <AgentSubagent key={key} part={part} phase={phase} toolPhase={chat.toolPhase} t={t} />
        ) : (
          <AgentTool key={key} part={part} phase={phase} t={t} />
        );
      })}
    </>
  );
}

/** What the adapter needs before it can answer (a model download, a load from disk), or nothing. */
function AdapterCard({ chat, className }: { chat: AgentChatState; className?: string }) {
  const { t } = chat;
  const s = chat.adapterStatus;
  if (s.state === "ready" || !chat.prepare) return null;
  if (s.state === "needs-download") {
    return (
      <Item variant="outline" size="sm" data-wa-part="downloadCard" data-state={s.state} className={className}>
        <ItemContent>
          <ItemTitle>{t("download.offer")}</ItemTitle>
          <ItemDescription>
            {s.bytes ? `${t("download.size", { size: t.format.bytes(s.bytes) })} ` : ""}
            {t("download.privacy")}
            {s.note ? ` ${s.note}` : ""}
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button size="sm" onClick={() => void chat.prepare?.().catch(() => {})}>
            {t("download.start")}
          </Button>
        </ItemActions>
      </Item>
    );
  }
  if (s.state === "downloading" || (s.state === "loading" && s.progress !== undefined)) {
    const progress = s.progress ?? 0;
    return (
      <Item variant="outline" size="sm" data-wa-part="downloadCard" data-state={s.state} className={className}>
        <ItemContent>
          <ItemTitle>{s.state === "loading" ? t("download.loadingTitle") : t("download.title")}</ItemTitle>
          <ItemDescription>
            {t("download.progress", { percent: Math.round(progress * 100), formatted: t.format.percent(progress) })}
          </ItemDescription>
        </ItemContent>
      </Item>
    );
  }
  if (s.state === "error") {
    return (
      <Item variant="outline" size="sm" data-wa-part="downloadCard" data-state="error" className={className}>
        <ItemContent>
          <ItemTitle>{t("download.loadFailed")}</ItemTitle>
          <ItemDescription>{s.error}</ItemDescription>
        </ItemContent>
      </Item>
    );
  }
  return null;
}

/** The block's classes, then the page's for that part (`classNames`): no merging, the page's come last. */
const cn = (...classes: (string | undefined)[]): string => classes.filter(Boolean).join(" ");

export function AgentChatBlock({
  adapter,
  adapters,
  agent,
  storageKey,
  getSnapshot,
  applySnapshot,
  messages,
  locale,
  ui,
  transcriber,
  voice,
  voiceLanguage,
  textSelection,
  classNames = {},
  title: titleProp,
  defaultOpen = false,
  position = "bottom-right",
}: AgentChatBlockProps) {
  const corner = position === "bottom-left" ? "left-4 bottom-4" : "right-4 bottom-4";
  const chat = useAgentChat({
    adapter,
    adapters: adapters ?? (adapter ? undefined : DEFAULT_ADAPTERS),
    agent,
    storageKey,
    getSnapshot,
    applySnapshot,
    messages,
    locale,
    ui,
  });
  const { t } = chat;
  const title = titleProp ?? t("title");
  const [open, setOpen] = useState(defaultOpen);
  const [text, setText] = useState("");
  /** User message id waiting for a second click before `restore` runs. */
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [restoredNote, setRestoredNote] = useState(false);
  const restoredTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoring = useRef(false);
  const inputId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // ---------- voice: dictation into the draft, voice mode into the thread, one microphone at a time ----------
  const language = voiceLanguage ?? t.locale;
  // the input the person picked ("" = the system's default), for dictation and voice mode alike
  const [micDevice, setMicDevice] = useState("");
  const deviceId = micDevice || undefined;
  const dictation = useDictation({ transcriber, language, value: text, setValue: setText, inputRef, open, deviceId });
  const transcriberName = selectedModel(transcriber)?.label ?? transcriber?.label;
  const voiceMode = useVoiceMode({ engine: voice, session: chat.session, language, translate: t, open, deviceId });
  const canDictate = dictation.available && dictationAllowed(voiceMode);
  // ---------- quotes: off while voice mode runs (no button over its controls, no shortcut while it listens) ----------
  const panelRef = useRef<HTMLElement>(null);
  const quoting = useTextSelection({ textSelection, open: open && voiceMode.state === "idle", inputRef, t });
  // a catalog question waiting for the person never locks the composer: sending answers it (the run wraps up first)
  const busy = (chat.status === "submitted" || chat.status === "streaming") && !chat.awaitingAnswer;
  const status = chat.adapterStatus;
  const unavailable =
    status.state === "unavailable"
      ? status.code
        ? t(`errors.${status.code}`)
        : status.reason
      : status.state === "loading" && status.progress === undefined
        ? t("status.connecting")
        : status.state !== "ready"
          ? t("status.notReady")
          : null;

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
  function submit(e?: FormEvent) {
    e?.preventDefault();
    // while a restore is under way nothing is sent: keep the text (the restored message is put before it)
    if (busy || unavailable || restoring.current || !text.trim()) return;
    clearRestoredNote();
    // sending ends a dictation: the box empties, so nothing more should land in it
    if (dictation.state !== "idle") dictation.discard();
    chat.sendMessage({ text, quotes: quoting.inputs.length ? quoting.inputs : undefined });
    quoting.clear();
    setText("");
  }
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Backspace at the start of an empty box removes the last quote
    if (quoting.onComposerKeyDown(e)) return;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
  }
  function stageLabel(m: (typeof chat.messages)[number]): string {
    const text = m.parts
      .map((p) => (p.type === "text" ? p.text : ""))
      .join("")
      .trim();
    if (!text) return t("restore.untitled");
    return text.length > 42 ? `${text.slice(0, 41)}…` : text;
  }

  if (!open) {
    return (
      <Button
        className={cn(`fixed ${corner} z-50 shadow-lg`, classNames.launcher)}
        onClick={() => setOpen(true)}
        aria-expanded={false}
        data-web-agents-ui="chat"
        data-wa-part="launcher"
        dir={directionOf(t.locale)}
        lang={t.locale}
      >
        <MessageSquareIcon /> {title}
      </Button>
    );
  }
  return (
    // data-web-agents-ui: typing here never counts as the person taking over from the agent cursor
    <section
      ref={panelRef}
      data-web-agents-ui="chat"
      data-wa-part="root"
      aria-label={title}
      dir={directionOf(t.locale)}
      lang={t.locale}
      className={cn(
        `fixed ${corner} z-50 flex h-[min(640px,calc(100dvh-2rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-background shadow-xl`,
        classNames.root,
        classNames.panel,
      )}
    >
      <header data-wa-part="header" className={cn("flex items-center gap-2 border-b px-3 py-2", classNames.header)}>
        <h2 data-wa-part="title" className={cn("text-sm font-medium", classNames.title)}>
          {title}
        </h2>
        <div className="ms-auto flex items-center gap-1">
          {chat.messages.length > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                clearRestoredNote();
                chat.clear();
              }}
              aria-label={t("header.newChat")}
              data-wa-part="newChat"
              className={classNames.newChat}
            >
              <PlusIcon />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setOpen(false)}
            aria-label={t("header.close")}
            data-wa-part="close"
            className={classNames.close}
          >
            <XIcon />
          </Button>
        </div>
      </header>

      <MessageScrollerProvider autoScroll>
        <MessageScroller data-wa-part="messages" aria-label={t("conversation.label")} className={cn("min-h-0 flex-1", classNames.messages)}>
          <MessageScrollerViewport className="px-3 py-3">
            <MessageScrollerContent>
              {chat.messages.length === 0 && (
                <div data-wa-part="empty" className={cn("flex flex-col gap-3 text-sm text-muted-foreground", classNames.empty)}>
                  <p data-wa-part="emptyHint" className={classNames.emptyHint}>
                    {t("empty.hint")}
                  </p>
                  {!unavailable && (
                    <div data-wa-part="suggestions" className={cn("flex flex-wrap gap-2", classNames.suggestions)}>
                      {chat.suggestions.map((s) => (
                        <Button
                          key={s}
                          variant="outline"
                          size="sm"
                          data-wa-part="suggestion"
                          className={classNames.suggestion}
                          onClick={() => chat.sendMessage({ text: s })}
                        >
                          {s}
                        </Button>
                      ))}
                    </div>
                  )}
                  <AdapterCard chat={chat} className={classNames.downloadCard} />
                </div>
              )}
              {chat.messages.map((m) => {
                // never before a confirmed action (an order placed, a flight booked), nor while a run is under way
                const restorable = !busy && chat.canRestore(m.id);
                return (
                  <MessageScrollerItem key={m.id} messageId={m.id} scrollAnchor={m.role === "user"}>
                    <Message
                      align={m.role === "user" ? "end" : "start"}
                      data-wa-part="message"
                      data-role={m.role}
                      className={classNames.message}
                    >
                      <MessageContent>
                        {m.role === "user" ? (
                          <div className="group/turn flex flex-col items-end gap-1">
                            <Bubble align="end" data-wa-part="bubble" className={classNames.bubble}>
                              {/* room for the restore chip's top half, so it only covers padding, never text */}
                              <BubbleContent className={restorable ? "pb-3.5" : undefined}>
                                {sentQuotes(m).length > 0 && (
                                  <ul
                                    aria-label={t("quote.list")}
                                    data-wa-part="quotes"
                                    className={cn("mb-1 flex flex-col gap-1", classNames.quotes)}
                                  >
                                    {sentQuotes(m).map((q, i) => (
                                      // biome-ignore lint/suspicious/noArrayIndexKey: a sent message's quotes are fixed, and two may be the same text
                                      <QuoteItem key={`${m.id}-q${i}`} quote={q} t={t} classNames={classNames} />
                                    ))}
                                  </ul>
                                )}
                                {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                              </BubbleContent>
                            </Bubble>
                            {/* icon-only: the tooltips (`title`) and accessible names carry the words. -mt-4 = the 4px gap +
                                half the 24px chip, so it sits half over the bubble's bottom edge. */}
                            {restorable &&
                              (restoreId === m.id ? (
                                <fieldset
                                  data-wa-part="restoreActions"
                                  className={cn(
                                    "relative -mt-4 me-2.5 flex min-w-0 items-center gap-0.5 rounded-full border-0 bg-background px-0.5 shadow-xs ring-1 ring-border",
                                    classNames.restoreActions,
                                  )}
                                  aria-label={t("restore.confirmQuestion")}
                                >
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    data-wa-part="restoreConfirm"
                                    className={cn("rounded-full text-destructive", classNames.restoreConfirm)}
                                    aria-label={t("restore.confirm")}
                                    title={t("restore.confirm")}
                                    onClick={() => {
                                      setRestoreId(null);
                                      restoring.current = true;
                                      void chat
                                        .restore(m.id)
                                        .finally(() => {
                                          restoring.current = false;
                                        })
                                        .then((result) => {
                                          if (!result) return;
                                          // keep a half-written message: the restored text goes first, the draft after it
                                          setText((current) =>
                                            current.trim() ? `${result.restoredText}\n\n${current}` : result.restoredText,
                                          );
                                          showRestoredNote();
                                        });
                                    }}
                                  >
                                    <CheckIcon />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-xs"
                                    data-wa-part="restoreCancel"
                                    className={cn("rounded-full text-muted-foreground", classNames.restoreCancel)}
                                    aria-label={t("restore.cancel")}
                                    title={t("restore.cancel")}
                                    onClick={() => setRestoreId(null)}
                                  >
                                    <XIcon />
                                  </Button>
                                </fieldset>
                              ) : (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  // a chip half over the bubble's bottom edge; with a mouse, only while the message is hovered or the button has
                                  // focus (always on touch)
                                  data-wa-part="restoreAsk"
                                  className={cn(
                                    "relative -mt-4 me-2.5 rounded-full bg-background text-muted-foreground shadow-xs ring-1 ring-border transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/turn:opacity-100 focus-visible:opacity-100",
                                    classNames.restoreAsk,
                                  )}
                                  aria-label={t("restore.button", { message: stageLabel(m) })}
                                  title={t("restore.hint")}
                                  onClick={() => setRestoreId(m.id)}
                                >
                                  <Undo2Icon />
                                </Button>
                              ))}
                          </div>
                        ) : (
                          <Parts message={m} chat={chat} />
                        )}
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                );
              })}
              {chat.messages.length > 0 && <AdapterCard chat={chat} className={classNames.downloadCard} />}
              {chat.status === "error" && chat.error && (
                <Item
                  variant="outline"
                  size="sm"
                  role="alert"
                  data-wa-part="error"
                  data-state={chat.error.code}
                  className={classNames.error}
                >
                  <ItemContent>
                    <ItemDescription data-wa-part="errorText">{chat.error.text}</ItemDescription>
                    {/* the server's own words, development only: shown as is, not catalog text */}
                    {chat.error.detail && (
                      <p
                        data-wa-part="errorDetail"
                        className={cn("text-xs text-muted-foreground whitespace-pre-wrap break-words select-text", classNames.errorDetail)}
                      >
                        {chat.error.detail}
                      </p>
                    )}
                  </ItemContent>
                  {chat.error.code !== "chat_disabled" && (
                    <ItemActions>
                      <Button variant="outline" size="sm" data-wa-part="retry" className={classNames.retry} onClick={chat.regenerate}>
                        {t("retry")}
                      </Button>
                    </ItemActions>
                  )}
                </Item>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton data-wa-part="jumpToLatest" className={cn("absolute end-3 bottom-3", classNames.jumpToLatest)} />
        </MessageScroller>
      </MessageScrollerProvider>

      {restoredNote && (
        <p data-wa-part="restored" className={cn("border-t px-3 py-2 text-xs text-muted-foreground", classNames.restored)} role="status">
          {t("restore.done")}
        </p>
      )}

      {voiceMode.available && (
        <div className="border-t p-2">
          <AgentConversationBar voice={voiceMode} onToggle={exclusiveVoiceToggle(voiceMode, dictation)} t={t} classNames={classNames} />
        </div>
      )}

      <form onSubmit={submit} data-wa-part="composer" className={cn("border-t p-2", classNames.composer)}>
        {canDictate && (
          <AgentVoiceDownload
            prepare={dictation.download}
            title={t("voice.download.offer", { model: transcriberName ?? t("voice.download.fallbackModel") })}
            privacy={t("voice.download.privacy")}
            t={t}
            className={cn("mb-2", classNames.downloadCard)}
          />
        )}
        {quoting.enabled && <QuoteChipList quoting={quoting} t={t} classNames={classNames} />}
        <InputGroup>
          <InputGroupTextarea
            ref={inputRef}
            id={inputId}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={unavailable ?? t("composer.placeholder")}
            aria-label={t("composer.label")}
            data-wa-part="input"
            className={classNames.input}
            disabled={!!unavailable}
          />
          <InputGroupAddon align="block-end">
            <AgentModelSelector chat={chat} disabled={busy} />
            {canDictate && (
              <AgentSpeechInput
                dictation={dictation}
                language={language}
                name={transcriberName}
                t={t}
                size="icon-xs"
                classNames={classNames}
              />
            )}
            {canDictate && (
              // a new input applies to the next start, so it is picked while nothing listens
              <AgentMicSelector value={micDevice} onValueChange={setMicDevice} disabled={dictation.state !== "idle"} t={t} />
            )}
            {busy ? (
              <InputGroupButton
                className={cn("ms-auto", classNames.stop)}
                variant="default"
                size="icon-xs"
                onClick={chat.stop}
                aria-label={t("composer.stop")}
                data-wa-part="stop"
              >
                <SquareIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                className={cn("ms-auto", classNames.send)}
                variant="default"
                size="icon-xs"
                type="submit"
                disabled={!!unavailable || !text.trim()}
                aria-label={t("composer.send")}
                data-wa-part="send"
              >
                <SendIcon />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </form>
      {/* fixed and in the top layer: inside the panel's host, but placed at the page's selection, never over the panel */}
      {quoting.offer && (
        <QuoteSelectionButton
          offer={quoting.offer}
          quote={quoting.quote}
          label={t("quote.button")}
          className={classNames.quoteButton}
          avoid={() => {
            const r = panelRef.current?.getBoundingClientRect();
            return r ? [r] : [];
          }}
        />
      )}
      {quoting.enabled && <style>{HIGHLIGHT_CSS}</style>}
    </section>
  );
}
