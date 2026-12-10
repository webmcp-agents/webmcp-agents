/**
 * `ask_form`: a few fields the person fills in the chat. Field types are a closed list (text, number, yes/no, single
 * choice, date, email): no password, and no value is masked, so the person sees everything they send (R-UI-10). A
 * required field left empty shows its error on the field, linked to it, and the call keeps waiting.
 */
import { type FormEvent, useRef, useState } from "react";
import { defineChatComponent } from "../define";
import type { ChatComponentProps, StandardSchemaV1 } from "../types";
import { AnswerNote, domId, Paragraphs, useUI } from "./shared";

/** The field types `ask_form` offers. There is no password type, on purpose. */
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
const formRules: StandardSchemaV1<unknown, AskFormInput> = {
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

type Draft = Record<string, string | boolean>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A field's `default` as its control holds it, or `undefined` when it does not fit the field (R-UI-10): a choice that
 * is not one of the options, a number, date or email the control would show blank or reject, a yes/no other than
 * "true" / "false". A default that does not fit is dropped, so what is sent is always what was shown.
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

/** The draft as the answer's values, or the fields that are wrong (by name: the catalog key of the message). */
function read(
  fields: readonly FormField[],
  draft: Draft,
): { values: AskFormValues; errors: Record<string, "ui.fieldRequired" | "ui.invalidEmail" | "ui.invalidNumber"> } {
  const values: AskFormValues = {};
  const errors: Record<string, "ui.fieldRequired" | "ui.invalidEmail" | "ui.invalidNumber"> = {};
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

function AskForm({ id, input, state, result, answer }: ChatComponentProps<AskFormInput, AskFormValues>) {
  const { t, part } = useUI();
  const open = state === "waiting";
  const [draft, setDraft] = useState<Draft>(() => initial(input.fields));
  const [errors, setErrors] = useState<ReturnType<typeof read>["errors"]>({});
  const form = useRef<HTMLFormElement>(null);
  const titleId = domId(id, "title");
  // answered: what was sent, read back
  const sent = result?.outcome === "accept" ? (result.values as AskFormValues | undefined) : undefined;
  const value = (field: FormField): string | boolean => {
    if (open || !sent) return draft[field.name] ?? "";
    const v = sent[field.name];
    return field.type === "boolean" ? v === true : v === null || v === undefined ? "" : String(v);
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!open) return;
    const { values, errors: found } = read(input.fields, draft);
    setErrors(found);
    const first = input.fields.find((f) => found[f.name]);
    if (first) {
      // the first wrong field, so a keyboard user lands on the error
      form.current?.querySelector<HTMLElement>(`#${CSS.escape(domId(id, `field-${first.name}`))}`)?.focus();
      return;
    }
    answer("accept", values);
  }

  const summary = sent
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

  return (
    <form
      ref={form}
      {...part("uiGroup", "wa-chat__ui-group")}
      data-state={state}
      aria-busy={state === "pending" || undefined}
      aria-labelledby={titleId}
      onSubmit={submit}
      noValidate
    >
      <p {...part("uiTitle", "wa-chat__ui-title")} id={titleId}>
        {input.title}
      </p>
      <Paragraphs text={input.description} />
      <fieldset {...part("uiFields", "wa-chat__ui-fields")} disabled={!open} aria-labelledby={titleId}>
        {input.fields.map((field) => {
          const fieldId = domId(id, `field-${field.name}`);
          const errorId = `${fieldId}-error`;
          const hintId = field.hint ? `${fieldId}-hint` : undefined;
          const error = errors[field.name];
          const describedBy = [hintId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined;
          const common = {
            id: fieldId,
            name: field.name,
            "aria-invalid": error ? true : undefined,
            "aria-describedby": describedBy,
            "aria-required": field.required || undefined,
          };
          const set = (v: string | boolean) => {
            setDraft((d) => ({ ...d, [field.name]: v }));
            if (error) {
              setErrors((e) => {
                const { [field.name]: _fixed, ...rest } = e;
                return rest;
              });
            }
          };
          const v = value(field);
          return (
            <div key={field.name} {...part("uiField", "wa-chat__ui-field")} data-type={field.type} data-invalid={error ? "" : undefined}>
              {field.type === "boolean" ? (
                <label {...part("uiLabel", "wa-chat__ui-check")} htmlFor={fieldId}>
                  <input
                    {...common}
                    {...part("uiInput")}
                    type="checkbox"
                    checked={v === true}
                    onChange={(e) => set(e.currentTarget.checked)}
                  />
                  <span {...part("uiOptionLabel")}>{field.label}</span>
                </label>
              ) : (
                <>
                  <label {...part("uiLabel", "wa-chat__ui-label")} htmlFor={fieldId}>
                    {field.label}
                    {field.required && <span {...part("uiRequired", "wa-chat__ui-required")}>{` (${t("ui.required")})`}</span>}
                  </label>
                  {field.type === "choice" ? (
                    <select
                      {...common}
                      {...part("uiInput", "wa-chat__ui-input")}
                      value={String(v)}
                      onChange={(e) => set(e.currentTarget.value)}
                    >
                      <option {...part("uiSelectOption")} value="">
                        {t("ui.choose")}
                      </option>
                      {(field.options ?? []).map((o) => (
                        <option key={o.id} {...part("uiSelectOption")} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...common}
                      {...part("uiInput", "wa-chat__ui-input")}
                      // a closed list of types: never "password", and nothing masked
                      type={field.type === "number" ? "text" : field.type}
                      inputMode={field.type === "number" ? "decimal" : undefined}
                      autoComplete={field.type === "email" ? "email" : "off"}
                      maxLength={300}
                      value={String(v)}
                      onChange={(e) => set(e.currentTarget.value)}
                    />
                  )}
                </>
              )}
              {field.hint && (
                <p {...part("uiHint", "wa-chat__ui-hint")} id={hintId}>
                  {field.hint}
                </p>
              )}
              {error && (
                <p {...part("uiError", "wa-chat__ui-error")} id={errorId}>
                  {t(error)}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      {open && (
        <div {...part("uiActions", "wa-chat__ui-actions")}>
          <button type="submit" {...part("uiButton", "wa-chat__button")} data-primary="">
            {input.submitLabel ?? t("ui.submit")}
          </button>
          <button type="button" {...part("uiButton", "wa-chat__button")} data-answer="decline" onClick={() => answer("decline")}>
            {t("ui.skip")}
          </button>
        </div>
      )}
      <AnswerNote state={state} result={result} answered={summary} />
    </form>
  );
}

/**
 * Ask the person to fill a few fields in the chat (text, number, yes/no, choice, date, email). Answers `accept` with
 * `values` keyed by field name, `decline` (Not now) or `cancel`.
 */
export const askForm = /* @__PURE__ */ defineChatComponent<AskFormInput, AskFormValues>({
  id: "ask_form",
  description:
    'Ask the user for a few values in the chat and wait for them: a delivery date, a name for an order, how many guests. Field types: text, number, boolean, choice (with options), date (YYYY-MM-DD), email. Never ask for a password, a card number or another secret here. Result: structuredContent.outcome "accept" with values keyed by field name (null when an optional field was left empty), "decline" (they chose not to) or "cancel" (they wrote something else instead).',
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200, description: 'What the form is for, e.g. "Delivery details".' },
      description: { type: "string", maxLength: 1000 },
      fields: {
        type: "array",
        minItems: 1,
        maxItems: 12,
        items: {
          type: "object",
          properties: {
            name: { type: "string", pattern: "[a-zA-Z][a-zA-Z0-9_]{0,63}", description: 'The value\'s key, e.g. "date".' },
            label: { type: "string", minLength: 1, maxLength: 120, description: 'What the user reads, e.g. "Delivery date".' },
            type: { type: "string", enum: FORM_FIELD_TYPES },
            required: { type: "boolean" },
            options: {
              type: "array",
              minItems: 1,
              maxItems: 30,
              items: {
                type: "object",
                properties: {
                  id: { type: "string", minLength: 1, maxLength: 100 },
                  label: { type: "string", minLength: 1, maxLength: 120 },
                },
                required: ["id", "label"],
              },
              description: "The choices of a choice field.",
            },
            hint: { type: "string", maxLength: 300 },
            default: { type: "string", maxLength: 300, description: 'The starting value as text ("true" for a boolean).' },
          },
          required: ["name", "label", "type"],
        },
      },
      submitLabel: { type: "string", minLength: 1, maxLength: 40 },
    },
    required: ["title", "fields"],
  },
  asks: true,
  validate: formRules,
  render: (props) => <AskForm {...props} />,
});
