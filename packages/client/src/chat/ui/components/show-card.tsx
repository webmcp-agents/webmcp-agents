/**
 * `show_card`: one thing in detail (a product, a booking) with an optional image, facts and up to four actions. With
 * actions the call waits for the person: an action answers `accept` with its id. An action with a safe URL is a link
 * that also answers (an external one opens in a new tab); an unsafe URL is dropped and the action is a plain button.
 * The logic is `../hooks/use-show-card.ts`.
 */
import { Button } from "../../primitives/button";
import { cn } from "../../primitives/cn";
import { defineChatComponent } from "../define";
import { type ShowCardInput, useShowCard } from "../hooks/use-show-card";
import type { ChatComponentProps } from "../types";
import { ACTIONS_CLASS, AnswerNote, Details, Group, HINT_CLASS, Paragraphs, SafeImage, SafeLink, useUI } from "./shared";

export type { CardAction, ShowCardInput } from "../hooks/use-show-card";

function ShowCard(props: ChatComponentProps<ShowCardInput, string>) {
  const { id, input, state, result } = props;
  const { part } = useUI();
  const s = useShowCard(props);
  const subtitle = part("uiSubtitle", "wa-chat__ui-hint");
  const actions = part("uiActions", "wa-chat__ui-actions");
  return (
    <Group callId={id} title={input.title} state={state}>
      <SafeImage url={input.image} alt={input.imageAlt} />
      {input.subtitle && (
        <p {...subtitle} className={cn(HINT_CLASS, subtitle.className)} dir="auto">
          {input.subtitle}
        </p>
      )}
      <Paragraphs text={input.body} />
      {input.facts && input.facts.length > 0 && <Details items={input.facts} />}
      {s.showActions && (
        <div {...actions} className={cn(ACTIONS_CLASS, "wa:items-center", actions.className)}>
          {s.actions.map((action) =>
            s.isLink(action) ? (
              <SafeLink key={action.id} url={action.url} answer={action.id} onClick={() => s.choose(action.id)}>
                {action.label}
              </SafeLink>
            ) : (
              <Button
                key={action.id}
                {...part("uiButton", "wa-chat__button")}
                variant={action.primary ? "default" : "outline"}
                data-answer={action.id}
                isDisabled={!s.open}
                onPress={() => s.choose(action.id)}
              >
                {action.label}
              </Button>
            ),
          )}
        </div>
      )}
      {s.asks && <AnswerNote state={state} result={result} answered={s.answered} />}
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
