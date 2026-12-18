/**
 * The UI catalog's public shapes: a component the model can show in the conversation (`defineChatComponent`), the
 * catalog an app passes as `ui`, and one call of a component as a chat renders it (`ChatUICall`).
 *
 * Type-only: the main entry reads these to type its `ui` prop and its headless call, and never imports a component.
 * The runtime (the checker, the eight built-ins) lives in `@webmcp-agents/client/ui`.
 */
import type { ReactNode } from "react";
import type { askChoice } from "./components/ask-choice";
import type { askConfirmation } from "./components/ask-confirmation";
import type { askForm } from "./components/ask-form";
import type { showCard } from "./components/show-card";
import type { showDetails } from "./components/show-details";
import type { showList } from "./components/show-list";
import type { showNotice } from "./components/show-notice";
import type { showTable } from "./components/show-table";

/**
 * The JSON Schema subset a catalog component's input is written in (D14): objects, strings, numbers, integers,
 * booleans, string enums and arrays of those. It is what the model is offered, and what the chat checks a call
 * against before anything renders.
 */
export type ChatJsonSchema =
  | {
      type: "object";
      properties: Record<string, ChatJsonSchema>;
      /** Keys that must be present. Default: none. */
      required?: readonly string[];
      description?: string;
    }
  | {
      type: "string";
      /** Allowed values. */
      enum?: readonly string[];
      minLength?: number;
      maxLength?: number;
      /** A regular expression the whole value must match (anchored by the checker). */
      pattern?: string;
      description?: string;
    }
  | { type: "number" | "integer"; minimum?: number; maximum?: number; description?: string }
  | { type: "boolean"; description?: string }
  | { type: "array"; items: ChatJsonSchema; minItems?: number; maxItems?: number; description?: string };

/**
 * A Standard Schema validator (https://standardschema.dev): Zod, Valibot, ArkType… expose one as `~standard`. A
 * custom component may pass one beside `inputSchema` for checks the subset can't express; it runs after the subset.
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output };
  };
}

/** What a Standard Schema validator returns. */
export type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: readonly { readonly message: string; readonly path?: readonly (PropertyKey | { key: PropertyKey })[] }[] };

/** A checked input: the value (unknown keys left out), or what is wrong with it, in words the model can act on. */
export type ChatInputCheck<Input> = { ok: true; value: Input } | { ok: false; error: string };

/**
 * How a question ended, as the model reads it in `structuredContent.outcome` (D12; MCP elicitation's three actions):
 * `accept` the person answered (with `value` or `values`), `decline` they said no, `cancel` they moved on without
 * answering (sent a message, pressed Stop). `shown`: a component that asks nothing was shown.
 */
export type ChatAnswerOutcome = "accept" | "decline" | "cancel";

/** What a call's result carries in `structuredContent`. */
export interface ChatComponentResult {
  outcome: ChatAnswerOutcome | "shown";
  /** The answer of `accept`: an option id, an action id, a list of ids. */
  value?: unknown;
  /** The answer of `accept` when it is a record (a form's values, keyed by field name). */
  values?: Record<string, unknown>;
  /** Set when the answer was over 8 KB serialised: the data is cut, the text result says so. */
  truncated?: true;
  /**
   * The person's words, when they answered out loud in voice mode (`outcome` is then `cancel`: no option was picked).
   * The card shows them as the answer.
   */
  spoken?: string;
}

/**
 * Where a call of a component is: `pending` (an asking component the model has called, but whose call is not yet
 * waiting: the step is still streaming, or another call of the step runs first; controls are inert), `waiting` for
 * the person, `answered` (accept or decline), `dismissed` (cancelled: a message sent instead, Stop, a reload
 * mid-question), `shown` (a component that asks nothing).
 */
export type ChatComponentState = "pending" | "waiting" | "answered" | "dismissed" | "shown";

/** Answer the call: `accept` with the person's value, `decline`, or `cancel`. Does nothing unless the call is waiting. */
export type ChatAnswer<Value = unknown> = (outcome: ChatAnswerOutcome, value?: Value) => void;

/** What a component's `render` gets. */
export interface ChatComponentProps<Input = unknown, Value = unknown> {
  /** The call's id (stable: use it for element ids). */
  id: string;
  /** The model's input, checked against the component's schema (keys it does not declare are left out). */
  input: Input;
  /** Where the call is. Controls are interactive only while `waiting` (inert and `aria-busy` while `pending`). */
  state: ChatComponentState;
  /** Once answered or dismissed: the result the model got. */
  result?: ChatComponentResult;
  /**
   * Answer the call. `value` a plain object goes to the model as `values` (a form), anything else as `value`. Only the
   * first answer counts.
   */
  answer: ChatAnswer<Value>;
}

