/**
 * Table: shadcn's aria-nova `table` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Table`, edited for the chat
 * (design D1): `wa:` classes on tokens, selected and hovered rows read the subtle state tokens instead of an opacity.
 * Used only by the `/ui` catalog (`show_table`): never import it from the main entry (design D3, checked by
 * scripts/check-build.mjs). Internal to the package.
 */
import type { ComponentProps } from "react";
import {
  Cell as CellPrimitive,
  type CellProps,
  Column as ColumnPrimitive,
  type ColumnProps,
  Row as RowPrimitive,
  type RowProps,
  TableBody as TableBodyPrimitive,
  type TableBodyProps,
  TableHeader as TableHeaderPrimitive,
  type TableHeaderProps,
  Table as TablePrimitive,
  type TableProps,
} from "react-aria-components";
import { cn } from "./cn";

type WithClass<P> = Omit<P, "className"> & {
  /** Extra classes. */
  className?: string;
};

/** The table, in a box that scrolls sideways when it is wider than the chat. Give it an `aria-label`. */
export function Table({ className, ...props }: WithClass<TableProps>) {
  return (
    <div data-slot="table-container" className="wa:relative wa:w-full wa:overflow-x-auto wa:scroll-fade-x">
      <TablePrimitive data-slot="table" className={cn("wa:w-full wa:caption-bottom wa:border-collapse wa:text-sm", className)} {...props} />
    </div>
  );
}

/** The header row's columns. */
export function TableHeader<T extends object>({ className, ...props }: WithClass<TableHeaderProps<T>>) {
  return <TableHeaderPrimitive data-slot="table-header" className={cn("wa:border-b wa:border-border", className)} {...props} />;
}

/** The rows. `renderEmptyState` for a table with none. */
export function TableBody<T extends object>({ className, ...props }: WithClass<TableBodyProps<T>>) {
  return <TableBodyPrimitive data-slot="table-body" className={cn("wa:data-empty:text-center", className)} {...props} />;
}

/** One row. */
export function TableRow<T extends object>({ className, ...props }: WithClass<RowProps<T>>) {
  return (
    <RowPrimitive
      data-slot="table-row"
      className={cn(
        "wa:border-b wa:border-border wa:transition-colors wa:outline-none wa:last:border-b-0 wa:data-hovered:bg-ghost-hover wa:data-selected:bg-ghost-selected wa:data-focus-visible:focus-ring",
        className,
      )}
      {...props}
    />
  );
}

/** A column header (`isRowHeader` on the column that names each row). */
export function TableHead({ className, ...props }: WithClass<ColumnProps>) {
  return (
    <ColumnPrimitive
      data-slot="table-head"
      className={cn(
        "wa:h-control-lg wa:px-2 wa:text-start wa:align-middle wa:font-medium wa:whitespace-nowrap wa:text-foreground wa:outline-none wa:data-focus-visible:focus-ring",
        className,
      )}
      {...props}
    />
  );
}

/** A cell. */
export function TableCell({ className, ...props }: WithClass<CellProps>) {
  return (
    <CellPrimitive
      data-slot="table-cell"
      className={cn("wa:p-2 wa:align-middle wa:outline-none wa:data-focus-visible:focus-ring", className)}
      {...props}
    />
  );
}

/** The table's caption, under it. */
export function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  return <caption data-slot="table-caption" className={cn("wa:mt-4 wa:text-sm wa:text-muted-foreground", className)} {...props} />;
}
