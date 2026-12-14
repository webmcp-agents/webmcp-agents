/**
 * `ask_choice`'s state and handlers (design D7): what is picked, the "pick one" error, Submit, and where focus goes
 * when nothing was picked. The markup is `components/ask-choice.tsx`.
 */
import { type FormEvent, type RefObject, useRef, useState } from "react";
import type { ChatComponentProps } from "../types";
import { domId } from "./use-shared";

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

/** The ids an answered call picked (the result read back), in the order the result holds them. */
export function pickedIds(result: ChatComponentProps["result"]): string[] {
  const value = result?.outcome === "accept" ? result.value : undefined;
  return typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** What `useAskChoice` returns to the markup. */
export interface AskChoiceState {
  /** The call waits for the person: the options and Submit are usable. */
  open: boolean;
  /** The ids shown checked: the draft while open, the answer once answered. */
  shown: string[];
  /** The single choice's value for the radio group (`null` when none). */
  single: string | null;
  /** Nothing was picked when Submit was pressed: the error shows and is linked to the options. */
  error: boolean;
  /** The question's element id (the group's name). */
  titleId: string;
  /** The error's element id. */
  errorId: string;
  /** An option's element id (`index` in the order shown). */
  optionId(index: number): string;
  /** The first option's input: focus lands here when Submit finds nothing picked. */
  firstInput: RefObject<HTMLInputElement | null>;
  /** The radio group changed (single choice). */
  pick(id: string): void;
  /** The checkbox group changed (several). */
  pickMany(ids: string[]): void;
  /** The form's submit handler: answers `accept`, or shows the error and moves focus to the options. */
  submit(e: FormEvent): void;
  /** The picked options' labels, for the answer note. */
  answered: string;
}

/** `ask_choice`'s logic: the draft, the error, Submit (the answer lists ids in the order shown, not clicked). */
export function useAskChoice({ id, input, state, result, answer }: ChatComponentProps<AskChoiceInput, AskChoiceValue>): AskChoiceState {
  const open = state === "waiting";
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);
  const shown = open ? chosen : pickedIds(result);

  function pick(option: string) {
    setError(false);
    setChosen([option]);
  }

  function pickMany(ids: string[]) {
    setError(false);
    setChosen(ids);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!open) return;
    // the order shown, not the order clicked
    const ids = input.options.map((o) => o.id).filter((o) => chosen.includes(o));
    if (ids.length === 0) {
      setError(true);
      // to the options, which the error describes: a keyboard or screen-reader user lands where to fix it
      firstInput.current?.focus();
      return;
    }
    answer("accept", input.multiple ? ids : ids[0]!);
  }

  return {
    open,
    shown,
    single: shown[0] ?? null,
    error,
    titleId: domId(id, "title"),
    errorId: domId(id, "error"),
    optionId: (index) => domId(id, `option-${index}`),
    firstInput,
    pick,
    pickMany,
    submit,
    answered: input.options
      .filter((o) => shown.includes(o.id))
      .map((o) => o.label)
      .join(", "),
  };
}
