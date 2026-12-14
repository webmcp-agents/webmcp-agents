import { SR_ONLY, slotProps, useChatContext, usePart } from "../customize/context";
import { type MessageListState, useMessageList, visibleParts } from "../hooks/use-message-list";
import { useRestore } from "../hooks/use-restore";
import { Bubble, BubbleContent } from "../primitives/bubble";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { Message, MessageContent } from "../primitives/message";
import { SR_ONLY_CLASS } from "../primitives/sr-only";
import { Tooltip, TooltipTrigger } from "../primitives/tooltip";
import type { AgentMessage, QuotePart } from "@webmcp-agents/core/internal";
import { canReadAloud, type ReadAloudControls } from "../voice/read-aloud";
import { Icon } from "./icons";
import { QuoteChips } from "./QuoteChip";
import { ReadAloud } from "./ReadAloud";
import { Reasoning } from "./Reasoning";
import { Text } from "./Text";
import { ToolCallCard } from "./ToolCallCard";
import { Working } from "./Working";

/** Props of the restore control. */
interface RestoreProps {
  message: AgentMessage;
  confirming: boolean;
  ask(): void;
  confirm(): void;
  cancel(): void;
}

/**
 * The restore control under one user message: ask, then confirm or cancel. A chip pinned to the bubble's bottom edge,
 * half over it, inset from its rounded corner. `components.Restore` replaces it.
 */
function Restore({ message, confirming, ask, confirm, cancel }: RestoreProps) {
  const ctx = useChatContext();
  const part = usePart();
  const { t } = ctx;
  const { askRef, confirmRef, askLabel } = useRestore({ message, confirming, t });
  const Custom = ctx.components.Restore;
  if (Custom) {
    const props = slotProps(ctx, "restore", "wa-chat__stage");
    return (
      <Custom
        {...props}
        partProps={{ ...props.partProps, ...{ "data-state": confirming ? "confirming" : "idle" } }}
        message={message}
        confirming={confirming}
        ask={ask}
        confirm={confirm}
        cancel={cancel}
      />
    );
  }
  const root = part("restore", "wa-chat__stage");
  const actions = part("restoreActions", "wa-chat__stage-actions");
  const askPart = part("restoreAsk", "wa-chat__stage-ask");
  const go = part("restoreConfirm", "wa-chat__stage-go");
  const no = part("restoreCancel", "wa-chat__stage-cancel");
  const tip = part("tooltip");
  const chip = "wa:rounded-pill wa:bg-background wa:shadow-chip";
  // small beside the words it belongs to (24 px, the minimum target); a full 44 px under a finger
  const icon = "wa:size-control-sm wa:rounded-pill wa:pointer-coarse:size-target-coarse";
  return (
    <div
      {...root}
      // beside the bubble, on the side the thread has room (the bubble never fills the row); the two-button
      // question is wider than that room, so it takes a line of its own under the bubble
      className={cn(
        confirming ? "wa:flex wa:self-end" : "wa:absolute wa:end-full wa:top-1/2 wa:me-xs wa:flex wa:-translate-y-1/2",
        root.className,
      )}
      data-state={confirming ? "confirming" : "idle"}
    >
      {confirming ? (
        <fieldset
          {...actions}
          className={cn("wa:m-0 wa:inline-flex wa:items-center wa:gap-xxs wa:border-0 wa:px-xxs wa:py-0", chip, actions.className)}
          aria-label={t("restore.confirmQuestion")}
        >
          <TooltipTrigger>
            <Button
              ref={confirmRef}
              {...go}
              variant="ghost"
              size="icon-sm"
              className={cn(
                icon,
                "wa:text-destructive wa:data-hovered:bg-destructive wa:data-hovered:text-destructive-foreground",
                go.className,
              )}
              aria-label={t("restore.confirm")}
              onPress={confirm}
            >
              <Icon name="check" />
            </Button>
            <Tooltip {...tip}>{t("restore.confirm")}</Tooltip>
          </TooltipTrigger>
          <TooltipTrigger>
            <Button
              {...no}
              variant="ghost"
              size="icon-sm"
              className={cn(icon, no.className)}
              aria-label={t("restore.cancel")}
              onPress={cancel}
            >
              <Icon name="cancel" />
            </Button>
            <Tooltip {...tip}>{t("restore.cancel")}</Tooltip>
          </TooltipTrigger>
        </fieldset>
      ) : (
        <TooltipTrigger>
          <Button
            ref={askRef}
            {...askPart}
            variant="ghost"
            size="icon-sm"
            // with a mouse: shown while its message is hovered or the button has keyboard focus (opacity keeps its room)
            className={cn(
              icon,
              chip,
              "wa:transition-opacity wa:[@media(hover:hover)]:opacity-0 wa:group-hover/message:opacity-100 wa:focus-visible:opacity-100 wa:data-focus-visible:opacity-100",
              askPart.className,
            )}
            aria-label={askLabel}
            onPress={ask}
          >
            <Icon name="restore" />
          </Button>
          <Tooltip {...tip}>{t("restore.hint")}</Tooltip>
        </TooltipTrigger>
      )}
    </div>
  );
}

