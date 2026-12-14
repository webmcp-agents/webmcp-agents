/**
 * <AgentChat>: a launcher and a non-modal chat panel. The agent works the page
 * through its WebMCP tools while the person watches, so by default the panel
 * docks beside the page (which makes room for it) rather than covering it, and
 * the person can drag it wider or narrower. `layout="floating"` keeps the
 * corner pop-over instead.
 *
 * The panel lives in a body-level host carrying `data-web-agents-ui`, so typing
 * here never counts as "the user took over" for the agent cursor.
 *
 * Markup only (design D7): the state, effects and focus rules are `hooks/use-agent-chat.ts` (`useChatShell`).
 */
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { I18nProvider } from "react-aria-components";
import { ChatProvider, partAttrs, SR_ONLY, slotProps } from "../customize/context";
import type { ChatCustomization } from "../customize/types";
import { type ChatShellState, type UseChatShellOptions, useChatShell } from "../hooks/use-agent-chat";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { ChatPortal } from "../primitives/portal";
import { SR_ONLY_CLASS } from "../primitives/sr-only";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";
import type { ChatRestoreSnapshots } from "../session/restore-snapshot";
import type { AgentAdapter, Speaker, Transcriber, VoiceEngine } from "../types";
import type { ChatCatalogInput } from "../ui/types";
import type { TextSelectionOptions } from "../selection/types";
import type { WebAgent } from "../agent";
import { AdapterSwitcher } from "./AdapterSwitcher";
import { Composer } from "./Composer";
import { ResizeHandle } from "./dock";
import { DownloadCard } from "./DownloadCard";
import { Icon } from "./icons";
import { DictationDownload, MicButton } from "./MicButton";
import { MessageList } from "./MessageList";
import { ModelPicker } from "./ModelPicker";
import { QuoteButton } from "./QuoteButton";
import { QuoteChips } from "./QuoteChip";
import { ReadAloudDownload } from "./ReadAloud";
import { Suggestions } from "./Suggestions";
import { VoiceControl, VoiceModeDownload } from "./VoiceControl";

/** Props of `<AgentChat>`: what it runs, where it sits, and how it looks and reads (`ChatCustomization`). */
export interface AgentChatProps extends ChatRestoreSnapshots, ChatCustomization {
  /** What runs the model. Default: one shared `createCloudAdapter()` (your `/api/chat`), when `adapters` is not given either. */
  adapter?: AgentAdapter;
  /** Several agents: the panel shows a switcher (cloud, in-browser…). The first is the default. */
  adapters?: readonly AgentAdapter[];
  /**
   * The agent for this page (`defineWebAgent`): its instructions, the tools it may use and its sub-agents. Register
   * the same definition on the server (`createChatHandler({ agents })`). Default: every page tool, no instructions.
   */
  agent?: WebAgent;
  /**
   * Components the model may show in the conversation and ask the person through: the built-in `catalog` from
   * `@webmcp-agents/chat/ui`, a few of its components (`[askChoice, showCard]`), or your own (`defineChatComponent`).
   * A list, or an object by name whose built-in names the editor offers: `{ askChoice, showCard, showSeatMap }`,
   * `{ ...catalog, showSeatMap }`.
   * Each is offered to the model as a tool beside the page's (a page tool with the same name wins) and goes through
   * the agent's `tools` filter and the server's allowlist. Only what you import ships. Default: none.
   */
  ui?: ChatCatalogInput;
  /**
   * Dictation: a microphone button in the composer that puts the person's speech in the message box, at the caret,
   * for them to read and send. `createLocalTranscriber`, `createBrowserTranscriber` or `createCloudTranscriber` from
   * `@webmcp-agents/voice`, or your own `Transcriber`. The microphone is asked for only when they press the button.
   * Create it once, outside the component (it holds the model). Default: none, no button.
   */
  transcriber?: Transcriber;
  /**
   * Read-aloud: a speaker button on each finished reply that reads its text aloud, one reply at a time, only when the
   * person presses it. `createLocalSpeaker` (a voice on the device, downloaded after they agree) or
   * `createCloudSpeaker` (your `/api/speech`) from `@webmcp-agents/voice`, or your own `Speaker` with
   * `createPlayback`. Create it once, outside the component. Default: none, no button.
   */
  speaker?: Speaker;
  /**
   * Voice mode: a voice button in the composer; the person talks with the agent and hears the replies, while the page's
   * tools run as for a typed message (cards, the confirm gate). `createCascadeVoice({ transcriber, speaker })` from
   * `@webmcp-agents/voice` (the chat's own agent between the two), a hosted realtime engine, or your own
   * `VoiceEngine`. Both sides' words are the conversation's messages. The microphone is asked for only in the press;
   * starting it stops dictation and read-aloud, which wait until it ends. Create it once, outside the component.
   * Not offered while the adapter cannot answer at all (unavailable). Default: none, no button.
   */
  voice?: VoiceEngine;
  /**
   * The language dictation recognises, read-aloud and voice mode speak (BCP 47). Default: the chat's `locale`.
   * Read-aloud reads a reply whose script shows another language (an Arabic reply on an English page) in that one when
   * the speaker has it. `"auto"`: dictation sends no language, so a multilingual transcriber (`languages: "any"`, the
   * cloud one) detects it; a transcriber with a fixed list, read-aloud and voice mode use the chat's locale.
   */
  voiceLanguage?: string;
  /**
   * Let the person quote page text into the message: selecting text shows "Quote in chat" at the end of the selection,
   * and `shortcut` (default Alt+Shift+Q; `false` for none) does the same. Quotes are chips above the message box, sent
   * with the message as quoted data. Never offered for sensitive fields, library UI or `data-agent-no-quote` regions,
   * nor while voice mode runs. Default off: no listener on the page.
   */
  textSelection?: boolean | TextSelectionOptions;
  /** Panel title. Default: the catalog's `title` ("Assistant"). Wins over `messages.title`. */
  title?: string;
  /** Open on first render. Default false. */
  defaultOpen?: boolean;
  /** Side (and corner) for the launcher and panel. Default "bottom-right". */
  position?: "bottom-right" | "bottom-left";
  /**
   * "docked" (default): beside the page, full height, resizable; the page makes room. "floating": a pop-over in the
   * corner. Narrow screens get a bottom sheet either way.
   */
  layout?: "docked" | "floating";
  /** Starter prompts for an empty conversation; default: derived from the page's tools. `false` hides them. */
  suggestions?: string[] | false;
  /** Extra class on the host element (theme with the `--wa-chat-*` properties). Same as `classNames.root`. */
  className?: string;
  /**
   * sessionStorage key for the conversation; `false` keeps it in memory. Default "web-agents:chat". Whether the panel
   * is open is kept next to it (`<key>:open`), so a page load (a navigation the agent made without the app's router,
   * a reload) brings the chat back as it was.
   */
  storageKey?: string | false;
}

