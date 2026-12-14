/**
 * `show_table`: rows and columns in the conversation, on the chat's `Table` (React Aria): column headers, the first
 * column naming each row, and the title as the table's name (R-UI-11). The table is one tab stop; the arrow keys move
 * through its cells and scroll a wide table inside its own box (K2). Shown and answered at once. The data is
 * `../hooks/use-show-table.ts`.
 */
import { cn } from "../../primitives/cn";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../primitives/table";
import { defineChatComponent } from "../define";
import { type ShowTableInput, useShowTable } from "../hooks/use-show-table";
import type { ChatComponentProps } from "../types";
import { TITLE_CLASS, useUI } from "./shared";

export type { ShowTableInput } from "../hooks/use-show-table";

function ShowTable(props: ChatComponentProps<ShowTableInput, never>) {
  const { input, state } = props;
  const { t, part } = useUI();
  const s = useShowTable(props);
  const box = part("uiTableScroll", "wa-chat__ui-table-scroll");
  const title = part("uiTitle", "wa-chat__ui-title");
  const table = part("uiTable", "wa-chat__ui-table");
  const end = (align?: string) => (align === "end" ? "wa:text-end" : undefined);
  return (
    <div {...box} className={cn("wa:grid wa:min-w-0 wa:gap-xs", box.className)} data-state={state}>
      {input.title && (
        <p {...title} className={cn(TITLE_CLASS, title.className)} id={s.titleId} dir="auto">
          {input.title}
        </p>
      )}
      <Table
        {...table}
        className={cn("wa:tabular-nums", table.className)}
        aria-labelledby={input.title ? s.titleId : undefined}
        aria-label={input.title ? undefined : t("ui.untitled")}
      >
        <TableHeader {...part("uiTableHead")}>
          {input.columns.map((column, c) => {
            const header = part("uiHeader");
            return (
              <TableHead
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
                key={c}
                id={`c${c}`}
                {...header}
                className={cn(end(column.align), header.className)}
                isRowHeader={c === 0}
                data-align={column.align}
                dir="auto"
              >
                {column.label}
              </TableHead>
            );
          })}
        </TableHeader>
        <TableBody {...part("uiTableBody")}>
          {s.rows.map((row, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
            <TableRow key={r} id={`r${r}`} {...part("uiRow")}>
              {row.map((cell, c) => {
                const p = part("uiCell");
                return (
                  <TableCell
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
                    key={c}
                    {...p}
                    className={cn("wa:align-top", end(input.columns[c]?.align), p.className)}
                    data-align={input.columns[c]?.align}
                    dir="auto"
                  >
                    {cell}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Show a table. Answered "shown" at once. */
export const showTable = /* @__PURE__ */ defineChatComponent<ShowTableInput, never>({
  id: "show_table",
  description:
    "Show a table in the chat: columns with labels, rows as lists of cell texts in the columns' order. Use it to compare several things (prices, times, specs). It is shown at once; the result says so.",
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", maxLength: 200, description: "The table's caption." },
      columns: {
        type: "array",
        minItems: 1,
        maxItems: 8,
        items: {
          type: "object",
          properties: {
            label: { type: "string", minLength: 1, maxLength: 60 },
            align: { type: "string", enum: ["start", "end"], description: '"end" for numbers.' },
          },
          required: ["label"],
        },
      },
      rows: {
        type: "array",
        maxItems: 50,
        items: { type: "array", maxItems: 8, items: { type: "string", maxLength: 300 } },
      },
    },
    required: ["columns", "rows"],
  },
  render: (props) => <ShowTable {...props} />,
});
