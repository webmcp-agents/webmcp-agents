import type { Translate } from "../customize/types";

/** What `useWorking` returns: `components.Working`'s props. */
export interface WorkingState {
  /** The status in words, shown beside the spinner and announced (`role="status"`). */
  label: string;
}

/**
 * The working indicator's state: its label. The same words are seen and heard, so the indicator still says something
 * under reduced motion, when the spinner stops turning (UX review M7).
 */
export function useWorking(t: Translate): WorkingState {
  return { label: t("conversation.workingLabel") };
}
