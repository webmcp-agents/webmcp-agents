/**
 * What the built-in catalog components share, as logic (design D7): the chat's customization, the element ids derived
 * from a call, and the answer note's text and focus hand-over. The markup that uses them is `components/shared.tsx`.
 */
import { type RefObject, useEffect, useRef } from "react";
import { useChatContext, usePart } from "../../customize/context";
import type { ChatComponentResult, ChatComponentState } from "../types";

/** The chat's translate function and part attributes (English and no overrides outside a chat). */
export function useUI() {
  const ctx = useChatContext();
  return { t: ctx.t, part: usePart(), unstyled: ctx.unstyled };
}

/** An element id derived from the call's id (call ids are tool-call ids: letters, digits, `_` and `-`). */
export const domId = (callId: string, suffix: string): string => `wa-ui-${callId.replace(/[^\w-]/g, "_")}-${suffix}`;

/** Options of {@link useAnswerNote}. */
export interface AnswerNoteOptions {
  /** The call's state. */
  state: ChatComponentState;
  /** How the call was answered, once it was. */
  result?: ChatComponentResult;
  /** The accepted answer in words (an option's label, a form's values). Without it an accepted call reads "confirmed". */
  answered?: string;
}

/** What the answer note renders: its text, its `data-outcome`, and the ref that receives focus. */
export interface AnswerNoteState {
  /** The note's element: focus moves here when the person's answer took away the control they used. */
  ref: RefObject<HTMLParagraphElement | null>;
  /** The note's words; empty while the call waits (the live region exists from the first render, empty). */
  text: string;
  /** `data-outcome`: the result's outcome once answered, else the state (`dismissed`, `waiting`…). */
  outcome: string | undefined;
}

/**
 * The note under a component that says how it ended. When the person answers, the control they used goes away or is
 * disabled, and focus would fall to the page's `<body>`: the note takes it instead (R-UI-11), only when focus was in
 * the component or already lost, so an answer never pulls focus from the composer or the page.
 */
export function useAnswerNote({ state, result, answered }: AnswerNoteOptions): AnswerNoteState {
  const { t } = useUI();
  const ref = useRef<HTMLParagraphElement>(null);
  const before = useRef(state);
  useEffect(() => {
    const was = before.current;
    before.current = state;
    if (state !== "answered" || (was !== "waiting" && was !== "pending")) return;
    const el = ref.current;
    const active = el?.ownerDocument.activeElement;
    const root = el?.closest('[data-wa-part="uiComponent"]') ?? el?.parentElement;
    const lost = !active || active === el?.ownerDocument.body || (active as HTMLButtonElement).disabled === true;
    if (el && (lost || root?.contains(active))) el.focus();
  }, [state]);
  let text = "";
  if (state === "dismissed") text = t("ui.dismissed");
  else if (state === "answered" && result?.spoken) text = t("ui.answered", { answer: result.spoken });
  else if (state === "answered" && result?.outcome === "decline") text = t("ui.declined");
  else if (state === "answered") text = answered ? t("ui.answered", { answer: answered }) : t("ui.confirmed");
  return { ref, text, outcome: state === "answered" ? result?.outcome : state };
}

/** Plain text split into paragraphs at blank lines, empty ones dropped (the chat's `Text` rule: never HTML). */
export function paragraphs(text: string | undefined): string[] {
  if (!text?.trim()) return [];
  return text.split(/\n{2,}/).filter((p) => p.trim());
}
