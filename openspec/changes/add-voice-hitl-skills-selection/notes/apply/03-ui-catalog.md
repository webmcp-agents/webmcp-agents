# Group 3: UI catalog — handoff

## 1. Tasks

- 3.1–3.7 done: types, the JSON Schema subset checker + Standard Schema hook (D14), `defineChatComponent`,
  `createChatCatalog`, the eight built-ins, the session wiring (catalog tools on group 1's chat-tool registry), the
  D13 wrap-up (send / Stop while a question waits), `ui` on `<AgentChat>`, `useAgentChat`, `useAgentSession`, restore
  and reload (R-UI-6), the `/ui` entry kept out of `dist/index.js` (`scripts/check-build.mjs`).
- 3.8 done: strings in `en`/`ar`/`es`, `ui*` parts, `components.UIComponent`, CSS in `chat.css` (existing tokens only),
  a sentinel test for the catalog. `generate-partials.mjs` not run (as briefed).
- 3.9 done except the copy into `examples/nextjs/components/web-agents/` and running the registry tests (as briefed):
  `registry/default/agent-ui/agent-ui.tsx`, the `registry.json` item, the chat block renders it, a Node block test.
- 3.10 done: `user.answer`, kit test.
- 3.11 done: guide page, the asking half of `ask-the-person.mdx`, reference pages (one per built-in +
  `define-chat-component.md` + `chat-ui-catalog.md`), rows in `agent-chat.md`, `chat-components.md`, `chat-parts.md`,
  `chat-messages.md`, `testing/user.md`, the `agent-ui` row in `shadcn-chat-blocks.mdx`, `OPTION_TYPES`
  (`ChatComponentConfig`), snippets in `docs/_examples/`. Docs checks not run.
- 3.12 done (not run): ecommerce passes `[askChoice, showCard]`; `examples/ecommerce/e2e/ask-shipping.spec.ts`.
- 3.13 skipped (as briefed).

## 2. Files

Created:
- `packages/chat/src/ui/{index.ts,types.ts,define.ts,validate.ts,url.ts}`,
  `packages/chat/src/ui/components/{shared.tsx,ask-confirmation.tsx,ask-choice.tsx,ask-form.tsx,show-list.tsx,show-card.tsx,show-table.tsx,show-details.tsx,show-notice.tsx}`
- `packages/chat/src/session/chat-ui.ts`, `packages/chat/src/components/UICall.tsx`
- `packages/chat/test/{ui-define.test.ts,ui-server.test.ts,ui-catalog.browser.test.tsx,ui-strings.browser.test.tsx}`
- `packages/testing/test/answer.browser.test.tsx`
- `registry/default/agent-ui/agent-ui.tsx`, `registry/test/agent-ui.test.ts`
- `docs/more/chat-ui-components.mdx`; `docs/reference/chat/{define-chat-component,chat-ui-catalog,ask-confirmation,ask-choice,ask-form,show-list,show-card,show-table,show-details,show-notice}.md`
- `docs/_examples/chat/{ui-catalog,ui-subset,ui-custom}.tsx`, `docs/_examples/testing/ask-in-chat.browser.test.tsx`
- `examples/ecommerce/e2e/ask-shipping.spec.ts`

Changed (targeted edits):
- chat: `src/session/run-agent.ts` (`wrapUp`), `src/session/use-agent-session.ts`, `src/session/use-agent-chat.ts`,
  `src/components/{AgentChat,Composer,ToolCallCard}.tsx`, `src/customize/{context.tsx,types.ts,en.ts,parts.ts}`,
  `src/locales/{ar,es}.ts`, `src/chat.css` (appended block), `src/index.ts` (type exports), `package.json` (`./ui`),
  `tsdown.config.ts` (entry `ui`), `scripts/check-build.mjs`, `test/no-hardcoded-strings.browser.test.tsx` (its
  "every part rendered" check skips `ui*`, covered by `ui-strings`).
- testing: `src/fake-user.ts` (`answer`), `src/test.ts` (doc line).
- registry: `default/agent-chat/agent-chat.tsx` (`ui` prop, renders `AgentUI`, composer not busy while a question
  waits), `registry.json`, `tsconfig.json` (paths for `agent-ui` and `@webmcp-agents/chat/ui`), `vitest.config.ts`
  (aliases + source condition so a Node test can import a block), `test/blocks-i18n.test.ts` (BLOCKS += agent-ui),
  `test/registry.test.ts` (SHADCN_ITEMS += card, field, input, native-select, table, alert).
- docs: `more/meta.ts`, `more/ask-the-person.mdx`, `more/shadcn-chat-blocks.mdx`, `reference/chat/{agent-chat,chat-components,chat-parts,chat-messages,use-agent-chat,use-agent-session,README}.md`
  (follow-up turn: `ui` option, `awaitingAnswer`, `uiCall`, `toolPhase().ui`, soft `stop()`, the `/ui` entry-point row),
  `reference/testing/user.md`; `apps/docs/scripts/check-docs.mjs` (OPTION_TYPES); `knip.json` (chat entry `src/ui/index.ts`).
- ecommerce: `src/root.tsx` (`ui={CHAT_UI}`), `src/webmcp-agents/agents.ts` (shopper asks sizes with `ask_choice`).

## 3. Public surface (exact)

Entry `@webmcp-agents/chat/ui` (tsdown entry `ui` → `dist/ui.js`); the types are also re-exported (type-only) from
`@webmcp-agents/chat`.

```ts
function defineChatComponent<Input = Record<string, unknown>, Value = unknown>(
  config: ChatComponentConfig<Input, Value>,
): ChatComponent<Input, Value>;
// throws TypeError: invalid id (TOOL_NAME 1–128 [A-Za-z0-9_.-]), schema top not an object, render missing

function createChatCatalog(components: readonly ChatComponent<any, any>[]): ChatCatalog;
// throws on a repeated id: `createChatCatalog: two components have the id "<id>".`

const catalog: ChatCatalog; // all eight, in the order below
const FORM_FIELD_TYPES: readonly ["text", "number", "boolean", "choice", "date", "email"];
function safeUrl(raw: unknown): SafeUrl | undefined; // http(s) only, no credentials; same origin → path
interface SafeUrl { href: string; external: boolean }

interface ChatComponentConfig<Input, Value> {
  id: string; description: string; inputSchema: ChatJsonSchema & { type: "object" };
  asks?: boolean | ((input: Input) => boolean);      // default false
  validate?: StandardSchemaV1<unknown, Input>;        // D14
  render(props: ChatComponentProps<Input, Value>): ReactNode;
}
interface ChatComponent<Input, Value> {
  readonly id; readonly description; readonly inputSchema;
  asks(input: Input): boolean;
  check(input: unknown): ChatInputCheck<Input>;                      // sync, schema subset only
  parse(input: unknown): ChatInputCheck<Input> | Promise<ChatInputCheck<Input>>; // check + validate
  readonly render: (props: ChatComponentProps<Input, Value>) => ReactNode;
}
type ChatCatalog = readonly ChatComponent<any, any>[];
type ChatInputCheck<I> = { ok: true; value: I } | { ok: false; error: string };
type ChatAnswerOutcome = "accept" | "decline" | "cancel";
type ChatComponentState = "waiting" | "answered" | "dismissed" | "shown";
type ChatAnswer<V = unknown> = (outcome: ChatAnswerOutcome, value?: V) => void;
interface ChatComponentResult { outcome: ChatAnswerOutcome | "shown"; value?: unknown; values?: Record<string, unknown>; truncated?: true }
interface ChatComponentProps<I, V> { id: string; input: I; state: ChatComponentState; result?: ChatComponentResult; answer: ChatAnswer<V> }
interface ChatUICall<I, V> extends ChatComponentProps<I, V> { component: ChatComponent<I, V>; name: string; asks: boolean }
// also exported: ChatJsonSchema, StandardSchemaV1, StandardSchemaResult, and the input types below
```

The eight built-ins (export → tool id; input; result in `structuredContent`):

| Export | Tool | Input (required **bold**) | Result |
|---|---|---|---|
| `askConfirmation` | `ask_confirmation` | **question** (1–300), detail (≤1000), confirmLabel, declineLabel (1–40) | `{outcome:"accept"}` / `{outcome:"decline"}` / `{outcome:"cancel"}` |
| `askChoice` | `ask_choice` | **question** (1–300), **options** `{id,label,description?}[]` 1–20, multiple?, submitLabel? | accept `value: string` (or `string[]` in shown order when `multiple`); cancel |
| `askForm` | `ask_form` | **title** (1–200), description?, **fields** `{name /[a-zA-Z][a-zA-Z0-9_]{0,63}/, label, type ∈ FORM_FIELD_TYPES, required?, options? (1–30, required for choice), hint?, default? (string)}[]` 1–12 (unique names), submitLabel? | accept `values: Record<name, string\|number\|boolean\|null>`; decline (Not now); cancel |
| `showList` | `show_list` | title?, **items** `{id,title,description?,meta?,url?,image?}[]` 1–30, selectable? | `{outcome:"shown"}`; with selectable: accept `value: itemId`, cancel |
| `showCard` | `show_card` | **title**, subtitle?, body?, image?, imageAlt?, facts? `{label,value}[]` ≤12, actions? `{id,label,url?,primary?}[]` ≤4 | shown; with actions: accept `value: actionId`, cancel |
| `showTable` | `show_table` | title?, **columns** `{label, align?: "start"\|"end"}[]` 1–8, **rows** `string[][]` ≤50×8 | shown |
| `showDetails` | `show_details` | title?, **items** `{label,value}[]` 1–30 | shown |
| `showNotice` | `show_notice` | **text** (1–1000), title?, tone? `info\|success\|warning\|error` | shown |

Input types exported: `AskConfirmationInput`, `AskChoiceInput`, `AskChoiceValue`, `ChoiceOption`, `AskFormInput`,
`AskFormValues`, `FormField`, `ShowListInput`, `ListItem`, `ShowCardInput`, `CardAction`, `ShowTableInput`,
`ShowDetailsInput`, `ShowNoticeInput`.

Tool results: text `"The user answered. Answer: <json>"` / `"The user declined."` / `"The user did not answer: …"` /
`"Shown to the user."`, and `structuredContent: { outcome, value | values }`. Over 8 KB serialized:
`{ outcome, truncated: true }` and the text cut, ending `…(truncated)`. Invalid input:
`Error [invalid_input]: <id>: <path>: <reason>` (via `toolError`), nothing rendered (generic tool card).

The `ui` prop, everywhere `ui?: ChatCatalog` (a raw array is fine):
- `<AgentChat ui>` (`AgentChatProps.ui`), `useAgentChat({ ui })` (`UseAgentChatOptions.ui`),
  `useAgentSession({ ui })`.
- `useAgentChat`: `ToolPhase.ui?: ChatUICall` (from `toolPhase(part)`), `AgentChatState.awaitingAnswer: boolean`.
- `useAgentSession`: `AgentSession.awaitingAnswer: boolean`, `AgentSession.uiCall(part): ChatUICall | undefined`.
- `runAgent({ wrapUp?: AbortSignal })` (internal): on abort, cancels waiting chat tools, lets their results be
  reported, then aborts the adapter; returns `"stop"`.

How a component answers: `props.answer(outcome, value?)`. A plain object → `values`, anything else → `value`. Only
the first answer counts and only while `state === "waiting"`. Sending a message while a question waits (or Stop)
answers it `cancel` (D13); restore removes it; a reload shows a waiting one as `dismissed`. Built-ins put
`data-answer="<value>"` on answering controls (`accept`/`decline` on confirmation buttons and Not now; action id /
item id on cards and lists).

Strings (`ChatMessages.ui`, en / ar / es): `confirm`, `decline`, `submit`, `skip` ("Not now"), `choose`, `required`,
`fieldRequired`, `invalidEmail`, `invalidNumber`, `pickOne`, `yes`, `no`, `answered` (`{answer}`), `confirmed`,
`declined`, `dismissed`, `untitled`, `opensInNewTab`, `tone.{info,success,warning,error}`.

Parts (`CHAT_PARTS`, after `toolDecline`): `uiComponent, uiGroup, uiTitle, uiSubtitle, uiText, uiHint, uiStatus,
uiActions, uiButton, uiOptions, uiOption, uiOptionLabel, uiOptionHint, uiFields, uiField, uiLabel, uiRequired,
uiInput, uiSelectOption, uiError, uiList, uiItem, uiItemButton, uiItemTitle, uiItemText, uiItemMeta, uiLink, uiImage,
uiTableScroll, uiTable, uiTableHead, uiTableBody, uiRow, uiHeader, uiCell, uiDetails, uiDetail, uiTerm, uiValue,
uiNotice`. `uiComponent` carries `data-component` and `data-state`.

Replaceable components: `ChatComponents.UIComponent: ComponentType<PartProps & { call: ChatUICall }>` (children = the
component's rendering); `ChatComponents.Composer` props gain `awaitingAnswer: boolean`.

CSS tokens: none new (R-CHAT-9). Classes `wa-chat__ui`, `wa-chat__ui-*` in `chat.css`, existing private tokens only.

Registry block `agent-ui` (`registry/default/agent-ui/agent-ui.tsx`, deps `@webmcp-agents/chat`; registry deps
button, card, field, input, native-select, table, alert):
`export function AgentUI(props: AgentUIProps)` with `AgentUIProps { call: ChatUICall; t?: Translate (default
English); className?: string }`; also exports `answerChoice(call, picked: readonly string[]): UIKey | undefined` and
`answerForm(call, draft: Record<string, string | boolean>): Record<string, UIKey> | undefined`. `AgentChatBlock`
gains `ui?: ChatCatalog` (via `UseAgentChatOptions`) and depends on `./agent-ui.json`.

Testing kit: `user.answer(component: string, value?: unknown): Promise<void>` (default `true`). Waits 2 s for
`[data-web-agents-ui] [data-wa-part="uiComponent"][data-component=<id>][data-state="waiting"]` (the last one);
`true`/`false` → `[data-answer="accept"|"decline"]`; a string → that `data-answer`, else the radio/checkbox with that
value; an array → those options; an object → fields by `name` (select, checkbox, else clear + type); then clicks
`button[type=submit]`. Throws sentences: `no "<id>" waits for an answer in the chat…`, `it has no option "<x>"`,
`it has no field "<name>"`, `nothing in "<id>" answers that value`.

## 4. Choices and deviations

- `asks` defaults to `false` (a component that forgets it never strands the run); built-ins set it.
- `check` (sync, subset) decides rendering; `parse` (subset + Standard Schema) runs in the call. A call whose input
  fails shows the generic tool card with the error, not the component.
- The session builds its own chat-tool registry when none is given; the `chatTools` option stays internal.
- `ui` accepts a raw array or a `createChatCatalog` result; the session stabilizes it by ids (an inline array does not
  re-register every render).
- Stop with a waiting question wraps up softly (D13) instead of a hard abort; restore and reset still hard-stop.
- The text the model reads is English regardless of locale (it is for the model).
- `/* @__PURE__ */` on every `defineChatComponent` / `createChatCatalog` call so the entry tree-shakes;
  `check-build.mjs` fails if a catalog id reaches `dist/index.js` or its chunks.
- `ask_form` declines with "Not now" (`ui.skip`); `ask_confirmation` uses `ui.confirm` / `ui.decline` (its own
  strings, not group 2's `tool.confirm`).
- No new CSS tokens; the catalog reads existing private tokens.
- The registry block test is a Node test (the registry has no browser project): it imports the block (aliases in
  `registry/vitest.config.ts`) and answers an `ask_choice` through `answerChoice` with a recorded `answer`.

## 5. Unverified or fragile

Nothing was run except the two typechecks (clean for my files). Most likely to fail:
- `test/ui-strings.browser.test.tsx`: relies on `mockAdapter`'s list cursor carrying across runs, and on the D13
  wrap-up consuming no step; `toHaveNoHardcodedText` allow-list is `/Mx[\w .,:'-]*/g` (punctuation in answered
  summaries like `"Mx Name: Mx Ada, …"`).
- `registry/vitest.config.ts` aliases (`react` → `examples/ui/node_modules/react`, `$1` replacements) are untested;
  if they break, the whole `registry:test` fails, not only `agent-ui.test.ts`. `pnpm registry:typecheck` not run
  either (it now covers `agent-ui.tsx`: Card `size`, `FieldLegend`, `NativeSelect` prop spreading are the risks).
- `registry.test.ts` "installed copies match" fails until `agent-ui.tsx` (and the changed `agent-chat.tsx`) are copied
  to `examples/nextjs/components/web-agents/` (the copy was not mine to do).
- `ask-shipping.spec.ts`: asserts the POST body matches `/\\*"outcome\\*":\\*"accept\\*"/` (escaping-agnostic) and
  that `role="status"` reads exactly "Your answer: Express (1 day)".
- `docs/_examples/chat/ui-custom.tsx` uses `defineChatComponent<{ question: string }, number>` with an inline schema:
  docs-examples typecheck not run.
- `no-hardcoded-strings.browser.test.tsx` now excludes `ui*` from its every-part check.

## Review fixes (third turn)

All seven findings checked against the code; all seven were right, and all are fixed.

1. Oversized `structuredContent`: `fitStructuredContent(output)` (exported from `adapter/wire.ts`) drops a
   `structuredContent` that is not a plain object or is over `LIMITS.structuredContentBytes`, measured as the server
   does (`JSON.stringify(c).length`); the text content stays. Applied in `toolOutputForModel` and in `forServer`
   (`adapter/cloud.ts`), so a stored history recovers on its next request; the stored history is not rewritten. The
   server's refusal is unchanged. Test: `test/ui-structured-content.test.ts`.
2. New state `"pending"` in `ChatComponentState` (`pending | waiting | answered | dismissed | shown`): an asking call
   whose part is `running` (or `awaiting-confirmation`) is `pending`; only `awaiting-answer` is `waiting`. Controls
   are disabled, the group carries `aria-busy="true"`, `show_card`'s URL actions render as disabled buttons, not
   links. `answer` still does nothing before `awaiting-answer`. `user.answer` already waits for `data-state="waiting"`.
   Tests: `ui-define.test.ts`, `ui-a11y.browser.test.tsx`.
3. `uiCallOf` renders only input that passed `parse` (subset + `validate`), run synchronously and cached per input
   object; a validator that returns a promise renders nothing until the call has validated the input
   (`awaiting-answer` or `done`; `running` and `cancelled` show the generic card). A throwing validator counts as a
   failure. Test: `ui-define.test.ts` (duplicate `date` names, a choice without options, an async validator).
4. `formFieldDefault(field): string | boolean | undefined` (new export of `@webmcp-agents/chat/ui`): a default is
   kept only when it fits (choice → an option id; number → finite; date → a real `YYYY-MM-DD`; email → the email
   rule; boolean → `"true"` / `"false"`; text as is). `ask_form` and the block seed their drafts from it. Tests:
   `ui-define.test.ts`, `ui-a11y.browser.test.tsx`, `registry/test/agent-ui.test.ts`.
5. `ask_choice`'s error is `role="alert"`, each option's `aria-describedby` includes it, and focus moves to the first
   option. Same focus move in the block. Test: `ui-a11y.browser.test.tsx`.
6. `AnswerNote` (built-ins) and `Outcome` (block) are `tabIndex={-1}` and take focus when the call goes from
   waiting/pending to answered, only if focus was inside the component or lost (`<body>` or a disabled control):
   never from the composer. Test: `ui-a11y.browser.test.tsx` (all five asking components, and the composer case).
7. Block: defaults through `formFieldDefault` (a `boolean` default `"true"` is checked and answers `true`); untitled
   `List` / `Details` named by `ui.untitled`; element ids built as `agent-ui-<call id, [\w-] only>-option-<i>` /
   `-field-<name>` / `-error`; it also got fixes 2, 5 and 6. Tests: `registry/test/agent-ui.test.ts` (server-rendered
   markup via `react-dom/server`; `registry/vitest.config.ts` aliases `react-dom`, `registry/tsconfig.json` maps
   `react-dom/server` types).

Fragile: `ui-a11y.browser.test.tsx` renders components outside a chat (English fallback) with a small harness;
the focus assertions depend on Chrome blurring a control that becomes disabled (covered either way: lost focus or
focus inside the component both move to the note). The registry's `react-dom` alias is untested like the others.

## 6. Dependencies

None added. `knip.json`: chat entry `src/ui/index.ts`.

## 7. Pending edits in others' files

- `examples/nextjs/components/web-agents/`: `cp registry/default/*/agent-*.tsx examples/nextjs/components/web-agents/`
  (adds `agent-ui.tsx`, updates `agent-chat.tsx`), and `examples/nextjs/tsconfig.json` needs no new path
  (`@/components/web-agents/*` already resolves there).
- `node apps/docs/scripts/generate-partials.mjs` after all `chat.css` edits (the token table; no new tokens from me).
- Docs (not mine this turn): `docs/reference/chat/define-chat-component.md` and `chat-parts.md` list the states as
  `waiting, answered, dismissed, shown`: add `pending` ("called, not yet waiting: controls disabled, `aria-busy`").
  `docs/reference/chat/chat-ui-catalog.md` Notes: add `formFieldDefault(field)` next to `FORM_FIELD_TYPES`
  ("a field's default as its control holds it, or `undefined` when it does not fit"); `ask-form.md` Input row for
  `fields`: "a `default` that does not fit its field is dropped". The chat `README.md` `/ui` row: add `formFieldDefault`.
- `components/UICall.tsx` (group 7): nothing required; `data-state` now also reads `pending`. A CSS rule for
  `[data-state="pending"]` (e.g. reduced opacity) in `chat.css` would be nice, not required.
- No new strings: pending is said through `aria-busy` and disabled controls.

## Fix pass (tests)

All failures were in the tests, not the product: the run does continue after an answer.

- `ui-catalog.browser.test.tsx` (15), `ui-strings.browser.test.tsx` (1), `testing/test/answer.browser.test.tsx` (4):
  written against one request per model step. `mockAdapter` plays all of a run's steps inside one `run()` (one
  request per run; only the cloud adapter makes one per step), so `requests.length === 2` never came. The tests now
  read each call's answer from the run's `tool-result` part (a `track` / `tracked` wrapper over `adapter.run`), which
  is what the model reads next. Every assertion on the answer is kept; the D13 test that waits for a second *run*
  still reads `requests[1]`. The `ui-strings` wait is now run 1's five calls.
- `ui-a11y.browser.test.tsx` (1): asserted `input.disabled`; a radio is disabled by its fieldset, where the property
  stays false. Now `matches(":disabled")`, which is what the person and assistive tech get.
- `locales.test.ts`: `SAME_ON_PURPOSE` lists values that equal English on purpose, with the reason (`es` `ui.no`
  "No"). The word is unchanged.

Ran twice in a row, green: chat 91 tests (the six ui/locales files), testing 4.

## Fix pass (bundle)

`check-build` failed on `dist/run-agent-*.js` holding `"ask_choice"`. The cause was a comment: the file-level TSDoc
example in `session/chat-tools.ts` (mine) named its tool `"ask_choice"`, and the bundle keeps that comment in the
chunk `dist/index.js` loads. The example now uses a made-up id (`"pick_shipping"`). No code, annotation or check
changed. After a rebuild, check-exports ends with "check-build: no provider code in the client entries or the types,
no catalog code in the main entry", and `ui-catalog.browser.test.tsx` still passes (22 tests).
