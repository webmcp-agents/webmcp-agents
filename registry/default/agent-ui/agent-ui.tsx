"use client";
/**
 * The chat's UI catalog (`ask_choice`, `ask_form`, `show_card`…) on shadcn/ui primitives. Pass a catalog to the chat
 * (`useAgentChat({ ui: catalog })`, or the chat block's `ui` prop); for each catalog call `chat.toolPhase(part).ui` is
 * set, and this block renders it: `<AgentUI call={phase.ui} t={chat.t} />`. An app's own component (one it defined
 * with `defineChatComponent`) renders through its own `render`.
 *
 * Everything is text: the model's words are never parsed as markup, a link or an image is used only for an http(s) or
 * same-origin URL (`safeUrl`), and nothing here is a password field. The answer goes back to the model through
 * `call.answer` and nothing else; once answered or dismissed the component stays as a read-only record.
 *
 * The code is yours: restyle or rearrange it like any shadcn component.
 */
import { type ChatUICall, createTranslator, type Translate } from "@webmcp-agents/client/chat";
import {
  type AskChoiceInput,
  type AskConfirmationInput,
  type AskFormInput,
  type AskFormValues,
  type FormField,
  type ShowCardInput,
  type ShowDetailsInput,
  type ShowListInput,
  type ShowNoticeInput,
  type ShowTableInput,
  formFieldDefault,
  safeUrl,
} from "@webmcp-agents/client/ui";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/** English, for a block rendered without the chat's translate function. */
const english = createTranslator();

/** The keys of the catalog's own strings this block reads (`ui.*`). */
type UIKey = Parameters<Translate>[0] & `ui.${string}`;

/** The block's props. */
export interface AgentUIProps {
  /** The catalog call: `useAgentChat().toolPhase(part).ui`. */
  call: ChatUICall;
  /** The chat's translate function (`useAgentChat().t`), so the component reads in the page's language. Default English. */
  t?: Translate;
  /** Extra classes on the block's root. */
  className?: string;
}

/** An element id from the call's id: model-made ids may hold any character, so only `[\w-]` is kept. */
const domId = (callId: string, suffix: string): string => `agent-ui-${callId.replace(/[^\w-]/g, "_")}-${suffix}`;

// ---------- the answers, apart from the markup (the block test calls them) ----------

/**
 * Answer an `ask_choice` with the picked option ids: one id, or for `multiple` the ids in the order shown. Returns the
 * error to show (nothing picked) instead of answering.
 */
export function answerChoice(call: Pick<ChatUICall, "input" | "answer">, picked: readonly string[]): UIKey | undefined {
  const input = call.input as AskChoiceInput;
  const ids = input.options.map((o) => o.id).filter((id) => picked.includes(id));
  if (!ids.length) return "ui.pickOne";
  call.answer("accept", input.multiple ? ids : ids[0]);
  return undefined;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Answer an `ask_form` with the draft's values, typed by field (`number`, `boolean`, `null` for an empty optional
 * field). Returns the errors by field name instead of answering when a value is missing or malformed.
 */
export function answerForm(
  call: Pick<ChatUICall, "input" | "answer">,
  draft: Readonly<Record<string, string | boolean>>,
): Record<string, UIKey> | undefined {
  const values: AskFormValues = {};
  const errors: Record<string, UIKey> = {};
  for (const field of (call.input as AskFormInput).fields) {
    // a model default that does not fit the field is dropped (formFieldDefault): what is sent is what was shown
    const raw = draft[field.name] ?? formFieldDefault(field) ?? (field.type === "boolean" ? false : "");
    if (field.type === "boolean") {
      values[field.name] = raw === true;
      continue;
    }
    const text = String(raw).trim();
    if (!text) {
      if (field.required) errors[field.name] = "ui.fieldRequired";
      values[field.name] = null;
    } else if (field.type === "number") {
      const n = Number(text);
      if (Number.isFinite(n)) values[field.name] = n;
      else errors[field.name] = "ui.invalidNumber";
    } else if (field.type === "email" && !EMAIL.test(text)) {
      errors[field.name] = "ui.invalidEmail";
    } else {
      values[field.name] = text;
    }
  }
  if (Object.keys(errors).length) return errors;
  call.answer("accept", values);
  return undefined;
}

// ---------- shared pieces ----------

