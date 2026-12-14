import { useEffect, useRef, useState } from "react";
import { useChatContext } from "../customize/context";
import type { Translate } from "../customize/types";

/** Options of `useReasoning`: what `MessageList`'s reasoning branch has at hand. */
export interface UseReasoningOptions {
  /** The thoughts so far. */
  text: string;
  /** The model is still thinking (this is the last part of the reply being written). */
  streaming: boolean;
}

/** What `useReasoning` returns: everything the thoughts row draws, and the slot's props (D8). */
export interface ReasoningState {
  /** The thoughts. */
  text: string;
  /** The model is still thinking. */
  streaming: boolean;
  /**
   * How long it thought, in ms, once it stopped: from the moment the row appeared streaming ("Thinking", before the
   * first words when the adapter streams the thought) to the last change of `text`. Undefined while streaming, and
   * for a restored conversation (the duration is stored nowhere).
   */
  durationMs: number | undefined;
  /** There is text to open: the row is a disclosure; before the first words it is a plain "Thinking" line. */
  hasText: boolean;
  /** The row's title: "Thinking", "Thought for 5 seconds", "Thought for a moment", or "Show reasoning" (restored). */
  title: string;
  /** Whether the row is open. Closed by default, streaming or not: a long thought never pushes the reply away. */
  open: boolean;
  /** Opens or closes the row. */
  setOpen(open: boolean): void;
}

/**
 * The thoughts row's title (design D16): thinking while streaming, then how long it took, rounded to whole seconds
 * ("a moment" under one); without a duration (a restored conversation), `reasoning.show` / `reasoning.hide`.
 */
export function reasoningTitle(state: { streaming: boolean; durationMs: number | undefined; open: boolean }, t: Translate): string {
  if (state.streaming) return t("reasoning.thinking");
  if (state.durationMs === undefined) return t(state.open ? "reasoning.hide" : "reasoning.show");
  const seconds = Math.round(state.durationMs / 1000);
  return seconds < 1 ? t("reasoning.thoughtBriefly") : t("reasoning.thoughtFor", { seconds });
}

/**
 * The model's thoughts as a row (design D16): measures how long it thought, from the row's first streaming render to
 * the last change of the text, keeps the row closed until the person opens it, and words its title.
 */
export function useReasoning({ text, streaming }: UseReasoningOptions): ReasoningState {
  const { t } = useChatContext();
  const [open, setOpen] = useState(false);
  const first = useRef<number | undefined>(undefined);
  const last = useRef<number | undefined>(undefined);
  const hasText = !!text.trim();

  // ---------- 1. while streaming: when it started (the empty "Thinking" row counts), and each change of the text ----------
  // biome-ignore lint/correctness/useExhaustiveDependencies: `text` is the trigger: each change of it is a delta to time
  useEffect(() => {
    if (!streaming) return;
    const now = performance.now();
    first.current ??= now;
    last.current = now;
  }, [streaming, text]);

  // ---------- 2. the stream ended: the duration, if it was watched from the start ----------
  // Read in render on purpose: the refs only change while streaming, so the first render after the end already
  // has the duration (no frame titled "Show reasoning" before "Thought for …").
  const durationMs = !streaming && first.current !== undefined && last.current !== undefined ? last.current - first.current : undefined;

  return {
    text,
    streaming,
    durationMs,
    hasText,
    title: reasoningTitle({ streaming, durationMs, open }, t),
    open,
    setOpen,
  };
}
