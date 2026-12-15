/**
 * @webmcp-agents/client/ui: components the model can show in the conversation, and ask the person through (D11).
 * Opt-in: nothing here reaches a page that does not import this entry, and a page ships only the components it
 * imports.
 *
 *   import { AgentChat } from "@webmcp-agents/client/chat";
 *   import { askChoice, showCard } from "@webmcp-agents/client/ui";
 *   <AgentChat ui={[askChoice, showCard]} />          // or ui={catalog}: all eight
 *
 * Each component is offered to the model as a tool (its id, description and input schema). A call is checked against
 * the schema, rendered in the chat, and answered with what the person did: `{ outcome, value | values }` in the
 * result's `structuredContent` (`accept`, `decline`, `cancel`, or `shown` for a component that asks nothing).
 */
import { askChoice } from "./components/ask-choice";
import { askConfirmation } from "./components/ask-confirmation";
import { askForm } from "./components/ask-form";
import { showCard } from "./components/show-card";
import { showDetails } from "./components/show-details";
import { showList } from "./components/show-list";
import { showNotice } from "./components/show-notice";
import { showTable } from "./components/show-table";
import { createChatCatalog } from "./define";
import type { BuiltInComponents, ChatCatalog } from "./types";

export { createChatCatalog, defineChatComponent } from "./define";
export { askChoice, askConfirmation, askForm, showCard, showDetails, showList, showNotice, showTable };
export { FORM_FIELD_TYPES, formFieldDefault } from "./components/ask-form";
export { safeUrl } from "./url";
export type { SafeUrl } from "./url";
export type { AskChoiceInput, AskChoiceValue, ChoiceOption } from "./components/ask-choice";
export type { AskConfirmationInput } from "./components/ask-confirmation";
export type { AskFormInput, AskFormValues, FormField } from "./components/ask-form";
export type { CardAction, ShowCardInput } from "./components/show-card";
export type { ShowDetailsInput } from "./components/show-details";
export type { ListItem, ShowListInput } from "./components/show-list";
export type { ShowNoticeInput } from "./components/show-notice";
export type { ShowTableInput } from "./components/show-table";
export type * from "./types";

/** `catalog`'s type: the eight components in order, each with its own type, and each also under its name. */
export type BuiltInCatalog = readonly [
  typeof askConfirmation,
  typeof askChoice,
  typeof askForm,
  typeof showList,
  typeof showCard,
  typeof showTable,
  typeof showDetails,
  typeof showNotice,
] &
  BuiltInComponents;

/** The list with its members by name on it, frozen like any catalog. */
function named<List extends ChatCatalog>(list: List, members: BuiltInComponents): List & BuiltInComponents {
  return Object.freeze(Object.assign([...list], members)) as unknown as List & BuiltInComponents;
}

/**
 * The eight built-in components, in this order: `ask_confirmation`, `ask_choice`, `ask_form`, `show_list`,
 * `show_card`, `show_table`, `show_details`, `show_notice`. Pass it as `ui` for all eight, spread it with your own
 * (`[...catalog, showSeatMap]`), or take a few by name: `ui={[catalog.askChoice, catalog.showCard]}`. Taking them
 * from `catalog` ships all eight; the named imports (`import { askChoice }`) ship only what you import.
 */
export const catalog: BuiltInCatalog = /* @__PURE__ */ named(
  /* @__PURE__ */ createChatCatalog([askConfirmation, askChoice, askForm, showList, showCard, showTable, showDetails, showNotice]),
  { askConfirmation, askChoice, askForm, showList, showCard, showTable, showDetails, showNotice },
);
