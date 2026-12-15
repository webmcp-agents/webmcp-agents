/**
 * `ask_confirmation`: a yes / no question in the chat. It answers its own call and nothing else: it is not core's
 * confirm gate, and it never carries `data-web-agents-confirm` / `data-web-agents-decline` (those confirm a parked
 * page tool; this is a question the model asks). The logic is `../hooks/use-ask-confirmation.ts`.
 */
import { Button } from "../../primitives/button";
import { cn } from "../../primitives/cn";
import { defineChatComponent } from "../define";
import { type AskConfirmationInput, useAskConfirmation } from "../hooks/use-ask-confirmation";
import type { ChatComponentProps } from "../types";
import { ACTIONS_CLASS, AnswerNote, Group, Paragraphs, useUI } from "./shared";

export type { AskConfirmationInput } from "../hooks/use-ask-confirmation";

function AskConfirmation(props: ChatComponentProps<AskConfirmationInput, never>) {
  const { id, input, state, result } = props;
  const { t, part } = useUI();
  const s = useAskConfirmation(props);
  const actions = part("uiActions", "wa-chat__ui-actions");
  return (
    <Group callId={id} title={input.question} state={state}>
      <Paragraphs text={input.detail} />
      {s.showButtons && (
        <div {...actions} className={cn(ACTIONS_CLASS, actions.className)}>
          <Button {...part("uiButton", "wa-chat__button")} data-answer="accept" isDisabled={!s.open} onPress={s.accept}>
            {input.confirmLabel ?? t("ui.confirm")}
          </Button>
          <Button {...part("uiButton", "wa-chat__button")} variant="outline" data-answer="decline" isDisabled={!s.open} onPress={s.decline}>
            {input.declineLabel ?? t("ui.decline")}
          </Button>
        </div>
      )}
      <AnswerNote state={state} result={result} />
    </Group>
  );
}

/**
 * Ask the person a yes / no question in the chat. Answers `accept` (yes), `decline` (no) or `cancel` (they moved on).
 */
export const askConfirmation = /* @__PURE__ */ defineChatComponent<AskConfirmationInput, never>({
  id: "ask_confirmation",
  description:
    'Ask the user a yes/no question in the chat and wait for the answer. Use it before an action the user has not asked for in so many words, or to settle a doubt. It does not confirm a page tool that waits for confirmation (the user does that on its card). Result: structuredContent.outcome is "accept" (yes), "decline" (no) or "cancel" (they wrote something else instead: read their message).',
  inputSchema: {
    type: "object",
    properties: {
      question: { type: "string", minLength: 1, maxLength: 300, description: 'The question, e.g. "Remove the mug from your cart?"' },
      detail: { type: "string", maxLength: 1000, description: "More context, shown under the question." },
      confirmLabel: { type: "string", minLength: 1, maxLength: 40, description: 'The yes button, e.g. "Remove it".' },
      declineLabel: { type: "string", minLength: 1, maxLength: 40, description: 'The no button, e.g. "Keep it".' },
    },
    required: ["question"],
  },
  asks: true,
  render: (props) => <AskConfirmation {...props} />,
});
