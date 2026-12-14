/**
 * `show_list`'s state and handlers (design D7). The markup is `components/show-list.tsx`.
 */
import type { ChatComponentProps } from "../types";

/** One item of `show_list`. */
export interface ListItem {
  /** What a pick answers. */
  id: string;
  title: string;
  description?: string;
  /** A short trailing line: a price, a time. */
  meta?: string;
  /** A link for the title (http, https or a path on this site; anything else is dropped). */
  url?: string;
  /** A thumbnail (same URL rule). */
  image?: string;
}

/** The input of `show_list`. */
export interface ShowListInput {
  title?: string;
  items: ListItem[];
  /** The person picks one item, and the call waits for the pick. Default false. */
  selectable?: boolean;
}

/** What `useShowList` returns to the markup. */
export interface ShowListState {
  /** The items are buttons: the list is selectable and the call waits (usable) or is pending (disabled). */
  pickable: boolean;
  /** The call waits for the person: the buttons are usable. */
  open: boolean;
  /** The id the person picked, once answered. */
  chosen: string | undefined;
  /** Pick an item: answers `accept` with its id. */
  pick(id: string): void;
  /** The picked item's title, for the answer note. */
  answered: string | undefined;
}

/**
 * `show_list`'s logic. Once a selectable list is answered its items are plain rows again, the picked one marked
 * (`data-chosen` and a check), and the answer note says which (K1: no disabled buttons with `aria-pressed`).
 */
export function useShowList({ input, state, result, answer }: ChatComponentProps<ShowListInput, string>): ShowListState {
  const chosen = result?.outcome === "accept" && typeof result.value === "string" ? result.value : undefined;
  return {
    pickable: !!input.selectable && (state === "waiting" || state === "pending"),
    open: state === "waiting",
    chosen,
    pick: (id) => answer("accept", id),
    answered: input.items.find((x) => x.id === chosen)?.title ?? chosen,
  };
}
