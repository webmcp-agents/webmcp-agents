/**
 * `ask_form`'s state and handlers (design D7): the draft, each field's error, Submit, and focus on the first wrong
 * field. Field types are a closed list (text, number, yes/no, single choice, date, email): no password, and no value
 * is masked, so the person sees everything they send (R-UI-10). The markup is `components/ask-form.tsx`.
 */
import { type FormEvent, type RefObject, useRef, useState } from "react";
import type { ChatComponentProps, StandardSchemaV1 } from "../types";
import { domId, useUI } from "./use-shared";

/**
 * The field types `ask_form` offers. There is no password type, on purpose.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const FORM_FIELD_TYPES = ["text", "number", "boolean", "choice", "date", "email"] as const;

/** One field of `ask_form`. */
export interface FormField {
  /** The key of its value in the answer. */
  name: string;
  label: string;
  type: (typeof FORM_FIELD_TYPES)[number];
  /** Default false. A yes/no field always has a value. */
  required?: boolean;
  /** The choices of a `choice` field. */
  options?: { id: string; label: string }[];
  /** A hint under the field. */
  hint?: string;
  /** The starting value, as text ("true" for a yes/no field, a number's digits, a date as YYYY-MM-DD). */
  default?: string;
}

/** The input of `ask_form`. */
export interface AskFormInput {
  title: string;
  description?: string;
  fields: FormField[];
  submitLabel?: string;
}

/** What `ask_form` answers with `accept` (as `values`): each field's value by name; an empty optional field is null. */
export type AskFormValues = Record<string, string | number | boolean | null>;

