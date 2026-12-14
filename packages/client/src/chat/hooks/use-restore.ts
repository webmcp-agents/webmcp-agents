import { type RefObject, useEffect, useRef } from "react";
import type { Translate } from "../customize/types";
import { messageText } from "../session/restore-journal";
import type { AgentMessage } from "@webmcp-agents/core/internal";

/** Short label for a restore control (the user message, cut to fit an accessible name). */
export function stageLabel(message: AgentMessage, t: Translate): string {
  const text = messageText(message).trim();
  if (!text) return t("restore.untitled");
  return text.length > 42 ? `${text.slice(0, 41)}…` : text;
}

/** Options of `useRestore`. */
export interface UseRestoreOptions {
  /** The user message the control sits under. */
  message: AgentMessage;
  /** The confirm step is open. */
  confirming: boolean;
  /** The chat's translate function. */
  t: Translate;
}

/** What `useRestore` returns. */
export interface RestoreState {
  /** Attach to the ask button: focus comes back to it when the confirm step is cancelled. */
  askRef: RefObject<HTMLButtonElement | null>;
  /** Attach to the confirm button: focus moves to it when the confirm step opens. */
  confirmRef: RefObject<HTMLButtonElement | null>;
  /** The ask button's accessible name: "Restore to before: <the message>". */
  askLabel: string;
}

/**
 * The restore control's focus: opening the confirm step moves focus to its confirm button, cancelling it brings focus
 * back to the ask button, so neither press leaves focus on `<body>` when the button pressed goes away (UX review M10).
 * Only a step this control opened moves focus: a step closed because the run started again does not.
 */
export function useRestore({ message, confirming, t }: UseRestoreOptions): RestoreState {
  const askRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const was = useRef(confirming);

  useEffect(() => {
    const opened = confirming && !was.current;
    const closed = !confirming && was.current;
    was.current = confirming;
    if (opened) confirmRef.current?.focus();
    // closed by the person's Cancel (focus was inside the step, now gone with it): back to the ask button
    else if (closed && (document.activeElement === document.body || document.activeElement === null)) askRef.current?.focus();
  }, [confirming]);

  return { askRef, confirmRef, askLabel: t("restore.button", { message: stageLabel(message, t) }) };
}
