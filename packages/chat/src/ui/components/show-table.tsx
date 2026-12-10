/**
 * `show_table`: rows and columns in the conversation, as a real table: header cells with `scope="col"` and a caption
 * when a title is given (R-UI-11). Shown and answered at once. Wide tables scroll inside their own box.
 */
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { useUI } from "./shared";

/** The input of `show_table`. */
export interface ShowTableInput {
  title?: string;
  columns: { label: string; align?: "start" | "end" }[];
  /** One list of cell texts per row, in the columns' order. */
  rows: string[][];
}

function ShowTable({ input, state }: ChatComponentProps<ShowTableInput, never>) {
  const { t, part } = useUI();
  return (
    <div {...part("uiTableScroll", "wa-chat__ui-table-scroll")} data-state={state}>
      <table {...part("uiTable", "wa-chat__ui-table")} aria-label={input.title ? undefined : t("ui.untitled")}>
        {input.title && <caption {...part("uiTitle", "wa-chat__ui-title")}>{input.title}</caption>}
        <thead {...part("uiTableHead")}>
          <tr {...part("uiRow")}>
            {input.columns.map((column, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
              <th key={i} {...part("uiHeader")} scope="col" data-align={column.align}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody {...part("uiTableBody")}>
          {input.rows.map((row, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
            <tr key={r} {...part("uiRow")}>
              {input.columns.map((column, c) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
                <td key={c} {...part("uiCell")} data-align={column.align}>
                  {row[c] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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
