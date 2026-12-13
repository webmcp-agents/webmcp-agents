/**
 * `show_details`: label / value pairs (an order's summary, a booking's facts) as a description list. Shown and
 * answered at once. The data is `../hooks/use-show-details.ts`.
 */
import { defineChatComponent } from "../define";
import { type ShowDetailsInput, useShowDetails } from "../hooks/use-show-details";
import type { ChatComponentProps } from "../types";
import { Details, Group } from "./shared";

export type { ShowDetailsInput } from "../hooks/use-show-details";

function ShowDetails(props: ChatComponentProps<ShowDetailsInput, never>) {
  const s = useShowDetails(props);
  return (
    <Group callId={props.id} title={props.input.title} state={props.state}>
      <Details items={s.items} />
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