/** What `defineChatComponent` takes. */
export interface ChatComponentConfig<Input = unknown, Value = unknown> {
  /** The tool name the model calls: 1–128 letters, digits, `_`, `.` or `-`. Prefix `ask_` for what waits for the person. */
  id: string;
  /** What the model reads: what it shows, when to use it, what comes back. */
  description: string;
  /** The input, in the catalog's JSON Schema subset (an object at the top). */
  inputSchema: ChatJsonSchema & { type: "object" };
  /**
   * Whether a call waits for the person: `true` (answered through `answer`), `false` (answered "shown" at once), or a
   * function of the checked input (a card asks only when it has actions). Default false.
   */
  asks?: boolean | ((input: Input) => boolean);
  /** Extra checks after the subset (D14): a Standard Schema validator. Default: none. */
  validate?: StandardSchemaV1<unknown, Input>;
  /** Render one call. Never render the model's text as HTML; links only through `safeUrl`. */
  render(props: ChatComponentProps<Input, Value>): ReactNode;
}

/** A component the model can show: what `defineChatComponent` returns, and what `ui` takes a list of. */
export interface ChatComponent<Input = unknown, Value = unknown> {
  readonly id: string;
  readonly description: string;
  readonly inputSchema: ChatJsonSchema & { type: "object" };
  /** Whether a call with this (checked) input waits for the person. */
  asks(input: Input): boolean;
  /** Check an input synchronously against `inputSchema` (what the chat does before it renders). */
  check(input: unknown): ChatInputCheck<Input>;
  /** Check an input fully: `check`, then the `validate` validator when there is one (what a call does). */
  parse(input: unknown): ChatInputCheck<Input> | Promise<ChatInputCheck<Input>>;
  readonly render: (props: ChatComponentProps<Input, Value>) => ReactNode;
}

/**
 * The components an app offers the model, as `ui`: the whole built-in `catalog`, a few of its components
 * (`[askChoice, showCard]`), the app's own, or a mix. Build it with `createChatCatalog` to have repeated ids refused
 * where it is made; the chat refuses them too.
 */
export type ChatCatalog = readonly ChatComponent<any, any>[];

/**
 * The built-in components by name: what `catalog` carries (`catalog.askChoice`), and the names an editor offers
 * inside `ui={{ … }}`.
 */
export interface BuiltInComponents {
  /** `ask_confirmation`: a yes / no question. */
  readonly askConfirmation: typeof askConfirmation;
  /** `ask_choice`: pick one, or several, of a few options. */
  readonly askChoice: typeof askChoice;
  /** `ask_form`: a short form the person fills in. */
  readonly askForm: typeof askForm;
  /** `show_list`: a list of items. */
  readonly showList: typeof showList;
  /** `show_card`: one item with a picture, details and actions. */
  readonly showCard: typeof showCard;
  /** `show_table`: rows and columns. */
  readonly showTable: typeof showTable;
  /** `show_details`: label and value pairs. */
  readonly showDetails: typeof showDetails;
  /** `show_notice`: a short notice (info, success, warning, error). */
  readonly showNotice: typeof showNotice;
}

/**
 * `ui` as an object: components by name. The built-in names are known, so an editor offers them and checks that each
 * holds its own component; any other name takes any component (`{ askChoice, showCard, showSeatMap }`). The names
 * only label the entries: the model sees each component's `id`. Spreading the built-in `catalog` in works too
 * (`{ ...catalog, showSeatMap }`).
 */
export type ChatCatalogMap = { readonly [Name in keyof BuiltInComponents]?: BuiltInComponents[Name] } & {
  readonly [name: string]: ChatComponent<any, any> | undefined;
};

/** What `ui` takes: a list of components (`ChatCatalog`), or an object of them by name (`ChatCatalogMap`). */
export type ChatCatalogInput = ChatCatalog | ChatCatalogMap;

/**
 * One catalog call as a chat renders it (`useAgentChat().toolPhase(part).ui`, `ChatComponents.UIComponent`): the
 * component, the checked input, where it is and how to answer it. A headless chat renders it with its own primitives.
 */
export interface ChatUICall<Input = unknown, Value = unknown> extends ChatComponentProps<Input, Value> {
  /** The component the call shows. */
  component: ChatComponent<Input, Value>;
  /** The tool name (the component's id). */
  name: string;
  /** Whether this call waits for the person (the component's `asks` for this input). */
  asks: boolean;
}
