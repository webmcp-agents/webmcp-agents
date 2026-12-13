import type { ReactNode } from "react";
import { slotProps, useChatContext, usePart } from "../customize/context";
import type { MessageKey, Translate } from "../customize/types";
import { type DownloadCardState, type DownloadStatus, useDownloadCard } from "../hooks/use-download-card";
import { Button } from "../primitives/button";
import { cn } from "../primitives/cn";
import { Progress } from "../primitives/progress";

/**
 * `key` filled with `value` for `name`, as text nodes split where the value goes ("Use ", "Claude (cloud)", " instead"),
 * the nodes 0.4.0 rendered: a node boundary changes how a line is shaped, so the default chat stays pixel-identical. A
 * message that does not place the value once (a function, a translation without it) is one node.
 */
function around(t: Translate, key: MessageKey, name: string, value: string): ReactNode {
  const mark = "\u0000";
  const parts = t(key, { [name]: mark }).split(mark);
  if (parts.length !== 2) return t(key, { [name]: value });
  return (
    <>
      {parts[0]}
      {value}
      {parts[1]}
    </>
  );
}

/** Props of the download card. */
export interface DownloadCardProps {
  status: DownloadStatus;
  /** The size, kept from `needs-download` so progress can show "380 MB of 1.4 GB". */
  bytes?: number;
  /** Start (or retry) the download: the person's explicit click. */
  onDownload(): void;
  /** Abort the running download. */
  onCancel(): void;
  /**
   * Not now: close the offer (UX review S9); focus returns to the control that opened it. Give it where the offer can
   * wait (a voice download); the adapter's own card has none, since the chat needs its model to answer.
   */
  onDismiss?: () => void;
  /** Switch to another assistant (shown when there is one). */
  onUseOther?: () => void;
  /** The other assistant's name, already worded for the page. */
  otherLabel?: string;
  /** The offer's heading in place of `download.offer` (dictation names its model), already worded for the page. */
  title?: string;
  /** The privacy line in place of `download.privacy`, already worded for the page. */
  privacy?: string;
}

/**
 * Consent before a model download (never automatic), then determinate progress with Cancel, or Try again after a
 * failure. A model already on the device shows as loading from disk, never as a download. The slot (design D8):
 * calls `useDownloadCard` once, then renders `components.DownloadCard` when the page replaced it, else
 * `DownloadCardView`.
 */
export function DownloadCard(props: DownloadCardProps) {
  const ctx = useChatContext();
  const state = useDownloadCard({
    status: props.status,
    bytes: props.bytes,
    onDownload: props.onDownload,
    onCancel: props.onCancel,
    onDismiss: props.onDismiss,
    t: ctx.t,
  });
  const Custom = ctx.components.DownloadCard;
  if (Custom) {
    const slot = slotProps(ctx, "downloadCard", "wa-chat__download");
    return (
      <Custom
        {...slot}
        partProps={{ ...slot.partProps, ...{ "data-state": props.status.state } }}
        status={props.status}
        bytes={props.bytes}
        start={state.start}
        cancel={state.cancel}
        dismiss={state.dismiss}
        useOther={props.onUseOther}
        otherLabel={props.otherLabel}
        title={props.title}
        privacy={props.privacy}
      />
    );
  }
  return <DownloadCardView {...props} {...state} />;
}

/** Props of `DownloadCardView`: the card's props and the hook's state. */
export type DownloadCardViewProps = DownloadCardProps & DownloadCardState;

/** The built-in card, markup only: the offer, the progress, or the failure, each with its buttons. */
export function DownloadCardView({
  status,
  onUseOther,
  otherLabel,
  title,
  privacy,
  rootRef,
  start,
  cancel,
  dismiss,
  progress,
}: DownloadCardViewProps) {
  const { t } = useChatContext();
  const part = usePart();
  const card = part("downloadCard", "wa-chat__download");
  const cardClass = cn(
    "wa:mx-pad wa:mb-xl wa:grid wa:gap-md wa:rounded-bubble wa:border wa:border-border wa:p-xxl wa:text-small wa:text-foreground wa:in-data-[wa-part=empty]:m-0",
    card.className,
  );
  const heading = (text: string) => {
    const p = part("downloadTitle", "wa-chat__download-title");
    return (
      <p {...p} className={cn("wa:m-0 wa:text-sm wa:font-semibold", p.className)}>
        {text}
      </p>
    );
  };
  const button = (
    action: "start" | "retry" | "cancel" | "use-other" | "dismiss",
    primary: boolean,
    onPress: () => void,
    label: ReactNode,
  ) => {
    const b = part("downloadButton", "wa-chat__button");
    return (
      <Button
        {...b}
        className={cn("wa:justify-self-start", b.className)}
        variant={primary ? "default" : "outline"}
        data-action={action}
        data-primary={primary ? "" : undefined}
        onPress={onPress}
      >
        {label}
      </Button>
    );
  };
  const useOther =
    onUseOther &&
    button("use-other", false, onUseOther, around(t, "download.useOther", "adapter", otherLabel ?? t("download.otherFallback")));

  if (progress) {
    const meta = part("downloadMeta", "wa-chat__download-meta");
    const bar = part("progress", "wa-chat__progress");
    return (
      <div ref={rootRef} {...card} className={cardClass} data-state={status.state}>
        {heading(progress.title)}
        <Progress
          {...bar}
          className={bar.className}
          aria-label={progress.label}
          value={progress.percent}
          valueLabel={progress.formatted}
          indicatorProps={part("progressBar")}
        />
        <p {...meta} className={cn("wa:m-0 wa:text-muted-foreground wa:tabular-nums", meta.className)}>
          {progress.meta}
        </p>
        {button("cancel", false, cancel, t("download.cancel"))}
      </div>
    );
  }
  const text = part("downloadText");
  if (status.state === "error") {
    return (
      <div ref={rootRef} {...card} className={cardClass} data-state="error" role="alert">
        {heading(t("download.failed"))}
        <p {...text} className={cn("wa:m-0", text.className)}>
          {status.error}
        </p>
        <ActionsRow>
          {button("retry", true, start, t("download.retry"))}
          {useOther}
        </ActionsRow>
      </div>
    );
  }
  if (status.state !== "needs-download") return null;
  const size = status.bytes ? t.format.bytes(status.bytes) : undefined;
  const sizeLine = size && title?.includes(size) ? "" : size ? t("download.size", { size }) : t("download.sizeUnknown");
  return (
    <div ref={rootRef} {...card} className={cardClass} data-state="needs-download">
      {heading(title ?? t("download.offer"))}
      <p {...text} className={cn("wa:m-0", text.className)}>
        {/* the same text nodes as 0.4.0 (a node boundary changes how the line is shaped); the size once (UX review
            S9): not again when the heading already says it */}
        {sizeLine}
        {sizeLine ? ` ${privacy ?? t("download.privacy")}` : (privacy ?? t("download.privacy"))}
        {status.note ? ` ${status.note}` : ""}
      </p>
      <ActionsRow>
        {button("start", true, start, t("download.start"))}
        {useOther}
        {dismiss && button("dismiss", false, dismiss, t("download.notNow"))}
      </ActionsRow>
    </div>
  );
}

/** The card's row of buttons. */
function ActionsRow({ children }: { children: ReactNode }) {
  const part = usePart();
  const row = part("downloadActions", "wa-chat__download-actions");
  return (
    <div {...row} className={cn("wa:flex wa:flex-wrap wa:gap-md", row.className)}>
      {children}
    </div>
  );
}