/** The chat launcher and panel. Render it inside `<WebAgentsProvider>` so the agent sees the tools the page has on. */
export function AgentChat(props: AgentChatProps) {
  const shell = useChatShell(props satisfies UseChatShellOptions);
  if (!shell.host) return null;
  return createPortal(
    <ChatProvider value={shell.ctx}>
      <I18nProvider locale={shell.ctx.locale}>
        <ChatPortal container={shell.ctx.unstyled ? shell.host : shell.overlays}>
          <AgentChatView {...shell} />
        </ChatPortal>
      </I18nProvider>
    </ChatProvider>,
    shell.host,
  );
}

/** An icon-only button in the header, with its name as a tooltip (UX review S4). */
function HeaderButton({
  part,
  label,
  icon,
  onPress,
}: {
  part: ReturnType<typeof partAttrs>;
  label: string;
  icon: "reset" | "close";
  onPress(): void;
}) {
  return (
    <TooltipTrigger>
      <Button
        {...part}
        variant="ghost"
        size="icon"
        className={cn("wa:rounded-control wa:pointer-coarse:size-target-coarse", part.className)}
        aria-label={label}
        onPress={onPress}
      >
        <Icon name={icon} />
      </Button>
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  );
}

/** The shell's markup: the panel (header, switcher, picker, conversation or empty state, error, composer) and the launcher. */
function AgentChatView(shell: ChatShellState) {
  const { ctx, chat, title, titleId, panelId, open, streaming, layout, dock, side, unavailable, download } = shell;
  const { t, unstyled } = ctx;
  const session = chat.session;
  const part = (name: Parameters<typeof partAttrs>[1], builtIn?: string, style?: CSSProperties) => partAttrs(ctx, name, builtIn, style);
  const C = ctx.components;

  // ---------- the parts, each replaceable ----------
  const headerPart = part("header", "wa-chat__header");
  const announcer = part("announcer", "wa-chat__sr", unstyled ? SR_ONLY : undefined);
  const titlePart = part("title");
  const header = C.Header ? (
    <C.Header
      {...slotProps(ctx, "header", "wa-chat__header")}
      title={title}
      titleId={titleId}
      close={shell.close}
      reset={shell.reset}
      canReset={session.messages.length > 0}
    />
  ) : (
    <header
      {...headerPart}
      className={cn("wa:flex wa:items-center wa:gap-sm wa:border-b wa:border-border wa:py-lg wa:ps-pad wa:pe-lg", headerPart.className)}
    >
      <h2 {...titlePart} id={titleId} className={cn("wa:m-0 wa:me-auto wa:text-title wa:font-semibold", titlePart.className)}>
        {title}
      </h2>
      {session.messages.length > 0 && (
        <HeaderButton part={part("newChat", "wa-chat__icon")} label={t("header.newChat")} icon="reset" onPress={shell.reset} />
      )}
      <HeaderButton part={part("close", "wa-chat__icon")} label={t("header.close")} icon="close" onPress={shell.close} />
    </header>
  );

  const downloadCard = download ? (
    <DownloadCard
      status={download.status}
      bytes={download.bytes}
      onDownload={download.start}
      onCancel={download.cancel}
      onUseOther={download.useOther}
      otherLabel={download.otherLabel}
    />
  ) : null;

  const emptyChildren: ReactNode = (
    <>
      {shell.suggestions.length > 0 && !unavailable && <Suggestions items={shell.suggestions} onPick={shell.send} />}
      {downloadCard}
    </>
  );
  const emptyTitle = t("empty.title");
  const emptyPart = part("empty", "wa-chat__empty");
  const emptyTitlePart = part("emptyTitle", "wa-chat__empty-title");
  const empty = C.Empty ? (
    <C.Empty {...slotProps(ctx, "empty", "wa-chat__empty", emptyChildren)} />
  ) : (
    <div
      {...emptyPart}
      className={cn(
        "wa:flex wa:flex-1 wa:flex-col wa:justify-end wa:gap-xxl wa:overflow-y-auto wa:p-pad wa:text-muted-foreground",
        emptyPart.className,
      )}
    >
      {emptyTitle && (
        <h3 {...emptyTitlePart} className={cn("wa:m-0 wa:text-title wa:font-semibold wa:text-foreground", emptyTitlePart.className)}>
          {emptyTitle}
        </h3>
      )}
      <p {...part("emptyHint")}>{t("empty.hint")}</p>
      {emptyChildren}
    </div>
  );

  const errorPart = part("error", "wa-chat__error");
  const detailPart = part("errorDetail", "wa-chat__error-detail");
  const retryPart = part("retry", "wa-chat__link");
  const error = !shell.errorCode ? null : C.Error ? (
    <C.Error {...slotProps(ctx, "error", "wa-chat__error")} code={shell.errorCode} retry={shell.retry} detail={shell.errorDetail} />
  ) : (
    <div
      {...errorPart}
      className={cn(
        "wa:mx-pad wa:mb-md wa:flex wa:flex-wrap wa:items-center wa:justify-between wa:gap-md wa:rounded-card wa:bg-error-background wa:px-lg wa:py-md wa:text-small wa:text-destructive",
        errorPart.className,
      )}
      role="alert"
      data-state={shell.errorCode}
    >
      <p {...part("errorText")}>{t(`errors.${shell.errorCode}`)}</p>
      {shell.errorDetail && (
        // the server's development detail: its own line under the text and the button, copyable
        <p
          {...detailPart}
          className={cn(
            "wa:order-1 wa:m-0 wa:basis-full wa:text-xs wa:whitespace-pre-wrap wa:wrap-anywhere wa:select-text",
            detailPart.className,
          )}
        >
          {shell.errorDetail}
        </p>
      )}
      {shell.retry && (
        <Button {...retryPart} variant="outline" size="sm" className={retryPart.className} onPress={shell.retry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );

  const launcherPart = part("launcher", "wa-chat__launcher");
  const launcher = C.Launcher ? (
    <C.Launcher {...slotProps(ctx, "launcher", "wa-chat__launcher")} open={open} toggle={shell.toggle} busy={streaming} />
  ) : (
    <TooltipTrigger>
      <Button
        ref={shell.launcherRef}
        {...launcherPart}
        // the look is styles/layout.css's launcher rule (position, size, pulse); `unstyled` keeps it a bare button
        variant="default"
        size="icon-lg"
        className={cn("wa:size-launcher wa:rounded-launcher wa:shadow-launcher", launcherPart.className)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={shell.launcherLabel}
        onPress={shell.toggle}
        data-open={open}
        data-busy={streaming || undefined}
      >
        <Icon name={open ? "close" : "chat"} />
      </Button>
      <Tooltip placement="start">{shell.launcherLabel}</Tooltip>
    </TooltipTrigger>
  );

  const restoredPart = part("restored", "wa-chat__restored");
  const overlaysPart = part("overlays");
  const Panel = shell.panelRole === "complementary" ? "aside" : "div";
  const models = chat.models;
  const readAloudOn = shell.readAloud.available && !shell.voiceOn;

  return (
    <>
      {shell.themeCss && <style data-wa-part="root">{shell.themeCss}</style>}
      <Panel
        id={panelId}
        {...part("panel", "wa-chat__panel", layout === "docked" ? ({ "--wa-chat-width": `${dock.width}px` } as CSSProperties) : undefined)}
        {...(shell.panelRole === "dialog" ? { role: "dialog", "aria-modal": "false" as const } : {})}
        aria-labelledby={titleId}
        data-state={open ? "open" : "closed"}
        data-open={open}
        data-busy={streaming || undefined}
        hidden={!open}
        onKeyDown={shell.onPanelKeyDown}
      >
        {header}
        {/* after the header in Tab order (it is drawn on the panel's edge either way; UX review S15) */}
        {dock.active && <ResizeHandle side={side} width={dock.width} onResize={dock.setWidth} />}
        {chat.adapters.length > 1 && (
          <AdapterSwitcher adapters={chat.adapters} value={chat.adapter.id} disabled={streaming} onChange={chat.selectAdapter} />
        )}
        {models.length > 1 && (
          <ModelPicker models={models} disabled={shell.busy} onSelect={(id) => void chat.selectModel?.(id).catch(() => {})} />
        )}

        {session.messages.length === 0 ? (
          empty
        ) : (
          <>
            <MessageList
              messages={session.messages}
              thinking={shell.thinking}
              busy={streaming}
              onRestore={shell.restore}
              stoppedId={shell.stoppedId}
              readAloud={readAloudOn ? { controls: shell.readAloud, language: shell.spokenLanguage } : undefined}
            />
            {downloadCard}
            {readAloudOn && <ReadAloudDownload read={shell.readAloud} />}
          </>
        )}

        {error}

        {shell.restoredNote && (
          <p
            {...restoredPart}
            className={cn(
              "wa:mx-pad wa:mb-md wa:rounded-control wa:border wa:border-border wa:bg-muted wa:px-lg wa:py-md wa:text-xs wa:text-muted-foreground",
              restoredPart.className,
            )}
            role="status"
          >
            {t("restore.done")}
          </p>
        )}

        {/* the one announcer: a parked call, the finished reply, read-aloud's state */}
        <p {...announcer} className={cn(SR_ONLY_CLASS, announcer.className)} aria-live="polite">
          {shell.announcement}
        </p>

        <Composer
          inputRef={shell.inputRef}
          streaming={streaming}
          awaitingAnswer={session.awaitingAnswer}
          unavailable={unavailable}
          value={shell.draft}
          onChange={shell.setDraft}
          onSend={shell.send}
          onStop={shell.stop}
          quotes={
            shell.quoting.enabled ? (
              <QuoteChips
                quotes={shell.quoting.quotes}
                remove={shell.quoting.remove}
                notice={shell.quoting.notice}
                announcement={shell.quoting.announcement}
              />
            ) : undefined
          }
          onQuoteKeyDown={shell.quoting.enabled ? shell.quoting.onComposerKeyDown : undefined}
          mic={
            shell.dictation.available && !shell.voiceOn ? (
              <MicButton dictation={shell.dictation} language={shell.spokenLanguage} name={shell.transcriberName} />
            ) : null
          }
          voice={shell.voiceOffered ? <VoiceControl voice={shell.voice} /> : null}
          voiceActive={shell.voiceOn}
          download={
            shell.dictation.available || shell.voiceOffered ? (
              <>
                {shell.dictation.available && !shell.voiceOn && (
                  <DictationDownload dictation={shell.dictation} name={shell.transcriberName} />
                )}
                {shell.voiceOffered && <VoiceModeDownload voice={shell.voice} />}
              </>
            ) : null
          }
        />
      </Panel>

      {launcher}
      {shell.quoting.enabled && <QuoteButton offer={shell.quoting.offer} quote={shell.quoting.quote} avoid={shell.quoteAvoid} />}
      {/* last, so overlays paint above the panel; pointer events pass through the empty layer to the page */}
      {!ctx.unstyled && (
        <div
          ref={shell.setOverlays}
          {...overlaysPart}
          className={cn("wa:pointer-events-none wa:fixed wa:inset-0 wa:*:pointer-events-auto", overlaysPart.className)}
        />
      )}
    </>
  );
}