/** The line under a component that says how it ended. */
function Outcome({ call, answered, t }: { call: ChatUICall; answered?: string; t: Translate }) {
  // the control the person used goes away or is disabled: the note takes focus, not <body> (only when focus was in
  // the component or already lost, so an answer never pulls it from the composer)
  const note = useRef<HTMLParagraphElement>(null);
  const before = useRef(call.state);
  useEffect(() => {
    const was = before.current;
    before.current = call.state;
    if (call.state !== "answered" || (was !== "waiting" && was !== "pending")) return;
    const el = note.current;
    const active = el?.ownerDocument.activeElement;
    const root = el?.closest('[data-slot="agent-ui"]');
    const lost = !active || active === el?.ownerDocument.body || (active as HTMLButtonElement).disabled === true;
    if (el && (lost || root?.contains(active))) el.focus();
  }, [call.state]);
  const text =
    call.state === "dismissed"
      ? t("ui.dismissed")
      : call.state !== "answered"
        ? ""
        : call.result?.outcome === "decline"
          ? t("ui.declined")
          : answered
            ? t("ui.answered", { answer: answered })
            : t("ui.confirmed");
  return (
    <p ref={note} role="status" tabIndex={-1} data-wa-part="uiStatus" className="text-muted-foreground text-xs outline-none empty:hidden">
      {text}
    </p>
  );
}

