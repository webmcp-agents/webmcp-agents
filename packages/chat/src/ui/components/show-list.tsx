/**
 * `show_list`: items in the conversation (products, flights, results). With `selectable` each item is a button the
 * person picks from, and the call waits for the pick; without it, the list is shown and answered at once.
 */
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { AnswerNote, Group, SafeImage, SafeLink, useUI } from "./shared";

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

function ShowList({ id, input, state, result, answer }: ChatComponentProps<ShowListInput, string>) {
  const { part } = useUI();
  const open = state === "waiting";
  const chosen = result?.outcome === "accept" && typeof result.value === "string" ? result.value : undefined;
  return (
    <Group callId={id} title={input.title} state={state}>
      <ul {...part("uiList", "wa-chat__ui-list")}>
        {input.items.map((item, i) => {
          const body = (
            <>
              <SafeImage url={item.image} />
              <span {...part("uiItemTitle", "wa-chat__ui-item-title")}>{item.title}</span>
              {item.description && <span {...part("uiItemText", "wa-chat__ui-hint")}>{item.description}</span>}
              {item.meta && <span {...part("uiItemMeta", "wa-chat__ui-meta")}>{item.meta}</span>}
            </>
          );
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the model's items are fixed once shown, ids may repeat
            <li key={i} {...part("uiItem", "wa-chat__ui-item")} data-chosen={chosen === item.id || undefined}>
              {input.selectable ? (
                <button
                  type="button"
                  {...part("uiItemButton", "wa-chat__ui-item-button")}
                  data-answer={item.id}
                  disabled={!open}
                  aria-pressed={state === "answered" ? chosen === item.id : undefined}
                  onClick={() => answer("accept", item.id)}
                >
                  {body}
                </button>
              ) : item.url ? (
                <SafeLink url={item.url}>{body}</SafeLink>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      {input.selectable && (
        <AnswerNote state={state} result={result} answered={input.items.find((x) => x.id === chosen)?.title ?? chosen} />
      )}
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
