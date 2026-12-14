/**
 * `show_table`'s data for its markup (design D7): the rows padded to the columns, and the ids that name the table.
 * The markup is `components/show-table.tsx`.
 */
import type { ChatComponentProps } from "../types";
import { domId } from "./use-shared";

/** The input of `show_table`. */
export interface ShowTableInput {
  title?: string;
  columns: { label: string; align?: "start" | "end" }[];
  /** One list of cell texts per row, in the columns' order. */
  rows: string[][];
}

/** What `useShowTable` returns to the markup. */
export interface ShowTableState {
  /** The title's element id: the table's name when there is a title. */
  titleId: string;
  /** Each row's cells, one per column (a missing cell is empty text). */
  rows: string[][];
}

/** `show_table`'s data: every row has exactly one cell per column, so the grid is never ragged. */
export function useShowTable({ id, input }: ChatComponentProps<ShowTableInput, never>): ShowTableState {
  return {
    titleId: domId(id, "title"),
    rows: input.rows.map((row) => input.columns.map((_, c) => row[c] ?? "")),
  };
}