/** A link only for an allowed URL; external ones open in a new tab, said to screen readers. */
function SafeLink({ url, t, children, onClick }: { url: unknown; t: Translate; children: ReactNode; onClick?: () => void }) {
  const safe = safeUrl(url);
  if (!safe) return <>{children}</>;
  return (
    <a
      href={safe.href}
      data-wa-part="uiLink"
      className="text-primary underline underline-offset-4"
      onClick={onClick}
      {...(safe.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
      {safe.external && (
        <span data-wa-part="uiHint" className="sr-only">
          {` (${t("ui.opensInNewTab")})`}
        </span>
      )}
    </a>
  );
}

function SafeImage({ url, alt, className }: { url: unknown; alt?: string; className?: string }) {
  const safe = safeUrl(url);
  if (!safe) return null;
  return <img src={safe.href} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" data-wa-part="uiImage" className={className} />;
}

/** The model's text, one paragraph per blank-line-separated block. Never markup. */
function Paragraphs({ text }: { text?: string }) {
  if (!text) return null;
  return text.split(/\n{2,}/).map((p, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the model's text is fixed once shown
    <p key={i} data-wa-part="uiText" className="whitespace-pre-wrap">
      {p}
    </p>
  ));
}

// ---------- the built-in components ----------

function Confirmation({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as AskConfirmationInput;
  const open = call.state === "waiting";
  return (
    <Card size="sm" role="group" aria-label={input.question} aria-busy={call.state === "pending" || undefined} data-wa-part="uiGroup">
      <CardHeader>
        <CardTitle data-wa-part="uiTitle">{input.question}</CardTitle>
      </CardHeader>
      {input.detail && (
        <CardContent>
          <Paragraphs text={input.detail} />
        </CardContent>
      )}
      <CardFooter className="flex-wrap gap-2" data-wa-part="uiActions">
        <Button size="sm" data-answer="accept" disabled={!open} onClick={() => call.answer("accept")} data-wa-part="uiButton">
          {input.confirmLabel ?? t("ui.confirm")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-answer="decline"
          disabled={!open}
          onClick={() => call.answer("decline")}
          data-wa-part="uiButton"
        >
          {input.declineLabel ?? t("ui.decline")}
        </Button>
        <Outcome call={call} t={t} />
      </CardFooter>
    </Card>
  );
}

function Choice({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as AskChoiceInput;
  const open = call.state === "waiting";
  const chosen = call.result?.value;
  const answered = Array.isArray(chosen) ? chosen : typeof chosen === "string" ? [chosen] : [];
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<UIKey>();
  const options = useRef<HTMLFieldSetElement>(null);
  const shown = open ? picked : answered;
  const errorId = domId(call.id, "error");
  const toggle = (id: string, on: boolean) => {
    setError(undefined);
    setPicked((p) => (input.multiple ? (on ? [...p, id] : p.filter((x) => x !== id)) : [id]));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = answerChoice(call, picked);
    setError(found);
    // to the options the error describes
    if (found) options.current?.querySelector<HTMLInputElement>("input")?.focus();
  };
  const labels = input.options.filter((o) => answered.includes(o.id)).map((o) => o.label);
  return (
    <form onSubmit={submit} noValidate aria-busy={call.state === "pending" || undefined} data-wa-part="uiGroup" className="grid gap-3">
      <FieldSet ref={options} disabled={!open} data-wa-part="uiOptions" aria-describedby={error ? errorId : undefined}>
        <FieldLegend data-wa-part="uiTitle">{input.question}</FieldLegend>
        <FieldGroup className="gap-2">
          {input.options.map((option, i) => {
            // by position: an option id is the model's text, maybe with spaces or repeated
            const id = domId(call.id, `option-${i}`);
            return (
              <Field key={id} orientation="horizontal" data-wa-part="uiOption">
                <input
                  id={id}
                  type={input.multiple ? "checkbox" : "radio"}
                  name={domId(call.id, "choice")}
                  aria-describedby={error ? errorId : undefined}
                  value={option.id}
                  checked={shown.includes(option.id)}
                  onChange={(e) => toggle(option.id, e.currentTarget.checked)}
                  className="mt-0.5 size-4 accent-primary"
                  data-wa-part="uiInput"
                />
                <FieldLabel htmlFor={id} className="flex-col items-start gap-0.5" data-wa-part="uiOptionLabel">
                  {option.label}
                  {option.description && <FieldDescription data-wa-part="uiOptionHint">{option.description}</FieldDescription>}
                </FieldLabel>
              </Field>
            );
          })}
        </FieldGroup>
        {error && (
          <FieldError id={errorId} data-wa-part="uiError">
            {t(error)}
          </FieldError>
        )}
      </FieldSet>
      {open && (
        <div data-wa-part="uiActions">
          <Button size="sm" type="submit" data-wa-part="uiButton">
            {input.submitLabel ?? t("ui.submit")}
          </Button>
        </div>
      )}
      <Outcome call={call} answered={labels.join(", ")} t={t} />
    </form>
  );
}

function FormFieldControl({
  field,
  id,
  value,
  error,
  set,
  t,
}: {
  field: FormField;
  id: string;
  value: string | boolean;
  error?: UIKey;
  set: (v: string | boolean) => void;
  t: Translate;
}) {
  const errorId = `${id}-error`;
  const hintId = field.hint ? `${id}-hint` : undefined;
  const common = {
    id,
    name: field.name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [hintId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined,
    "aria-required": field.required || undefined,
    "data-wa-part": "uiInput",
  };
  return (
    <Field data-invalid={error ? true : undefined} data-wa-part="uiField">
      {field.type === "boolean" ? (
        <FieldLabel htmlFor={id} className="gap-2" data-wa-part="uiLabel">
          <input
            {...common}
            type="checkbox"
            checked={value === true}
            onChange={(e) => set(e.currentTarget.checked)}
            className="size-4 accent-primary"
          />
          <span data-wa-part="uiOptionLabel">{field.label}</span>
        </FieldLabel>
      ) : (
        <>
          <FieldLabel htmlFor={id} data-wa-part="uiLabel">
            {field.label}
            {field.required && (
              <span className="text-muted-foreground font-normal" data-wa-part="uiRequired">{` (${t("ui.required")})`}</span>
            )}
          </FieldLabel>
          {field.type === "choice" ? (
            <NativeSelect {...common} value={String(value)} onChange={(e) => set(e.currentTarget.value)}>
              <NativeSelectOption value="" data-wa-part="uiSelectOption">
                {t("ui.choose")}
              </NativeSelectOption>
              {(field.options ?? []).map((o) => (
                <NativeSelectOption key={o.id} value={o.id} data-wa-part="uiSelectOption">
                  {o.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <Input
              {...common}
              // a closed list of types: never "password"
              type={field.type === "email" ? "email" : field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
              inputMode={field.type === "number" ? "decimal" : undefined}
              autoComplete={field.type === "email" ? "email" : "off"}
              value={String(value)}
              onChange={(e) => set(e.currentTarget.value)}
            />
          )}
        </>
      )}
      {field.hint && (
        <FieldDescription id={hintId} data-wa-part="uiHint">
          {field.hint}
        </FieldDescription>
      )}
      {error && (
        <FieldError id={errorId} data-wa-part="uiError">
          {t(error)}
        </FieldError>
      )}
    </Field>
  );
}

function Form({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as AskFormInput;
  const open = call.state === "waiting";
  const sent = call.result?.values as AskFormValues | undefined;
  const [draft, setDraft] = useState<Record<string, string | boolean>>({});
  const [errors, setErrors] = useState<Record<string, UIKey>>({});
  const value = (f: FormField): string | boolean => {
    const v = sent ? sent[f.name] : (draft[f.name] ?? formFieldDefault(f));
    return f.type === "boolean" ? v === true : v === null || v === undefined ? "" : String(v);
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = answerForm(call, draft) ?? {};
    setErrors(found);
    const first = input.fields.find((f) => found[f.name]);
    if (first) e.currentTarget.querySelector<HTMLElement>(`[name="${first.name}"]`)?.focus();
  };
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
    : undefined;
  return (
    <form onSubmit={submit} noValidate aria-busy={call.state === "pending" || undefined} data-wa-part="uiGroup" className="grid gap-3">
      <FieldSet disabled={!open} data-wa-part="uiFields">
        <FieldLegend data-wa-part="uiTitle">{input.title}</FieldLegend>
        {input.description && <FieldDescription data-wa-part="uiText">{input.description}</FieldDescription>}
        <FieldGroup className="gap-3">
          {input.fields.map((field) => (
            <FormFieldControl
              key={field.name}
              field={field}
              id={domId(call.id, `field-${field.name}`)}
              value={value(field)}
              error={errors[field.name]}
              t={t}
              set={(v) => {
                setDraft((d) => ({ ...d, [field.name]: v }));
                setErrors(({ [field.name]: _fixed, ...rest }) => rest);
              }}
            />
          ))}
        </FieldGroup>
      </FieldSet>
      {open && (
        <div className="flex flex-wrap gap-2" data-wa-part="uiActions">
          <Button size="sm" type="submit" data-wa-part="uiButton">
            {input.submitLabel ?? t("ui.submit")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            type="button"
            data-answer="decline"
            onClick={() => call.answer("decline")}
            data-wa-part="uiButton"
          >
            {t("ui.skip")}
          </Button>
        </div>
      )}
      <Outcome call={call} answered={summary} t={t} />
    </form>
  );
}

function List({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as ShowListInput;
  const open = call.state === "waiting";
  const chosen = typeof call.result?.value === "string" ? call.result.value : undefined;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labelled group like the chat's other ui cards (role group, as the Card ones); a <fieldset> would add its UA border and padding
    <section
      role="group"
      aria-label={input.title || t("ui.untitled")}
      aria-busy={call.state === "pending" || undefined}
      data-wa-part="uiGroup"
      className="grid gap-2"
    >
      {input.title && (
        <p className="font-medium" data-wa-part="uiTitle">
          {input.title}
        </p>
      )}
      <ul className="grid gap-1.5" data-wa-part="uiList">
        {input.items.map((item, i) => {
          const body = (
            <>
              <SafeImage url={item.image} className="size-9 shrink-0 rounded-md object-cover" />
              <span className="grid gap-0.5 text-start">
                <span className="font-medium" data-wa-part="uiItemTitle">
                  {input.selectable ? (
                    item.title
                  ) : (
                    <SafeLink url={item.url} t={t}>
                      {item.title}
                    </SafeLink>
                  )}
                </span>
                {item.description && (
                  <span className="text-muted-foreground" data-wa-part="uiItemText">
                    {item.description}
                  </span>
                )}
                {item.meta && (
                  <span className="text-muted-foreground text-xs" data-wa-part="uiItemMeta">
                    {item.meta}
                  </span>
                )}
              </span>
            </>
          );
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the model's items are fixed once shown, ids may repeat
            <li key={i} className="flex gap-2" data-wa-part="uiItem">
              {input.selectable ? (
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start gap-2 py-1.5 font-normal whitespace-normal"
                  data-answer={item.id}
                  disabled={!open}
                  aria-pressed={call.state === "answered" ? chosen === item.id : undefined}
                  onClick={() => call.answer("accept", item.id)}
                  data-wa-part="uiItemButton"
                >
                  {body}
                </Button>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      {input.selectable && <Outcome call={call} answered={input.items.find((x) => x.id === chosen)?.title ?? chosen} t={t} />}
    </section>
  );
}

function Facts({ items }: { items: readonly { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1" data-wa-part="uiDetails">
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the model's rows are fixed once shown
        <div key={i} className="contents" data-wa-part="uiDetail">
          <dt className="text-muted-foreground" data-wa-part="uiTerm">
            {item.label}
          </dt>
          <dd data-wa-part="uiValue">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function CardView({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as ShowCardInput;
  const open = call.state === "waiting";
  const chosen = typeof call.result?.value === "string" ? call.result.value : undefined;
  const actions = input.actions ?? [];
  return (
    <Card size="sm" role="group" aria-label={input.title} aria-busy={call.state === "pending" || undefined} data-wa-part="uiGroup">
      <SafeImage url={input.image} alt={input.imageAlt} className="aspect-video w-full object-cover" />
      <CardHeader>
        <CardTitle data-wa-part="uiTitle">{input.title}</CardTitle>
        {input.subtitle && <CardDescription data-wa-part="uiSubtitle">{input.subtitle}</CardDescription>}
      </CardHeader>
      {(input.body || input.facts?.length) && (
        <CardContent className="grid gap-2">
          <Paragraphs text={input.body} />
          {input.facts?.length ? <Facts items={input.facts} /> : null}
        </CardContent>
      )}
      {actions.length > 0 && (
        <CardFooter className="flex-wrap gap-2" data-wa-part="uiActions">
          {actions.map((action) =>
            // a link only while the call waits: before, following it would answer nothing (the built-in does the same)
            open && safeUrl(action.url) ? (
              <SafeLink key={action.id} url={action.url} t={t} onClick={() => call.answer("accept", action.id)}>
                {action.label}
              </SafeLink>
            ) : (
              <Button
                key={action.id}
                size="sm"
                variant={action.primary ? "default" : "outline"}
                data-answer={action.id}
                disabled={!open}
                aria-pressed={call.state === "answered" ? chosen === action.id : undefined}
                onClick={() => call.answer("accept", action.id)}
                data-wa-part="uiButton"
              >
                {action.label}
              </Button>
            ),
          )}
          <Outcome call={call} answered={actions.find((a) => a.id === chosen)?.label ?? chosen} t={t} />
        </CardFooter>
      )}
    </Card>
  );
}

function TableView({ call }: { call: ChatUICall }) {
  const input = call.input as ShowTableInput;
  return (
    <div data-wa-part="uiTableScroll" className="max-w-full overflow-x-auto">
      <Table data-wa-part="uiTable">
        {input.title && <TableCaption data-wa-part="uiTitle">{input.title}</TableCaption>}
        <TableHeader data-wa-part="uiTableHead">
          <TableRow data-wa-part="uiRow">
            {input.columns.map((column, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns are fixed once shown
              <TableHead key={i} scope="col" className={column.align === "end" ? "text-end" : undefined} data-wa-part="uiHeader">
                {column.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody data-wa-part="uiTableBody">
          {input.rows.map((row, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows are fixed once shown
            <TableRow key={r} data-wa-part="uiRow">
              {input.columns.map((column, c) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: cells are fixed once shown
                <TableCell key={c} className={column.align === "end" ? "text-end" : undefined} data-wa-part="uiCell">
                  {row[c] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Details({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as ShowDetailsInput;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labelled group like the chat's other ui cards (role group, as the Card ones); a <fieldset> would add its UA border and padding
    <section role="group" aria-label={input.title || t("ui.untitled")} data-wa-part="uiGroup" className="grid gap-2">
      {input.title && (
        <p className="font-medium" data-wa-part="uiTitle">
          {input.title}
        </p>
      )}
      <Facts items={input.items} />
    </section>
  );
}

function Notice({ call, t }: { call: ChatUICall; t: Translate }) {
  const input = call.input as ShowNoticeInput;
  const tone = input.tone ?? "info";
  return (
    <Alert variant={tone === "error" ? "destructive" : "default"} data-tone={tone} data-wa-part="uiNotice">
      {input.title && <AlertTitle data-wa-part="uiTitle">{input.title}</AlertTitle>}
      <AlertDescription data-wa-part="uiText">
        <span className="sr-only" data-wa-part="uiHint">{`${t(`ui.tone.${tone}`)}: `}</span>
        {input.text}
      </AlertDescription>
    </Alert>
  );
}

const BUILT_IN: Record<string, (props: { call: ChatUICall; t: Translate }) => ReactNode> = {
  ask_confirmation: Confirmation,
  ask_choice: Choice,
  ask_form: Form,
  show_list: List,
  show_card: CardView,
  show_table: TableView,
  show_details: Details,
  show_notice: Notice,
};

/** One catalog call: a built-in component on shadcn/ui, or an app's own through its `render`. */
export function AgentUI({ call, t = english, className }: AgentUIProps) {
  const View = BUILT_IN[call.component.id];
  return (
    <div className={className} data-slot="agent-ui" data-wa-part="uiComponent" data-component={call.component.id} data-state={call.state}>
      {View ? <View call={call} t={t} /> : call.component.render(call)}
    </div>
  );
}
