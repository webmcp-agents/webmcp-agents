/**
 * `ask_form`: a few fields the person fills in the chat, on the chat's `Field`, `Input`, `Select` and `Checkbox`. A
 * required field left empty shows its error on the field, linked to it (`aria-describedby`, with its hint), focus
 * moves to the first wrong field, and the call keeps waiting. The logic is `../hooks/use-ask-form.ts`.
 */
import { Button } from "../../primitives/button";
import { Checkbox } from "../../primitives/checkbox";
import { cn } from "../../primitives/cn";
import { Field, FieldDescription, FieldError, FieldLabel, FieldSet } from "../../primitives/field";
import { Input } from "../../primitives/input";
import { Label } from "../../primitives/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../primitives/select";
import { defineChatComponent } from "../define";
import {
  type AskFormInput,
  type AskFormValues,
  askFormRules,
  FORM_FIELD_TYPES,
  type FormField,
  type FormFieldState,
  NO_CHOICE,
  useAskForm,
} from "../hooks/use-ask-form";
import type { ChatComponentProps } from "../types";
import { ACTIONS_CLASS, AnswerNote, GROUP_CLASS, HINT_CLASS, Paragraphs, PendingSpinner, TITLE_CLASS, useUI } from "./shared";

export { FORM_FIELD_TYPES, formFieldDefault } from "../hooks/use-ask-form";
export type { AskFormInput, AskFormValues, FormField } from "../hooks/use-ask-form";

/** The label of a field, with the required marker: a `*` on screen; the control itself carries `aria-required` (K7). */
function FieldName({ field, s }: { field: FormField; s: FormFieldState }) {
  const { t, part } = useUI();
  const label = part("uiLabel", "wa-chat__ui-label");
  const required = part("uiRequired", "wa-chat__ui-required");
  const content = (
    <>
      <span dir="auto">{field.label}</span>
      {field.required && (
        <span {...required} className={cn("wa:text-destructive", required.className)} aria-hidden="true" title={t("ui.required")}>
          *
        </span>
      )}
    </>
  );
  // a choice's label is wired to its Select by React Aria's context; the others name their control by id
  return field.type === "choice" ? (
    <Label {...label} className={cn("wa:gap-xxs", label.className)}>
      {content}
    </Label>
  ) : (
    <FieldLabel {...label} className={cn("wa:gap-xxs", label.className)} htmlFor={s.id}>
      {content}
    </FieldLabel>
  );
}

