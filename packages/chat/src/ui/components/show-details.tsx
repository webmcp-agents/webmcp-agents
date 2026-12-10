/**
 * `show_details`: label / value pairs (an order's summary, a booking's facts) as a description list. Shown and
 * answered at once.
 */
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { Group, useUI } from "./shared";

/** The input of `show_details`. */
export interface ShowDetailsInput {
  title?: string;
  items: { label: string; value: string }[];
}

function ShowDetails({ id, input, state }: ChatComponentProps<ShowDetailsInput, never>) {
  const { part } = useUI();
  return (
    <Group callId={id} title={input.title} state={state}>
      <dl {...part("uiDetails", "wa-chat__ui-details")}>
        {input.items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
          <div key={i} {...part("uiDetail", "wa-chat__ui-detail")}>
            <dt {...part("uiTerm")}>{item.label}</dt>
            <dd {...part("uiValue")}>{item.value}</dd>
          </div>
        ))}
      </dl>
    </Group>
  );
}

/** Show label / value pairs. Answered "shown" at once. */
export const showDetails = /* @__PURE__ */ defineChatComponent<ShowDetailsInput, never>({
  id: "show_details",
  description:
    "Show label/value pairs in the chat, e.g. an order summary (Items, Shipping, Total) or a booking's facts. It is shown at once; the result says so.",
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", maxLength: 200 },
      items: {
        type: "array",
        minItems: 1,
        maxItems: 30,
        items: {
          type: "object",
          properties: { label: { type: "string", minLength: 1, maxLength: 80 }, value: { type: "string", maxLength: 500 } },
          required: ["label", "value"],
        },
      },
    },
    required: ["items"],
  },
  render: (props) => <ShowDetails {...props} />,
});
