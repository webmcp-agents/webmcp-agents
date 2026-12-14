/**
 * `ask_choice`: a question with options, one or several, then Submit. A React Aria radio group (one answer) or
 * checkbox group (several) named by the question: a single choice is one tab stop, moved through with the arrow keys
 * (R-UI-11). The logic is `../hooks/use-ask-choice.ts`.
 */
import { Button } from "../../primitives/button";
import { Checkbox, CheckboxGroup } from "../../primitives/checkbox";
import { cn } from "../../primitives/cn";
import { FieldError } from "../../primitives/field";
import { RadioGroup, RadioGroupItem } from "../../primitives/radio-group";
import { defineChatComponent } from "../define";
import { type AskChoiceInput, type AskChoiceState, type AskChoiceValue, useAskChoice } from "../hooks/use-ask-choice";
import type { ChatComponentProps } from "../types";
import { ACTIONS_CLASS, AnswerNote, GROUP_CLASS, HINT_CLASS, PendingSpinner, TITLE_CLASS, useUI } from "./shared";

export type { AskChoiceInput, AskChoiceValue, ChoiceOption } from "../hooks/use-ask-choice";

/** An option row: at least 32 px high, 44 px under a coarse pointer (K6). */
const OPTION_CLASS = "wa:min-h-control-md wa:items-start wa:py-xs wa:pointer-coarse:min-h-target-coarse";

/** The options: the radio items or checkboxes, each a label with an optional hint under it. */
function Options({ input, s }: { input: AskChoiceInput; s: AskChoiceState }) {
  const { part } = useUI();
  const Item = input.multiple ? Checkbox : RadioGroupItem;
  return input.options.map((option, i) => {
    const optionId = s.optionId(i);
    const hintId = option.description ? `${optionId}-hint` : undefined;
    const row = part("uiOption", "wa-chat__ui-option");
    const label = part("uiOptionLabel", "wa-chat__ui-option-label");
    const hint = part("uiOptionHint", "wa-chat__ui-hint");
    return (
      <Item
        key={optionId}
        {...row}
        className={cn(OPTION_CLASS, row.className)}
        id={optionId}
        value={option.id}
        inputRef={i === 0 ? s.firstInput : undefined}
        aria-describedby={[hintId, s.error ? s.errorId : undefined].filter(Boolean).join(" ") || undefined}
        data-checked={s.shown.includes(option.id) || undefined}
      >
        <span className="wa:grid wa:gap-xxs">
          <span {...label} dir="auto">
            {option.label}
          </span>
          {option.description && (
            <span {...hint} className={cn(HINT_CLASS, hint.className)} id={hintId} dir="auto">
              {option.description}
            </span>
          )}
        </span>
      </Item>
    );
  });
}

function AskChoice(props: ChatComponentProps<AskChoiceInput, AskChoiceValue>) {
  const { input, state, result } = props;
  const { t, part } = useUI();
  const s = useAskChoice(props);
  const group = part("uiGroup", "wa-chat__ui-group");
  const options = part("uiOptions", "wa-chat__ui-options");
  const title = part("uiTitle", "wa-chat__ui-title");
  const error = part("uiError", "wa-chat__ui-error");
  const actions = part("uiActions", "wa-chat__ui-actions");
  const shared = {
    ...options,
    className: cn("wa:gap-xs", options.className),
    "aria-labelledby": s.titleId,
    "aria-describedby": s.error ? s.errorId : undefined,
    isDisabled: !s.open,
    isInvalid: s.error,
    // the error is ours (`ui.pickOne`), not the browser's: no native constraint on the inputs
    validationBehavior: "aria" as const,
  };
  const question = (
    <p {...title} className={cn(TITLE_CLASS, title.className)} id={s.titleId} dir="auto">
      {input.question}
      <PendingSpinner state={state} />
    </p>
  );
  return (
    <form
      {...group}
      className={cn(GROUP_CLASS, group.className)}
      data-state={state}
      aria-busy={state === "pending" || undefined}
      onSubmit={s.submit}
      noValidate
    >
      {input.multiple ? (
        <CheckboxGroup {...shared} value={s.shown} onChange={s.pickMany}>
          {question}
          <Options input={input} s={s} />
        </CheckboxGroup>
      ) : (
        <RadioGroup {...shared} value={s.single} onChange={s.pick}>
          {question}
          <Options input={input} s={s} />
        </RadioGroup>
      )}
      {s.error && (
        // an alert: said at once, even with focus on Submit
        <FieldError {...error} className={cn("wa:m-0", error.className)} id={s.errorId}>
          {t("ui.pickOne")}
        </FieldError>
      )}
      {s.open && (
        <div {...actions} className={cn(ACTIONS_CLASS, actions.className)}>
          <Button type="submit" {...part("uiButton", "wa-chat__button")}>
            {input.submitLabel ?? t("ui.submit")}
          </Button>
        </div>
      )}
      <AnswerNote state={state} result={result} answered={s.answered} />
    </form>
  );
}

/** Ask the person to pick one option (or several) in the chat. Answers `accept` with the id (or ids in the order shown). */
export const askChoice = /* @__PURE__ */ defineChatComponent<AskChoiceInput, AskChoiceValue>({
  id: "ask_choice",
  description:
    'Ask the user to pick from options in the chat and wait for the answer: a shipping speed, a size, which of several matches they meant. Set multiple for several picks. Result: structuredContent.outcome "accept" with value = the option id (or the ids, in the order shown, when multiple), or "cancel" when they wrote something else instead (read their message).',
  inputSchema: {
    type: "object",
    properties: {
      question: { type: "string", minLength: 1, maxLength: 300, description: 'The question, e.g. "Which shipping?"' },
      options: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: {
          type: "object",
          properties: {
            id: { type: "string", minLength: 1, maxLength: 100, description: 'What the answer carries, e.g. "express".' },
            label: { type: "string", minLength: 1, maxLength: 120, description: 'What the user reads, e.g. "Express (1 day)".' },
            description: { type: "string", maxLength: 300 },
          },
          required: ["id", "label"],
        },
      },
      multiple: { type: "boolean", description: "Let the user pick several. Default false." },
      submitLabel: { type: "string", minLength: 1, maxLength: 40 },
    },
    required: ["question", "options"],
  },
  asks: true,
  render: (props) => <AskChoice {...props} />,
});
