/**
 * `defineChatComponent` and `createChatCatalog` (D11): a component is what the model sees (id, description, input
 * schema) plus a renderer. Ids are checked where they are made: a component whose id is not a valid tool name throws
 * from `defineChatComponent`, a catalog that repeats an id throws from `createChatCatalog`, naming it (R-UI-7).
 */
import { checkInput, runStandard } from "./validate";
import type { ChatCatalog, ChatComponent, ChatComponentConfig, ChatInputCheck } from "./types";

/** The tool-name rule of the chat server's request schema. */
const TOOL_NAME = /^[a-zA-Z0-9_.-]{1,128}$/;

/**
 * A component the model can show in the conversation. `id`, `description` and `inputSchema` are offered to the model
 * as a tool; a call is checked against the schema (and `validate`), then rendered with `render`. Throws a `TypeError`
 * when `id` is not a valid tool name or `inputSchema` is not an object schema.
 *
 *   const showSeatMap = defineChatComponent({
 *     id: "show_seat_map",
 *     description: "Show the seat map of a flight and let the person pick a seat. Answers the seat id.",
 *     inputSchema: { type: "object", properties: { flight: { type: "string" } }, required: ["flight"] },
 *     asks: true,
 *     render: ({ input, state, answer }) => <SeatMap flight={input.flight} disabled={state !== "waiting"} onPick={(seat) => answer("accept", seat)} />,
 *   });
 */
export function defineChatComponent<Input = Record<string, unknown>, Value = unknown>(
  config: ChatComponentConfig<Input, Value>,
): ChatComponent<Input, Value> {
  const { id, description, inputSchema, asks = false, validate, render } = config;
  if (typeof id !== "string" || !TOOL_NAME.test(id)) {
    throw new TypeError(`defineChatComponent: "${String(id)}" is not a valid tool name: 1-128 letters, digits, _ . or -.`);
  }
  if (!inputSchema || inputSchema.type !== "object") {
    throw new TypeError(`defineChatComponent: "${id}" needs an object inputSchema ({ type: "object", properties: {…} }).`);
  }
  if (typeof render !== "function") throw new TypeError(`defineChatComponent: "${id}" needs a render function.`);
  const check = (input: unknown): ChatInputCheck<Input> => checkInput<Input>(inputSchema, input ?? {});
  return Object.freeze({
    id,
    description,
    inputSchema,
    asks: (input: Input) => (typeof asks === "function" ? !!asks(input) : asks),
    check,
    parse(input: unknown) {
      const checked = check(input);
      return checked.ok && validate ? runStandard(validate, checked.value) : checked;
    },
    render,
  });
}

/**
 * A catalog for `ui`: the components in the order given. Throws a `TypeError` naming the id when two share one (the
 * model could not tell them apart), or when an entry is not a component.
 *
 *   <AgentChat ui={createChatCatalog([askChoice, showCard, showSeatMap])} />
 *
 * The result keeps each component's own type by position (`ChatCatalog` itself is only "a list of components", which
 * is what `ui` accepts).
 */
export function createChatCatalog<const Components extends ChatCatalog>(components: Components): Readonly<Components> {
  const seen = new Set<string>();
  for (const component of components) {
    if (!component || typeof component.id !== "string" || typeof component.render !== "function") {
      throw new TypeError("createChatCatalog: every entry must come from defineChatComponent.");
    }
    if (seen.has(component.id)) throw new TypeError(`createChatCatalog: two components have the id "${component.id}".`);
    seen.add(component.id);
  }
  // the same components in the same order: the result keeps each one's own type, by position
  return Object.freeze([...components]) as unknown as Readonly<Components>;
}
