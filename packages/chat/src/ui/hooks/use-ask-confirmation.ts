/**
 * `ask_confirmation`'s state and handlers (design D7). The markup is `components/ask-confirmation.tsx`.
 */
import type { ChatComponentProps } from "../types";

/** The input of `ask_confirmation`. */
export interface AskConfirmationInput {
  /** The question, as the person reads it. */
  question: string;
  /** More context under the question. */
  detail?: string;
  /** The yes button's text. Default: the catalog's `ui.confirm` ("Confirm"). */
  confirmLabel?: string;
  /** The no button's text. Default: the catalog's `ui.decline` ("Decline"). */
  declineLabel?: string;
}

/** What `useAskConfirmation` returns to the markup. */
export interface AskConfirmationState {
  /** The buttons are shown: the call waits (usable) or is pending (disabled). Once it ended, the note says how (K1). */
  showButtons: boolean;
  /** The call waits for the person: the buttons are usable. */
  open: boolean;
  /** Yes: answers `accept`. */
  accept(): void;
  /** No: answers `decline`. */
  decline(): void;
}

/**
 * `ask_confirmation`'s logic. After the answer the buttons go and the answer note, which says the choice and takes
 * focus, is what is left (K1: no disabled buttons with `aria-pressed`).
 */
export function useAskConfirmation({ state, answer }: ChatComponentProps<AskConfirmationInput, never>): AskConfirmationState {
  return {
    showButtons: state === "waiting" || state === "pending",
    open: state === "waiting",
    accept: () => answer("accept"),
    decline: () => answer("decline"),
  };
}
