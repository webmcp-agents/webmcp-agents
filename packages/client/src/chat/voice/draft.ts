/**
 * Where dictated text goes (R-STT-2): at the caret, partial text replaced by the phrase's final text, the person's own
 * text around it untouched, and Escape back to what the box held before. Pure, so it is tested without a browser.
 */
import type { TranscriptChunk } from "../voice-types";

/** The box after a change: its value and where the caret goes. */
export interface DraftState {
  value: string;
  caret: number;
}

/** One dictation's edits to the message box. */
export interface DictationDraft {
  /**
   * Apply one chunk to `current` (the box as it is now). A partial chunk replaces the phrase's previous partial text;
   * a final one settles it. When `current` is not what the draft last wrote (the person typed), the draft re-anchors
   * at the caret it had and keeps the person's edit.
   */
  apply(chunk: TranscriptChunk, current: string): DraftState;
  /** What the box held before this dictation (after the person's own edits during it): Escape. */
  restore(current: string): DraftState;
  /** Whether anything was dictated yet. */
  readonly touched: boolean;
}

/** `a` and `b` joined with one space when neither side already has whitespace there. */
const join = (a: string, b: string): string => (!a || !b || /\s$/.test(a) || /^\s/.test(b) ? a + b : `${a} ${b}`);

/**
 * A draft over the box's `value` with the selection `start`…`end` (dictation replaces a selection, as typing does).
 *
 * @example
 * const draft = createDictationDraft("Please ", 7, 7);
 * draft.apply({ text: "check my order", final: true }, "Please ").value; // "Please check my order"
 */
export function createDictationDraft(value: string, start = value.length, end = start): DictationDraft {
  let before = value.slice(0, start);
  let after = value.slice(Math.max(start, end));
  let committed = ""; // settled phrases of this dictation
  let partial = ""; // the phrase being heard
  let written: string | undefined; // what the draft last put in the box
  let touched = false;

  const render = (): DraftState => {
    const inserted = join(committed, partial);
    const head = inserted ? join(before, inserted) : before;
    const tail = inserted && after && !/^[\s.,;:!?،؛؟]/.test(after) && !/\s$/.test(head) ? ` ${after}` : after;
    written = head + tail;
    return { value: written, caret: head.length };
  };

  return {
    apply(chunk, current) {
      if (written !== undefined && current !== written) {
        // the person edited the box mid-dictation: keep their text, go on from the end of what was dictated
        const at = Math.min(current.length, join(before, join(committed, partial)).length);
        before = current.slice(0, at);
        after = current.slice(at);
        committed = partial = "";
      }
      touched = true;
      const text = chunk.text.trim();
      if (chunk.final) {
        committed = join(committed, text);
        partial = "";
      } else {
        partial = text;
      }
      return render();
    },
    restore(current) {
      if (written !== undefined && current !== written) return { value: current, caret: current.length };
      return { value: before + after, caret: before.length };
    },
    get touched() {
      return touched;
    },
  };
}
