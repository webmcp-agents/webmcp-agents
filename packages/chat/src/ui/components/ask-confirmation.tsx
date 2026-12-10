/**
 * `ask_confirmation`: a yes / no question in the chat. It answers its own call and nothing else: it is not core's
 * confirm gate, and it never carries `data-web-agents-confirm` / `data-web-agents-decline` (those confirm a parked
 * page tool; this is a question the model asks).
 */
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { AnswerNote, Group, Paragraphs, useUI } from "./shared";

/** The input of `ask_confirmation`. */
export interface AskConfirmationInput {
  /** The question, as the person reads it. */
  question: string;
  /** More context under the question. */
  detail?: string;
  /** The yes button's text. Default: the catalog's `ui.confirm` ("Confirm"). */
  confirmLabel?: string;
  /** The no button's text. Default: the catalog's `ui.decline` ("Decline"). */
  declineLabel?: string;
}

function AskConfirmation({ id, input, state, result, answer }: ChatComponentProps<AskConfirmationInput, never>) {
  const { t, part } = useUI();
  const open = state === "waiting";
  return (
    <Group callId={id} title={input.question} state={state}>
      <Paragraphs text={input.detail} />
      <div {...part("uiActions", "wa-chat__ui-actions")}>
        <button
          type="button"
          {...part("uiButton", "wa-chat__button")}
          data-primary=""
          data-answer="accept"
          disabled={!open}
          aria-pressed={state === "answered" ? result?.outcome === "accept" : undefined}
          onClick={() => answer("accept")}
        >
          {input.confirmLabel ?? t("ui.confirm")}
        </button>
        <button
          type="button"
          {...part("uiButton", "wa-chat__button")}
          data-answer="decline"
          disabled={!open}
          aria-pressed={state === "answered" ? result?.outcome === "decline" : undefined}
          onClick={() => answer("decline")}
        >
          {input.declineLabel ?? t("ui.decline")}
        </button>
      </div>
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