/** A field's control: a text box (text, number, date, email), a select (choice). Yes/no is drawn by `FormRow`. */
function Control({ field, s, open }: { field: FormField; s: FormFieldState; open: boolean }) {
  const { t, part } = useUI();
  const control = part("uiInput", "wa-chat__ui-input");
  const aria = {
    "aria-invalid": s.error ? true : undefined,
    "aria-describedby": s.describedBy,
    "aria-required": field.required || undefined,
  } as const;
  if (field.type === "choice") {
    return (
      <Select
        className="wa:w-full"
        name={field.name}
        selectedKey={typeof s.value === "string" && s.value ? s.value : null}
        onSelectionChange={(key) => s.set(key === null ? "" : String(key))}
        placeholder={t("ui.choose")}
        isDisabled={!open}
        isInvalid={!!s.error}
        isRequired={field.required}
        validationBehavior="aria"
        aria-describedby={s.describedBy}
      >
        <FieldName field={field} s={s} />
        <SelectTrigger {...control}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {!field.required && (
            <SelectItem {...part("uiSelectOption")} id={NO_CHOICE}>
              {t("ui.choose")}
            </SelectItem>
          )}
          {(field.options ?? []).map((o) => (
            <SelectItem key={o.id} {...part("uiSelectOption")} id={o.id} textValue={o.label}>
              <span dir="auto">{o.label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <>
      <FieldName field={field} s={s} />
      <Input
        {...aria}
        {...control}
        id={s.id}
        name={field.name}
        // a closed list of types: never "password", and nothing masked
        type={field.type === "number" ? "text" : field.type}
        inputMode={field.type === "number" ? "decimal" : undefined}
        autoComplete={field.type === "email" ? "email" : "off"}
        maxLength={300}
        dir="auto"
        disabled={!open}
        value={String(s.value)}
        onChange={(e) => s.set(e.currentTarget.value)}
      />
    </>
  );
}

/** One field: its label and control, its hint and its error, all linked. */
function FormRow({ field, s, open }: { field: FormField; s: FormFieldState; open: boolean }) {
  const { t, part } = useUI();
  const row = part("uiField", "wa-chat__ui-field");
  const hint = part("uiHint", "wa-chat__ui-hint");
  const error = part("uiError", "wa-chat__ui-error");
  const check = part("uiLabel", "wa-chat__ui-check");
  return (
    <Field
      {...row}
      className={cn("wa:gap-xs", row.className)}
      data-type={field.type}
      data-field={field.name}
      data-invalid={s.error ? "true" : undefined}
    >
      {field.type === "boolean" ? (
        <Checkbox
          {...check}
          className={cn("wa:min-h-control-md wa:pointer-coarse:min-h-target-coarse", check.className)}
          name={field.name}
          isSelected={s.value === true}
          onChange={(on) => s.set(on)}
          isDisabled={!open}
          aria-describedby={s.describedBy}
        >
          <span {...part("uiOptionLabel")} dir="auto">
            {field.label}
          </span>
        </Checkbox>
      ) : (
        <Control field={field} s={s} open={open} />
      )}
      {field.hint && (
        <FieldDescription {...hint} className={cn(HINT_CLASS, hint.className)} id={s.hintId} dir="auto">
          {field.hint}
        </FieldDescription>
      )}
      {s.error && (
        // not an alert: focus moves to the field, which reads its error with it
        <FieldError {...error} className={cn("wa:m-0 wa:text-xs", error.className)} id={s.errorId} announce={false}>
          {t(s.error)}
        </FieldError>
      )}
    </Field>
  );
}

function AskForm(props: ChatComponentProps<AskFormInput, AskFormValues>) {
  const { input, state, result } = props;
  const { t, part } = useUI();
  const s = useAskForm(props);
  const group = part("uiGroup", "wa-chat__ui-group");
  const title = part("uiTitle", "wa-chat__ui-title");
  const fields = part("uiFields", "wa-chat__ui-fields");
  const actions = part("uiActions", "wa-chat__ui-actions");
  return (
    <form
      ref={s.formRef}
      {...group}
      className={cn(GROUP_CLASS, group.className)}
      data-state={state}
      aria-busy={state === "pending" || undefined}
      aria-labelledby={s.titleId}
      onSubmit={s.submit}
      noValidate
    >
      <p {...title} className={cn(TITLE_CLASS, title.className)} id={s.titleId} dir="auto">
        {input.title}
        <PendingSpinner state={state} />
      </p>
      <Paragraphs text={input.description} />
      <FieldSet {...fields} className={cn("wa:gap-md", fields.className)} disabled={!s.open} aria-labelledby={s.titleId}>
        {input.fields.map((field) => (
          <FormRow key={field.name} field={field} s={s.field(field)} open={s.open} />
        ))}
      </FieldSet>
      {s.open && (
        <div {...actions} className={cn(ACTIONS_CLASS, actions.className)}>
          <Button type="submit" {...part("uiButton", "wa-chat__button")}>
            {input.submitLabel ?? t("ui.submit")}
          </Button>
          <Button {...part("uiButton", "wa-chat__button")} variant="outline" data-answer="decline" onPress={s.skip}>
            {t("ui.skip")}
          </Button>
        </div>
      )}
      <AnswerNote state={state} result={result} answered={s.answered} />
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
  validate: askFormRules,
  render: (props) => <AskForm {...props} />,
});