/** Rules the schema subset can't say: a choice field has options, names don't repeat. */
export const askFormRules: StandardSchemaV1<unknown, AskFormInput> = {
  "~standard": {
    version: 1,
    vendor: "webmcp-agents",
    validate(value) {
      const input = value as AskFormInput;
      const names = new Set<string>();
      for (const [i, field] of input.fields.entries()) {
        if (names.has(field.name)) return { issues: [{ message: `two fields are named "${field.name}"`, path: ["fields", i, "name"] }] };
        names.add(field.name);
        if (field.type === "choice" && !field.options?.length) {
          return { issues: [{ message: "a choice field needs options", path: ["fields", i, "options"] }] };
        }
      }
      return { value: input };
    },
  },
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A field's value while the person edits: text for every type but yes/no. */
type Draft = Record<string, string | boolean>;

/** The catalog key of a field's error. */
export type FormFieldError = "ui.fieldRequired" | "ui.invalidEmail" | "ui.invalidNumber";

/**
 * A field's `default` as its control holds it, or `undefined` when it does not fit the field (R-UI-10): a choice that
 * is not one of the options, a number, date or email the control would show blank or reject, a yes/no other than
 * "true" / "false". A default that does not fit is dropped, so what is sent is always what was shown.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function formFieldDefault(field: FormField): string | boolean | undefined {
  const raw = field.default;
  if (raw === undefined || raw === null) return undefined;
  const text = String(raw);
  switch (field.type) {
    case "boolean":
      return text === "true" ? true : text === "false" ? false : undefined;
    case "choice":
      return field.options?.some((o) => o.id === text) ? text : undefined;
    case "number":
      return text.trim() !== "" && Number.isFinite(Number(text)) ? text.trim() : undefined;
    case "date": {
      if (!DATE.test(text)) return undefined;
      const d = new Date(`${text}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text ? text : undefined;
    }
    case "email":
      return EMAIL.test(text.trim()) ? text.trim() : undefined;
    default:
      return text;
  }
}

const initial = (fields: readonly FormField[]): Draft =>
  Object.fromEntries(fields.map((f) => [f.name, formFieldDefault(f) ?? (f.type === "boolean" ? false : "")]));

/** The draft as the answer's values, and the fields that are wrong (by name: the catalog key of the message). */
export function readForm(fields: readonly FormField[], draft: Draft): { values: AskFormValues; errors: Record<string, FormFieldError> } {
  const values: AskFormValues = {};
  const errors: Record<string, FormFieldError> = {};
  for (const field of fields) {
    const raw = draft[field.name];
    if (field.type === "boolean") {
      values[field.name] = raw === true;
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) {
      if (field.required) errors[field.name] = "ui.fieldRequired";
      values[field.name] = null;
      continue;
    }
    if (field.type === "number") {
      const n = Number(text);
      if (!Number.isFinite(n)) errors[field.name] = "ui.invalidNumber";
      values[field.name] = n;
    } else if (field.type === "email" && !EMAIL.test(text)) {
      errors[field.name] = "ui.invalidEmail";
      values[field.name] = text;
    } else values[field.name] = text;
  }
  return { values, errors };
}

/** Ids and wiring of one field, for its markup. */
export interface FormFieldState {
  /** The control's element id (its label's `htmlFor`). */
  id: string;
  /** The hint's element id, when the field has a hint. */
  hintId: string | undefined;
  /** The error's element id. */
  errorId: string;
  /** The error's catalog key, while the field is wrong. */
  error: FormFieldError | undefined;
  /** The ids that describe the control: its hint, then its error. */
  describedBy: string | undefined;
  /** The value shown: the draft while open, what was sent once answered. */
  value: string | boolean;
  /** Change the draft (and clear this field's error). */
  set(value: string | boolean): void;
}

/** What `useAskForm` returns to the markup. */
export interface AskFormState {
  /** The call waits for the person: fields, Submit and Not now are usable. */
  open: boolean;
  /** The title's element id (the form's name). */
  titleId: string;
  /** The `<form>`: the first wrong field is found and focused in it. */
  formRef: RefObject<HTMLFormElement | null>;
  /** One field's ids, value, error and setter. */
  field(field: FormField): FormFieldState;
  /** The form's submit handler: answers `accept` with the values, or marks the wrong fields and focuses the first. */
  submit(e: FormEvent): void;
  /** Not now: answers `decline`. */
  skip(): void;
  /** What was sent, in words, for the answer note ("Name: Ann, Gift: Yes"). */
  answered: string;
}

/** The value a choice field's "none" item carries: picking it clears an optional choice. */
export const NO_CHOICE = "wa-ui-no-choice";

/** `ask_form`'s logic: the draft, errors, Submit, Not now and the answer read back. */
export function useAskForm({ id, input, state, result, answer }: ChatComponentProps<AskFormInput, AskFormValues>): AskFormState {
  const { t } = useUI();
  const open = state === "waiting";
  const [draft, setDraft] = useState<Draft>(() => initial(input.fields));
  const [errors, setErrors] = useState<Record<string, FormFieldError>>({});
  const formRef = useRef<HTMLFormElement>(null);
  // answered: what was sent, read back
  const sent = result?.outcome === "accept" ? (result.values as AskFormValues | undefined) : undefined;

  function value(field: FormField): string | boolean {
    if (open || !sent) return draft[field.name] ?? "";
    const v = sent[field.name];
    return field.type === "boolean" ? v === true : v === null || v === undefined ? "" : String(v);
  }

  function field(f: FormField): FormFieldState {
    const fieldId = domId(id, `field-${f.name}`);
    const hintId = f.hint ? `${fieldId}-hint` : undefined;
    const errorId = `${fieldId}-error`;
    const error = errors[f.name];
    return {
      id: fieldId,
      hintId,
      errorId,
      error,
      describedBy: [hintId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined,
      value: value(f),
      set(v) {
        setDraft((d) => ({ ...d, [f.name]: f.type === "choice" && v === NO_CHOICE ? "" : v }));
        if (error) {
          setErrors((e) => {
            const { [f.name]: _fixed, ...rest } = e;
            return rest;
          });
        }
      },
    };
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!open) return;
    const { values, errors: found } = readForm(input.fields, draft);
    setErrors(found);
    const first = input.fields.find((f) => found[f.name]);
    if (first) {
      // the first wrong field's control (a text box, or a choice's button), so a keyboard user lands on the error
      formRef.current
        ?.querySelector(`[data-field="${CSS.escape(first.name)}"]`)
        ?.querySelector<HTMLElement>('input:not([type="hidden"]):not([tabindex="-1"]), button')
        ?.focus();
      return;
    }
    answer("accept", values);
  }

  const answered = sent
    ? input.fields
        .filter((f) => sent[f.name] !== null && sent[f.name] !== undefined)
        .map((f) => {
          const v = sent[f.name];
          const shown =
            f.type === "boolean"
              ? t(v ? "ui.yes" : "ui.no")
              : f.type === "choice"
                ? (f.options?.find((o) => o.id === v)?.label ?? String(v))
                : String(v);
          return `${f.label}: ${shown}`;
        })
        .join(", ")
    : "";

  return { open, titleId: domId(id, "title"), formRef, field, submit, skip: () => answer("decline"), answered };
}
