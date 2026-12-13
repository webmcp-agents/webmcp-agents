/**
 * `show_list`: items in the conversation (products, flights, results). With `selectable` each item is a button the
 * person picks from, and the call waits for the pick; without it, the list is shown and answered at once. The logic
 * is `../hooks/use-show-list.ts`.
 */
import { Icon } from "../../components/icons";
import { Button } from "../../primitives/button";
import { cn } from "../../primitives/cn";
import { defineChatComponent } from "../define";
import { type ListItem, type ShowListInput, useShowList } from "../hooks/use-show-list";
import type { ChatComponentProps } from "../types";
import { AnswerNote, Group, HINT_CLASS, SafeImage, SafeLink, useUI } from "./shared";

export type { ListItem, ShowListInput } from "../hooks/use-show-list";

/** What an item shows: a thumbnail, its title, description and meta line, and a check when it was the pick. */
function ItemBody({ item, chosen }: { item: ListItem; chosen: boolean }) {
  const { part } = useUI();
  const title = part("uiItemTitle", "wa-chat__ui-item-title");
  const text = part("uiItemText", "wa-chat__ui-hint");
  const meta = part("uiItemMeta", "wa-chat__ui-meta");
  return (
    <>
      <SafeImage url={item.image} className="wa:size-button wa:flex-none wa:object-cover" />
      <span {...title} className={cn("wa:font-medium wa:wrap-anywhere", title.className)} dir="auto">
        {item.title}
      </span>
      {item.description && (
        <span {...text} className={cn(HINT_CLASS, text.className)} dir="auto">
          {item.description}
        </span>
      )}
      {item.meta && (
        <span {...meta} className={cn(HINT_CLASS, "wa:ms-auto wa:tabular-nums", meta.className)} dir="auto">
          {item.meta}
        </span>
      )}
      {chosen && <Icon name="check" />}
    </>
  );
}

function ShowList(props: ChatComponentProps<ShowListInput, string>) {
  const { id, input, state, result } = props;
  const { part } = useUI();
  const s = useShowList(props);
  const list = part("uiList", "wa-chat__ui-list");
  return (
    <Group callId={id} title={input.title} state={state}>
      <ul {...list} className={cn("wa:m-0 wa:grid wa:list-none wa:gap-xs wa:p-0", list.className)}>
        {input.items.map((item, i) => {
          const row = part("uiItem", "wa-chat__ui-item");
          const button = part("uiItemButton", "wa-chat__ui-item-button");
          const chosen = s.chosen === item.id;
          const body = <ItemBody item={item} chosen={chosen} />;
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: the model's items are fixed once shown, ids may repeat
              key={i}
              {...row}
              className={cn("wa:flex wa:min-w-0 wa:items-start wa:gap-md wa:data-chosen:text-primary", row.className)}
              data-chosen={chosen || undefined}
            >
              {s.pickable ? (
                <Button
                  {...button}
                  variant="outline"
                  className={cn(
                    "wa:h-auto wa:min-h-control-md wa:w-full wa:items-start wa:justify-start wa:gap-md wa:px-md wa:py-xs wa:text-start wa:font-normal wa:whitespace-normal wa:pointer-coarse:min-h-target-coarse",
                    button.className,
                  )}
                  data-answer={item.id}
                  isDisabled={!s.open}
                  onPress={() => s.pick(item.id)}
                >
                  {body}
                </Button>
              ) : item.url ? (
                <SafeLink url={item.url} className="wa:flex wa:min-w-0 wa:flex-1 wa:items-start wa:gap-md">
                  {body}
                </SafeLink>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      {input.selectable && <AnswerNote state={state} result={result} answered={s.answered} />}
    </Group>
  );
}

/** Show a list of items; with `selectable`, the person picks one and the call answers `accept` with its id. */
export const showList = /* @__PURE__ */ defineChatComponent<ShowListInput, string>({
  id: "show_list",
  description:
    'Show a list of items in the chat (products, flights, results), each with a title and optional description, meta line, link and image. Set selectable to let the user pick one and wait for the pick. Result: "shown" at once, or with selectable structuredContent.outcome "accept" with value = the item id, or "cancel" (they wrote something else instead).',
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
          properties: {
            id: { type: "string", minLength: 1, maxLength: 100 },
            title: { type: "string", minLength: 1, maxLength: 200 },
            description: { type: "string", maxLength: 500 },
            meta: { type: "string", maxLength: 80, description: 'e.g. "$24" or "2h 05m".' },
            url: { type: "string", maxLength: 2048, description: "A link: https or a path on this site." },
            image: { type: "string", maxLength: 2048, description: "A thumbnail URL: https or a path on this site." },
          },
          required: ["id", "title"],
        },
      },
      selectable: { type: "boolean", description: "Let the user pick one item. Default false." },
    },
    required: ["items"],
  },
  asks: (input) => !!input.selectable,
  render: (props) => <ShowList {...props} />,
});