/** Read-aloud for the list: the controls and the language they read in. */
interface ReadAloudFor {
  controls: ReadAloudControls;
  language: string;
}

/** Props of one message. */
interface MessageItemProps {
  message: AgentMessage;
  streaming: boolean;
  /** The person stopped this reply with Stop: a "Stopped" note under it. */
  stopped?: boolean;
  /** Read-aloud, when the chat has a speaker: a finished reply with words gets its button. */
  readAloud?: ReadAloudFor;
  restorable?: boolean;
  confirming?: boolean;
  onAskRestore?: () => void;
  onConfirmRestore?: () => void;
  onCancelRestore?: () => void;
}

/**
 * One message: who said it (read first by screen readers, UX review M1), then its parts: the person's quotes, text
 * bubbles, tool cards, thoughts (the built-in row, or the page's `components.Reasoning`), and the read-aloud and restore controls.
 */
function MessageItem({
  message,
  streaming,
  stopped,
  readAloud,
  restorable,
  confirming,
  onAskRestore,
  onConfirmRestore,
  onCancelRestore,
}: MessageItemProps) {
  const ctx = useChatContext();
  const part = usePart();
  const visible = visibleParts(message);
  if (visible.length === 0) return null;
  const user = message.role === "user";
  const bodyPart = part("messageBody", "wa-chat__message-body");
  const cutShort = part("cutShort", "wa-chat__cut-short");
  // the restore control sits with the person's last words: inside that bubble's frame, which places it
  const restoreAt = restorable ? visible.findLastIndex((p) => p.type === "text") : -1;
  const restore = restorable && (
    <Restore
      message={message}
      confirming={!!confirming}
      ask={() => onAskRestore?.()}
      confirm={() => onConfirmRestore?.()}
      cancel={() => onCancelRestore?.()}
    />
  );
  const body = (
    <MessageContent {...bodyPart} className={cn("wa:relative wa:items-start wa:gap-0", bodyPart.className)}>
      {/* a person's quotes, above their words (R-SEL-5); the map below renders nothing for them */}
      <QuoteChips quotes={visible.filter((p): p is QuotePart => p.type === "quote")} sent />
      {visible.map((p, i) => {
        if (p.type === "tool") return <ToolCallCard key={p.id} part={p} />;
        if (p.type === "text") {
          const bubble = part("bubble", "wa-chat__bubble");
          return (
            <Bubble
              // biome-ignore lint/suspicious/noArrayIndexKey: a message's parts only grow at the end
              key={i}
              {...bubble}
              className={cn(i === restoreAt && "wa:relative", bubble.className)}
              variant={user ? "user" : "assistant"}
              align={user ? "end" : "start"}
            >
              <BubbleContent className="wa:grid wa:gap-md wa:whitespace-pre-wrap wa:wrap-anywhere">
                <Text text={p.text} streaming={streaming && i === visible.length - 1} />
              </BubbleContent>
              {i === restoreAt && restore}
            </Bubble>
          );
        }
        if (p.type === "reasoning") {
          // streaming until a later part follows it; `Reasoning` renders `components.Reasoning` when the page set one
          // biome-ignore lint/suspicious/noArrayIndexKey: a message's parts only grow at the end
          return <Reasoning key={i} text={p.text} streaming={streaming && i === visible.length - 1} />;
        }
        return null;
      })}
      {message.interrupted && (
        // a reply the person talked over in voice mode: what follows the last word was never heard (R-VOICE-6)
        <span {...cutShort} className={cn("wa:inline-block wa:text-small wa:text-muted-foreground wa:italic", cutShort.className)}>
          {ctx.t("voice.mode.cutShort")}
        </span>
      )}
      {stopped && !message.interrupted && (
        // a reply the person stopped with Stop: the same note, worded for it (UX review M12)
        <span
          {...cutShort}
          data-reason="stopped"
          className={cn("wa:inline-block wa:text-small wa:text-muted-foreground wa:italic", cutShort.className)}
        >
          {ctx.t("conversation.stopped")}
        </span>
      )}
      {readAloud && !streaming && canReadAloud(message) && (
        <ReadAloud read={readAloud.controls} message={message} language={readAloud.language} downloadCard={false} />
      )}
      {restoreAt < 0 && restore}
    </MessageContent>
  );
  const attrs = {
    "data-role": message.role,
    "data-confirming": confirming || undefined,
    "data-interrupted": message.interrupted || undefined,
  };
  const Custom = ctx.components.Message;
  if (Custom) {
    const props = slotProps(ctx, "message", "wa-chat__message", body);
    return <Custom {...props} partProps={{ ...props.partProps, ...attrs }} message={message} />;
  }
  const root = part("message", "wa-chat__message");
  return (
    <Message {...root} {...attrs} align={user ? "end" : "start"} className={cn("wa:flex-col wa:data-[align=end]:flex-col", root.className)}>
      <span className={ctx.unstyled ? undefined : SR_ONLY_CLASS} style={ctx.unstyled ? SR_ONLY : undefined}>
        {ctx.t(user ? "conversation.youSaid" : "conversation.assistantSaid")}
      </span>
      {body}
    </Message>
  );
}

