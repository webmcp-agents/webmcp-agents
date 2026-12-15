import { type RefObject, useEffect, useRef } from "react";
import type { Translate } from "../customize/types";
import type { AdapterStatus } from "@webmcp-agents/core/internal";

/** The download card's statuses. */
export type DownloadStatus = Extract<AdapterStatus, { state: "needs-download" | "downloading" | "loading" | "error" }>;

/** Which of the card's buttons a press leads to (`data-action` on the button). */
export type DownloadAction = "start" | "retry" | "cancel" | "use-other" | "dismiss";

/** Options of `useDownloadCard`. */
export interface UseDownloadCardOptions {
  /** The card's status. */
  status: DownloadStatus;
  /** The size, kept from `needs-download` so progress can show "380 MB of 1.4 GB". */
  bytes?: number;
  /** Start (or retry) the download. */
  onDownload(): void;
  /** Abort the running download. */
  onCancel(): void;
  /** Not now: close the offer (a voice download); focus returns to the control that opened it. Absent: no Not now. */
  onDismiss?: () => void;
  /** The chat's translate function. */
  t: Translate;
}

/** What the progress view shows, worded for the page. */
export interface DownloadProgress {
  /** 0–100, for the bar. */
  percent: number;
  /** The percent in the page's language. */
  formatted: string;
  /** The files are in and the model is starting (nothing left to count). */
  starting: boolean;
  /** Loading a model already on the device, not downloading it. */
  fromDisk: boolean;
  /** The heading. */
  title: string;
  /** The bar's accessible name. */
  label: string;
  /** The line under the bar (percent and bytes, or why there is nothing to count). */
  meta: string;
}

/** What `useDownloadCard` returns. */
export interface DownloadCardState {
  /** Attach to the card's root: the hook moves focus inside it after a press. */
  rootRef: RefObject<HTMLDivElement | null>;
  /** Start (or retry) the download; focus moves to Cancel once the progress shows. */
  start(): void;
  /** Abort the download; focus moves to Download (or Try again) once the offer is back. */
  cancel(): void;
  /** Not now (when the card offers it): close the offer and put focus back on the control that opened it (UX review S9). */
  dismiss?: () => void;
  /** The progress, while downloading or loading; `undefined` otherwise. */
  progress?: DownloadProgress;
}

/** The button a press should leave focus on once the card has changed. */
function focusAfter(action: "start" | "cancel"): DownloadAction[] {
  return action === "start" ? ["cancel"] : ["start", "retry"];
}

/**
 * The download card's logic: its progress worded for the page, and focus kept on the card when a press swaps its
 * buttons (Download → the progress's Cancel, Cancel → the offer's Download), so it never falls to `<body>`
 * (UX review S1). The built-in card and an app's `components.DownloadCard` share `start` and `cancel`.
 */
export function useDownloadCard({ status, bytes, onDownload, onCancel, onDismiss, t }: UseDownloadCardOptions): DownloadCardState {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pending = useRef<DownloadAction[] | null>(null);
  // the control the person pressed to bring the card up (focus is still on it as the card mounts): Not now returns there
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) opener.current = active;
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the card changes state
  useEffect(() => {
    const targets = pending.current;
    const root = rootRef.current;
    if (!targets || !root) return;
    for (const action of targets) {
      const button = root.querySelector<HTMLElement>(`[data-action="${action}"]`);
      if (button) {
        pending.current = null;
        button.focus();
        return;
      }
    }
  }, [status.state]);

  const start = (): void => {
    pending.current = focusAfter("start");
    onDownload();
  };
  const cancel = (): void => {
    pending.current = focusAfter("cancel");
    onCancel();
  };
  const dismiss = onDismiss
    ? (): void => {
        const back = opener.current;
        onDismiss();
        // the card goes; never leave focus on <body> (UX review S1)
        requestAnimationFrame(() => {
          if (back?.isConnected) back.focus();
        });
      }
    : undefined;

  if (status.state !== "downloading" && status.state !== "loading") return { rootRef, start, cancel, dismiss };
  const value = status.state === "downloading" ? status.progress : (status.progress ?? 0);
  const fromDisk = status.state === "loading";
  const percent = Math.round(value * 100);
  const formatted = t.format.percent(value);
  // the files are in; loading them into the GPU (or WASM) can take a while the first time, with nothing to count
  const starting = value >= 1;
  return {
    rootRef,
    start,
    cancel,
    dismiss,
    progress: {
      percent,
      formatted,
      starting,
      fromDisk,
      title: starting ? t("download.starting") : fromDisk ? t("download.loadingTitle") : t("download.title"),
      label: fromDisk ? t("download.loadingLabel") : t("download.label"),
      meta: starting
        ? fromDisk
          ? t("download.alreadyHere")
          : t("download.firstStart")
        : bytes
          ? t("download.progressBytes", { percent, formatted, done: t.format.bytes(bytes * value), total: t.format.bytes(bytes) })
          : t("download.progress", { percent, formatted }),
    },
  };
}
