import { type KeyboardEvent, useId } from "react";

/** Options of `useComposer`: the draft and the run, as `AgentChat` holds them. */
export interface UseComposerOptions {
  /** The draft (controlled, so a restore can put dropped text back). */
  value: string;
  /** Sets the draft. */
  onChange(text: string): void;
  /** Sends the draft. Returns `false` when it was not sent (a restore is under way): the composer keeps the text. */
  onSend(text: string): boolean;
  /** Stops the run. */
  onStop(): void;
  /** A run streams: Send turns into Stop. */
  streaming: boolean;
  /** A catalog component waits for the person while `streaming`: Send stays usable (it answers the question `cancel`). */
  awaitingAnswer?: boolean;
  /** Why the composer is disabled (the adapter is not ready), already in the page's language, or null. */
  unavailable: string | null;
  /** The chat has a voice-mode control. Default false. */
  hasVoice?: boolean;
  /** A voice session runs: the row is the voice control alone. Default false. */
  voiceActive?: boolean;
  /** Runs first in the message box's keydown (Backspace removes the last quote chip); true when it handled the key. */
  onQuoteKeyDown?(e: KeyboardEvent<HTMLTextAreaElement>): boolean;
}

/** What `useComposer` returns: everything the composer's markup reads, and the actions its controls call. */
export interface ComposerState {
  /** The draft. */
  value: string;
  /** Sets the draft (the textarea's change). */
  setValue(text: string): void;
  /**
   * Sends the draft when it may be sent (text, not unavailable, not streaming unless a question waits), then clears
   * it unless `onSend` refused. Prevents the form's default submit when given the event.
   */
  send(event?: { preventDefault(): void }): void;
  /** Stops the run. */
  stop(): void;
  /** The textarea's keydown: Enter sends, Shift+Enter is a newline, nothing while an IME is composing. */
  onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void;
  /** The draft has more than whitespace. */
  hasText: boolean;
  /** A run streams. */
  busy: boolean;
  /** A catalog question waits for the person (only while busy). */
  awaitingAnswer: boolean;
  /** Why the composer is disabled, or null. */
  unavailable: string | null;
  /** Send is enabled. */
  canSend: boolean;
  /** The main button is Stop (a run streams, and no question waits with text to send instead). */
  showStop: boolean;
  /** A voice session runs: hide the textarea, the microphone and Send. */
  talking: boolean;
  /** Show the voice control: a session runs, or the box is empty and nothing streams (talking is the next thing to do). */
  showVoice: boolean;
  /** Show Send / Stop. */
  showAction: boolean;
  /** The id of the "unavailable" hint, for the textarea's `aria-describedby`. */
  hintId: string;
}

/** The parts of a keydown the composer decides on (a React `KeyboardEvent` has them all). */
export interface ComposerKey {
  key: string;
  shiftKey: boolean;
  nativeEvent: { isComposing: boolean };
}

/** Whether a keydown in the message box sends: Enter without Shift, outside an IME composition. */
export function isSendKey(event: ComposerKey): boolean {
  return event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;
}

/**
 * The composer's state and actions: when the draft may be sent, what Enter does, which main button shows (voice,
 * Send or Stop). The built-in `Composer` and an app's `components.Composer` both get it, so a replacement behaves
 * the same (design D7, D8).
 */
export function useComposer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  awaitingAnswer = false,
  unavailable,
  hasVoice = false,
  voiceActive = false,
  onQuoteKeyDown,
}: UseComposerOptions): ComposerState {
  const hintId = useId();
  const hasText = value.trim().length > 0;
  const waiting = streaming && awaitingAnswer;

  function send(event?: { preventDefault(): void }) {
    event?.preventDefault();
    // while a question waits the person may write instead (R-UI-4): the session answers it `cancel`, then sends
    if ((streaming && !awaitingAnswer) || unavailable || !hasText) return;
    if (onSend(value)) onChange("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (onQuoteKeyDown?.(event)) return;
    if (!isSendKey(event)) return;
    // Enter never inserts a newline, even when the draft cannot be sent yet
    event.preventDefault();
    send();
  }

  const talking = voiceActive && hasVoice;
  const showVoice = hasVoice && (talking || (!hasText && !streaming));

  return {
    value,
    setValue: onChange,
    send,
    stop: onStop,
    onKeyDown,
    hasText,
    busy: streaming,
    awaitingAnswer: waiting,
    unavailable,
    canSend: !unavailable && hasText && (!streaming || awaitingAnswer),
    showStop: streaming && !(awaitingAnswer && hasText),
    talking,
    showVoice,
    showAction: !talking && !showVoice,
    hintId,
  };
}