/** Props of `MessageList`. */
export interface MessageListProps {
  messages: AgentMessage[];
  /** Show the working indicator (the agent works and nothing else shows it). */
  thinking: boolean;
  /** A run is under way (sending, streaming, calling tools): no restore control shows until it ends. */
  busy?: boolean;
  onRestore?: (messageId: string) => void;
  /** Read-aloud (the chat's `speaker`): each finished reply with words gets a speaker button. */
  readAloud?: ReadAloudFor;
  /** The reply the person stopped with Stop: it carries a "Stopped" note (UX review M12). */
  stoppedId?: string | null;
}

/** The conversation: a focusable log of messages, the working indicator, and a way back to the newest message. */
export function MessageList({ messages, thinking, busy = false, onRestore, readAloud, stoppedId }: MessageListProps) {
  const state = useMessageList({ messages, thinking, busy, onRestore });
  return <MessageListView {...state} messages={messages} thinking={thinking} busy={busy} readAloud={readAloud} stoppedId={stoppedId} />;
}

/** Props of `MessageListView`: the list's props and the hook's state. */
export type MessageListViewProps = Omit<MessageListProps, "onRestore"> & MessageListState;

/**
 * The built-in list, markup only. The log is `role="log"`, focusable (arrow keys scroll it) and `aria-busy` while a
 * reply streams; it is not a live region of its own: the shell announces the finished reply once (UX review M2, M5).
 */
export function MessageListView({
  messages,
  thinking,
  busy = false,
  readAloud,
  stoppedId,
  logRef,
  onScroll,
  jumpVisible,
  jumpHasNew,
  jump,
  restorable,
  confirmingId,
  askRestore,
  confirmRestore,
  cancelRestore,
  lastId,
}: MessageListViewProps) {
  const { t } = useChatContext();
  const part = usePart();
  const scroll = part("scroll", "wa-chat__scroll");
  const log = part("messages", "wa-chat__log");
  return (
    <div {...scroll} className={cn("wa:relative wa:min-h-0 wa:flex-1", scroll.className)}>
      <div
        ref={logRef}
        {...log}
        className={cn(
          "wa:flex wa:h-full wa:flex-col wa:gap-0 wa:overflow-y-auto wa:overscroll-contain wa:p-pad wa:outline-none wa:focus-visible:focus-ring",
          log.className,
        )}
        role="log"
        aria-live="off"
        aria-label={t("conversation.label")}
        aria-busy={busy || undefined}
        data-busy={busy || undefined}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll region must be reachable by keyboard to scroll it (WCAG 2.1.1)
        tabIndex={0}
        onScroll={onScroll}
      >
        {messages.map((m) => {
          const canRestore = restorable.has(m.id);
          return (
            <MessageItem
              key={m.id}
              message={m}
              streaming={busy && m.id === lastId}
              stopped={m.id === stoppedId}
              readAloud={readAloud}
              restorable={canRestore}
              confirming={confirmingId === m.id}
              onAskRestore={canRestore ? () => askRestore(m.id) : undefined}
              onConfirmRestore={canRestore ? () => confirmRestore(m.id) : undefined}
              onCancelRestore={canRestore ? cancelRestore : undefined}
            />
          );
        })}
        {thinking && <Working />}
      </div>
      <JumpButton visible={jumpVisible} jump={jump} label={t(jumpHasNew ? "conversation.newMessages" : "conversation.jumpToLatest")} />
    </div>
  );
}

/**
 * The button back to the newest message. `components.JumpButton` replaces it (and gets `visible`, so it can animate
 * its own exit); the built-in one renders only while visible.
 */
function JumpButton({ visible, jump, label }: { visible: boolean; jump(): void; label: string }) {
  const ctx = useChatContext();
  const part = usePart();
  const Custom = ctx.components.JumpButton;
  if (Custom) return <Custom {...slotProps(ctx, "jumpToLatest", "wa-chat__jump")} visible={visible} jump={jump} label={label} />;
  if (!visible) return null;
  const button = part("jumpToLatest", "wa-chat__jump");
  return (
    <Button
      {...button}
      variant="outline"
      size="sm"
      className={cn(
        "wa:absolute wa:start-1/2 wa:bottom-lg wa:-translate-x-1/2 wa:rtl:translate-x-1/2 wa:rounded-pill wa:shadow-card",
        button.className,
      )}
      onPress={jump}
    >
      <Icon name="down" />
      {/* one text node with its leading space, as in 0.4.0 */}
      {` ${label}`}
    </Button>
  );
}
