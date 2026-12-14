/**
 * `show_details`'s data for its markup (design D7). The markup is `components/show-details.tsx`.
 */
import type { ChatComponentProps } from "../types";

/** The input of `show_details`. */
export interface ShowDetailsInput {
  title?: string;
  items: { label: string; value: string }[];
}

/** What `useShowDetails` returns to the markup. */
export interface ShowDetailsState {
  /** The label / value pairs, as given. */
  items: { label: string; value: string }[];
}

/** `show_details`'s data: the pairs, in order. Nothing to hold: it is shown and answered at once. */
export function useShowDetails({ input }: ChatComponentProps<ShowDetailsInput, never>): ShowDetailsState {
  return { items: input.items };
}
