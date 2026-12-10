/**
 * `show_card`: one thing in detail (a product, a booking) with an optional image, facts and up to four actions. With
 * actions the call waits for the person: an action answers `accept` with its id. An action with a safe URL is a link
 * that also answers (an external one opens in a new tab); an unsafe URL is dropped and the action is a plain button.
 */
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { safeUrl } from "../url";
import { AnswerNote, Group, Paragraphs, SafeImage, SafeLink, useUI } from "./shared";

/** One action of `show_card`. */
export interface CardAction {
  /** What the answer carries. */
  id: string;
  label: string;
  /** Where the action goes as well (https or a path on this site; anything else is dropped). */
  url?: string;
  /** The card's main action. Default false. */
  primary?: boolean;
}

/** The input of `show_card`. */
export interface ShowCardInput {
  title: string;
  subtitle?: string;
  body?: string;
  image?: string;
  imageAlt?: string;
  /** Label / value facts, shown as a description list. */
  facts?: { label: string; value: string }[];
  actions?: CardAction[];
}

function ShowCard({ id, input, state, result, answer }: ChatComponentProps<ShowCardInput, string>) {
  const { part } = useUI();
  const open = state === "waiting";
  const actions = input.actions ?? [];
  const chosen = result?.outcome === "accept" && typeof result.value === "string" ? result.value : undefined;
  return (
    <Group callId={id} title={input.title} state={state}>
      <SafeImage url={input.image} alt={input.imageAlt} />
      {input.subtitle && <p {...part("uiSubtitle", "wa-chat__ui-hint")}>{input.subtitle}</p>}
      <Paragraphs text={input.body} />
      {input.facts && input.facts.length > 0 && (
        <dl {...part("uiDetails", "wa-chat__ui-details")}>
          {input.facts.map((fact, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
            <div key={i} {...part("uiDetail", "wa-chat__ui-detail")}>
              <dt {...part("uiTerm")}>{fact.label}</dt>
              <dd {...part("uiValue")}>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {actions.length > 0 && (
        <div {...part("uiActions", "wa-chat__ui-actions")}>
          {actions.map((action) =>
            open && safeUrl(action.url) ? (
              <SafeLink key={action.id} url={action.url} answer={action.id} onClick={() => answer("accept", action.id)}>
                {action.label}
              </SafeLink>
            ) : (
              <button
                key={action.id}
                type="button"
                {...part("uiButton", "wa-chat__button")}
                data-primary={action.primary ? "" : undefined}
                data-answer={action.id}
                disabled={!open}
                aria-pressed={state === "answered" ? chosen === action.id : undefined}
                onClick={() => answer("accept", action.id)}
              >
                {action.label}
              </button>
            ),
          )}
        </div>
      )}
      {actions.length > 0 && <AnswerNote state={state} result={result} answered={actions.find((a) => a.id === chosen)?.label ?? chosen} />}
    </Group>
  );
}

/** Show one item as a card; with actions the person picks one and the call answers `accept` with its id. */
export const showCard = /* @__PURE__ */ defineChatComponent<ShowCardInput, string>({
  id: "show_card",
  description:
    'Show one thing as a card in the chat: a title, optional subtitle, body text, image, label/value facts and up to 4 actions. Without actions it is shown and answered at once. With actions it waits: structuredContent.outcome "accept" with value = the action id the user picked, or "cancel" (they wrote something else instead).',
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      subtitle: { type: "string", maxLength: 200 },
      body: { type: "string", maxLength: 2000 },
      image: { type: "string", maxLength: 2048, description: "An image URL: https or a path on this site." },
      imageAlt: { type: "string", maxLength: 200, description: "What the image shows." },
      facts: {
        type: "array",
        maxItems: 12,
        items: {
          type: "object",
          properties: { label: { type: "string", minLength: 1, maxLength: 80 }, value: { type: "string", maxLength: 300 } },
          required: ["label", "value"],
        },
      },
      actions: {
        type: "array",
        maxItems: 4,
        items: {
          type: "object",
          properties: {
            id: { type: "string", minLength: 1, maxLength: 100 },
            label: { type: "string", minLength: 1, maxLength: 40 },
            url: { type: "string", maxLength: 2048, description: "Also go here: https or a path on this site." },
            primary: { type: "boolean" },
          },
          required: ["id", "label"],
        },
      },
    },
    required: ["title"],
  },
  asks: (input) => (input.actions?.length ?? 0) > 0,
  render: (props) => <ShowCard {...props} />,
});
