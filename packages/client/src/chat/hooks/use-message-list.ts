import { type RefObject, type UIEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { delegateAnswer } from "../components/ToolCallCard";
import { canRestoreTo } from "../session/reducer";
import type { AgentMessage } from "@webmcp-agents/core/internal";

const normalize = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Text with nothing to read: only whitespace and punctuation ("...", "…"). */
const isBlank = (text: string): boolean => /^[\s\p{P}]*$/u.test(text);

/** How close to the end, in CSS pixels, still counts as "at the newest message". */
export const NEAR_BOTTOM = 48;

/**
 * The parts to show, in order. A reply that only repeats, word for word, what a sub-agent just answered (already
 * shown in its card) is left out: models relay a delegate's answer even when told not to. Text with nothing to read
 * is dropped, and consecutive text parts become one, so a reply streamed in pieces is one bubble (UX review M11).
 * Thoughts are kept (the built-in row draws them, design D16); an empty reasoning part only while it is the
 * message's last part, where it is the "Thinking" line of a model that has not written its first thought yet.
 */
export function visibleParts(message: AgentMessage): AgentMessage["parts"] {
  const answers = new Set<string>();
  const out: AgentMessage["parts"] = [];
  const last = message.parts.at(-1);
  for (const p of message.parts) {
    if (p.type === "reasoning") {
      if (p.text.trim() || p === last) out.push(p);
      continue;
    }
    if (p.type === "tool") {
      const answer = delegateAnswer(p);
      if (answer) answers.add(answer);
      out.push(p);
      continue;
    }
    if (p.type !== "text") {
      out.push(p);
      continue;
    }
    if (isBlank(p.text) || answers.has(normalize(p.text))) continue;
    const previous = out.at(-1);
    if (previous?.type === "text") out[out.length - 1] = { ...previous, text: `${previous.text.trimEnd()}\n\n${p.text.trimStart()}` };
    else out.push(p);
  }
  return out;
}

/** Options of `useMessageList`. */
export interface UseMessageListOptions {
  /** The conversation. */
  messages: AgentMessage[];
  /** The working indicator shows. */
  thinking: boolean;
  /** A run is under way: no restore control shows until it ends. */
  busy: boolean;
  /** Restores the conversation to before a user message; absent: no restore controls. */
  onRestore?: (messageId: string) => void;
}

/** What `useMessageList` returns. */
export interface MessageListState {
  /** Attach to the scrolling log. */
  logRef: RefObject<HTMLDivElement | null>;
  /** The log's scroll handler: follows the newest message only while the person is at the bottom. */
  onScroll(event: UIEvent<HTMLElement>): void;
  /** Show the jump button: scrolled away and something new arrived, or more than a screen from the end (UX review M6). */
  jumpVisible: boolean;
  /** Something new arrived while the person was scrolled up: the button says "New messages", not "Jump to latest". */
  jumpHasNew: boolean;
  /** Scrolls to the newest message, follows it again, and puts focus on the log (the button goes away; M4). */
  jump(): void;
  /** The ids of the user messages a restore control shows under. */
  restorable: ReadonlySet<string>;
  /** The message whose restore is asking to confirm, or null. */
  confirmingId: string | null;
  /** Opens the confirm step under a message. */
  askRestore(id: string): void;
  /** Confirms: restores the conversation to before that message. */
  confirmRestore(id: string): void;
  /** Closes the confirm step. */
  cancelRestore(): void;
  /** The newest message's id. */
  lastId: string | undefined;
}

/**
 * The message list's logic: stick to the bottom while the person is there (a layout effect, so a new part never paints
 * off-screen first), the jump button when they are not, and the restore controls' confirm step. The scroller is the
 * chat's own: `@shadcn/react`'s message scroller needs React 19, the chat supports 18.
 */
export function useMessageList({ messages, thinking, busy, onRestore }: UseMessageListOptions): MessageListState {
  const logRef = useRef<HTMLDivElement | null>(null);
  const [pinned, setPinned] = useState(true);
  const [behind, setBehind] = useState(false);
  const [far, setFar] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  /**
   * The user messages a restore control shows under (`canRestoreTo`: never before a confirmed action). None while a run
   * is under way: the turn is still changing, and a restore would stop it mid-step.
   */
  const restorable = useMemo(
    () => new Set(onRestore && !busy ? messages.filter((m) => canRestoreTo(messages, m.id)).map((m) => m.id) : []),
    [messages, onRestore, busy],
  );

  // Follow new content only while the person is at the bottom; otherwise offer a way back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every new part or state change
  useLayoutEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (pinned) el.scrollTop = el.scrollHeight;
    else setBehind(true);
  }, [messages, thinking]);

  useEffect(() => {
    if (pinned) setBehind(false);
  }, [pinned]);

  useEffect(() => {
    if (confirmingId && !restorable.has(confirmingId)) setConfirmingId(null);
  }, [confirmingId, restorable]);

  function onScroll(event: UIEvent<HTMLElement>) {
    const el = event.currentTarget;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinned(distance < NEAR_BOTTOM);
    setFar(distance > el.clientHeight);
  }

  function jump() {
    const el = logRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      el.focus({ preventScroll: true });
    }
    setPinned(true);
    setFar(false);
  }

  return {
    logRef,
    onScroll,
    jumpVisible: !pinned && (behind || far),
    jumpHasNew: !pinned && behind,
    jump,
    restorable,
    confirmingId,
    askRestore: (id) => {
      if (restorable.has(id)) setConfirmingId(id);
    },
    confirmRestore: (id) => {
      if (!restorable.has(id)) return;
      setConfirmingId(null);
      onRestore?.(id);
    },
    cancelRestore: () => setConfirmingId(null),
    lastId: messages.at(-1)?.id,
  };
}
