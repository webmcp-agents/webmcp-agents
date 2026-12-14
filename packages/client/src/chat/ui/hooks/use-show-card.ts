/**
 * `show_card`'s state and handlers (design D7). The markup is `components/show-card.tsx`.
 */
import type { ChatComponentProps } from "../types";
import { safeUrl } from "../url";

/** One action of `show_card`. */
export interface CardAction {
  /** What the answer carries. */
  id: string;
  label: string;
  /** Where the action goes as well (https or a path on this site; anything else is dropped). */
  url?: string;
  /** The card's main action. Default false. */
  primary?: boolean;
}

/** The input of `show_card`. */
export interface ShowCardInput {
  title: string;
  subtitle?: string;
  body?: string;
  image?: string;
  imageAlt?: string;
  /** Label / value facts, shown as a description list. */
  facts?: { label: string; value: string }[];
  actions?: CardAction[];
}

/** What `useShowCard` returns to the markup. */
export interface ShowCardState {
  /** The card's actions (none: the card only shows). */
  actions: CardAction[];
  /** The actions are shown: the call waits (usable) or is pending (disabled). Once it ended, the note says which. */
  showActions: boolean;
  /** The call waits for the person: the actions are usable. */
  open: boolean;
  /** An action is a link that also answers: the call waits and its URL may be used. */
  isLink(action: CardAction): boolean;
  /** Take an action: answers `accept` with its id. */
  choose(id: string): void;
  /** The card has actions, so it has an answer note. */
  asks: boolean;
  /** The chosen action's label, for the answer note. */
  answered: string | undefined;
}

/**
 * `show_card`'s logic. After the answer the actions go and the answer note, which names the action and takes focus,
 * is left (K1). A pending card's actions are disabled buttons, never links.
 */
export function useShowCard({ input, state, result, answer }: ChatComponentProps<ShowCardInput, string>): ShowCardState {
  const open = state === "waiting";
  const actions = input.actions ?? [];
  const chosen = result?.outcome === "accept" && typeof result.value === "string" ? result.value : undefined;
  return {
    actions,
    showActions: actions.length > 0 && (state === "waiting" || state === "pending"),
    open,
    isLink: (action) => open && !!safeUrl(action.url),
    choose: (id) => answer("accept", id),
    asks: actions.length > 0,
    answered: actions.find((a) => a.id === chosen)?.label ?? chosen,
  };
}
