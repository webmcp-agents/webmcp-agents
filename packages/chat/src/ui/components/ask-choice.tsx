/**
 * `ask_choice`: a question with options, one or several, then Submit. Native radios / checkboxes in a fieldset whose
 * legend is the question, so the arrow keys move between options and the group is announced by its question.
 */
import { type FormEvent, useRef, useState } from "react";
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { AnswerNote, domId, useUI } from "./shared";

/** One option of `ask_choice`. */
export interface ChoiceOption {
  /** What the answer carries. */
  id: string;
  /** What the person reads. */
  label: string;
  /** A line under the label. */
  description?: string;
}

/** The input of `ask_choice`. */
export interface AskChoiceInput {
  question: string;
  options: ChoiceOption[];
  /** Several may be picked; the answer lists their ids in the order shown. Default false. */
  multiple?: boolean;
  /** The submit button's text. Default: the catalog's `ui.submit`. */
  submitLabel?: string;
}

/** What `ask_choice` answers with `accept`: the option's id, or the ids in the order shown when `multiple`. */
export type AskChoiceValue = string | string[];

function picked(result: ChatComponentProps["result"]): string[] {
  const value = result?.outcome === "accept" ? result.value : undefined;
  return typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function AskChoice({ id, input, state, result, answer }: ChatComponentProps<AskChoiceInput, AskChoiceValue>) {
  const { t, part } = useUI();
  const open = state === "waiting";
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const fieldset = useRef<HTMLFieldSetElement>(null);
  const shown = open ? chosen : picked(result);
  const legendId = domId(id, "title");
  const errorId = domId(id, "error");

  function toggle(option: string, on: boolean) {
    setError(false);
    setChosen((current) => (input.multiple ? (on ? [...current, option] : current.filter((c) => c !== option)) : [option]));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!open) return;
    // the order shown, not the order clicked
    const ids = input.options.map((o) => o.id).filter((o) => chosen.includes(o));
    if (ids.length === 0) {
      setError(true);
      // to the options, which the error describes: a keyboard or screen-reader user lands where to fix it
      fieldset.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }
    answer("accept", input.multiple ? ids : ids[0]!);
  }

  const labels = input.options.filter((o) => shown.includes(o.id)).map((o) => o.label);
  return (
    <form
      {...part("uiGroup", "wa-chat__ui-group")}
      data-state={state}
      aria-busy={state === "pending" || undefined}
      onSubmit={submit}
      noValidate
    >
      <fieldset
        ref={fieldset}
        {...part("uiOptions", "wa-chat__ui-options")}
        disabled={!open}
        aria-describedby={error ? errorId : undefined}
      >
        <legend {...part("uiTitle", "wa-chat__ui-title")} id={legendId}>
          {input.question}
        </legend>
        {input.options.map((option, i) => {
          const optionId = domId(id, `option-${i}`);
          const hintId = option.description ? `${optionId}-hint` : undefined;
          return (
            <label
              key={optionId}
              {...part("uiOption", "wa-chat__ui-option")}
              htmlFor={optionId}
              data-checked={shown.includes(option.id) || undefined}
            >
              <input
                {...part("uiInput")}
                id={optionId}
                type={input.multiple ? "checkbox" : "radio"}
                name={domId(id, "choice")}
                value={option.id}
                checked={shown.includes(option.id)}
                aria-describedby={[hintId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined}
                aria-invalid={error || undefined}
                onChange={(e) => toggle(option.id, e.currentTarget.checked)}
              />
              <span {...part("uiOptionLabel", "wa-chat__ui-option-label")}>{option.label}</span>
              {option.description && (
                <span {...part("uiOptionHint", "wa-chat__ui-hint")} id={hintId}>
                  {option.description}
                </span>
              )}
            </label>
          );
        })}
      </fieldset>
      {error && (
        // an alert: said at once, even with focus on Submit
        <p {...part("uiError", "wa-chat__ui-error")} id={errorId} role="alert">
          {t("ui.pickOne")}
        </p>
      )}
      {open && (
        <div {...part("uiActions", "wa-chat__ui-actions")}>
          <button type="submit" {...part("uiButton", "wa-chat__button")} data-primary="">
            {input.submitLabel ?? t("ui.submit")}
          </button>
        </div>
      )}
      <AnswerNote state={state} result={result} answered={labels.join(", ")} />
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
