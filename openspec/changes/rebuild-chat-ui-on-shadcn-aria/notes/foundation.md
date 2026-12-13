# Foundation (group 2): what groups 3 to 7 build on

Everything below is committed on `feat/chat-ui-shadcn-aria`. Shared files (parts, slots, theme keys, message strings,
primitives, the CSS build) are complete: groups 3 to 6 should not need to edit `customize/parts.ts`,
`customize/types.ts`, `customize/tokens.ts`, `customize/en.ts`, `locales/*.ts` or `src/primitives/**`. If one really
must, keep the change additive and say so in the group's own notes.

## The pattern: component = markup, hook = logic (D7, D8)

The Composer is the worked example.

- `src/hooks/use-composer.ts`: `useComposer(options)` returns plain data and handlers (`value`, `setValue`, `send`,
  `stop`, `onKeyDown`, `canSend`, `showStop`, `showVoice`, `talking`, `hintId`…). No JSX, TSDoc on every field. Pure
  decisions that are worth testing alone are exported beside it (`isSendKey`).
- `src/components/Composer.tsx` has two exports:
  - `Composer`, the slot wrapper: calls `useComposer` once; if `ctx.components.Composer` is set, renders it with the
    hook's result mapped onto the existing slot props (`busy` ← `state.busy`, `send={() => state.send()}`…), else
    renders the built-in view with `{...state}`.
  - `ComposerView`, markup only: `usePart()` for the part attributes, the primitives, `t()` for strings. No
    `useState` / `useEffect` / `useRef` (Biome fails the file once it is in the override's `includes`).
- `test/use-composer.test.ts`: a Node test of the hook. With no DOM it renders a module-level `Probe` component
  through `react-dom/server`'s `renderToString`, keeps what the hook returned, and calls its handlers against `vi.fn()`
  spies. That works for any hook whose handlers call props; a hook with effects or state changes needs a browser test.
- New slots (D15) take the hook's result shape directly (see the slot list below).

Part attributes on primitives: spread the part, then merge its class into the primitive's `className`, because the
primitive's own `className` prop wins over a spread:

```tsx
const send = part("send", "wa-chat__send");
<InputGroupButton {...send} className={cn("wa:size-input-min wa:rounded-pill", send.className)} … />
```

`wa-chat__*` classes stay on every part (D6). The legacy rules for a part you rebuild are yours to delete from
`src/chat.css` (the composer's pill, text box and Send rules are gone; `.wa-chat__composer`, `.wa-chat__offline` and
the voice rules that select `.wa-chat__field[data-voice-*]` stay for groups 3 and 5).

## Lint (2.10)

- `konsistent.json`: `chat-component-has-hook` (every `src/components/<Name>.tsx` needs
  `src/hooks/use-<name>.ts`, kebab case of the file name; exceptions `icons.tsx`, `Text.tsx`) and
  `chat-catalog-component-has-hook` (every `src/ui/components/<name>.tsx` needs `src/ui/hooks/use-<name>.ts`). Run
  `pnpm konsistent`. Today it reports 23 missing hooks: every component not yet rebuilt. Each group clears its own.
  Names to watch: `UICall.tsx` → `use-uicall.ts`, `dock.tsx` → `use-dock.ts` (today `useDock` lives inside `dock.tsx`:
  move it), `ui/components/shared.tsx` → `ui/hooks/use-shared.ts` (or split shared.tsx so it holds no component).
  Never loosen the rule (CLAUDE.md).
- `biome.json`: the last override bans `useState`, `useEffect`, `useLayoutEffect`, `useRef`, `useReducer`,
  `useSyncExternalStore` from `react`. Its `includes` today: `packages/chat/src/primitives/**` and
  `packages/chat/src/components/Composer.tsx`. **Add each file you rebuild to that list.** It repeats the chat
  override's `patterns` (Biome replaces rule options per override, it does not merge them). Import React hooks by
  name: `React.useState` is not caught.

## Primitives (`src/primitives/`)

All vendored from shadcn's aria-nova style (shadcn@4.24.1, 2026-12-13), edited per D1: `wa:` prefix, token classes,
state tokens instead of opacity, chat icons, labels as props. Import by relative path (`../primitives/button`). `cn`
is `src/primitives/cn.ts` (tailwind-merge configured for the prefix and the theme names).

| File | Exports | Notes |
|---|---|---|
| `button.tsx` | `Button`, `LinkButton`, `buttonVariants` | RAC `Button`: `onPress`, `isDisabled`. Variants: `default` (primary), `secondary` (neutral), `outline`, `ghost` (subtle), `destructive` (danger), `link`. Sizes `default`, `xs`, `sm`, `lg`, `icon`, `icon-xs`, `icon-sm`, `icon-lg` (heights from `size.control*`). `forwardRef`. Confirm / Decline (D17): a native `onClick` still fires on a RAC Button. |
| `input.tsx`, `textarea.tsx` | `Input`, `Textarea`, `inputClasses` | RAC `Input` / `TextArea`; native props (`disabled`, `value`, `onChange`). `forwardRef`. Textarea grows (`field-sizing: content`) between `size.inputMinHeight` and `inputMaxHeight`. |
| `input-group.tsx` | `InputGroup`, `InputGroupAddon` (`align`: `inline-start`, `inline-end`, `block-start`, `block-end`), `InputGroupButton`, `InputGroupText`, `InputGroupInput`, `InputGroupTextarea` | RAC `Group`: `data-focus-within`, `data-hovered`, `isDisabled`, `isInvalid`. Radius is `radius.composer`. |
| `text-field.tsx` | `TextField`, `TextFieldDescription`, `TextFieldError` | RAC `TextField` (not in the aria registry, see deviations). Put `Label` + `Input` inside. |
| `label.tsx` | `Label` | Wired by RAC context inside a field; `htmlFor` alone opts out. |
| `select.tsx` | `Select`, `SelectTrigger` (`size` `sm`/`default`), `SelectValue`, `SelectContent`, `SelectItem`, `SelectGroup`, `SelectLabel`, `SelectList`, `SelectSeparator` | RAC `Select` (`selectedKey`, `onSelectionChange`). Popover portals: needs `ChatPortal`. |
| `radio-group.tsx` | `RadioGroup`, `RadioGroupItem` | RAC (`value`, `onChange`). |
| `checkbox.tsx` | `Checkbox` | `/ui` only. |
| `field.tsx` | `FieldSet`, `FieldLegend`, `FieldGroup`, `Field`, `FieldContent`, `FieldLabel`, `FieldTitle`, `FieldDescription`, `FieldError` (`errors` prop) | `/ui` only. |
| `table.tsx` | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`, `TableCaption` | RAC `Table`; `/ui` only. |
| `alert.tsx` | `Alert` (`variant` `default`/`destructive`/`success`, `role` default `alert`), `AlertContent`, `AlertTitle`, `AlertDescription` | `/ui` only. |
| `badge.tsx` | `Badge`, `badgeVariants` | |
| `bubble.tsx` | `BubbleGroup`, `Bubble` (`variant` `user`/`assistant`/`outline`/`ghost`/`destructive`, `align`), `BubbleContent` | Bubble tokens. |
| `message.tsx` | `MessageGroup`, `Message` (`align`), `MessageAvatar`, `MessageContent`, `MessageHeader`, `MessageFooter` | |
| `message-scroller.tsx` | `MessageScrollerProvider`, `MessageScroller`, `MessageScrollerViewport`, `MessageScrollerContent`, `MessageScrollerItem` (`scrollAnchor`), `MessageScrollerButton` (`label`), hooks `useMessageScroller*` | `@shadcn/react` inlined. React 19 only, see deviations. |
| `marker.tsx` | `Marker` (`variant` `default`/`separator`/`border`), `MarkerIcon`, `MarkerContent` | One-line notes. |
| `trace.tsx` | `Trace`, `TraceLine` (`status` `running`/`error`/`pending`), `TraceIcon`, `TraceTitle`, `TraceDescription`, `TraceCollapsible`, `TraceCollapsibleTrigger`, `TraceCollapsibleContent` | Steps, reasoning, sub-agents (D16). Title shimmers while running, still under reduced motion. |
| `collapsible.tsx` | `Collapsible`, `CollapsibleTrigger`, `CollapsibleContent` | RAC `Disclosure`, unstyled. |
| `code-block.tsx` | `CodeBlock`, `CodeBlockHeader`, `CodeBlockTitle`, `CodeBlockActions`, `CodeBlockCopyButton` (`copied`, `onCopy`, `copyLabel`, `copiedLabel`), `CodeBlockContent` (`wrap`), `CodeBlockFooter` | Copy state from `src/hooks/use-copy.ts` (`useCopy()` → `{ copied, copy(text) }`). Labels: `messages.code.copy` / `copied`. |
| `tooltip.tsx` | `TooltipTrigger` (control first, `Tooltip` second), `Tooltip` | Portals: needs `ChatPortal`. |
| `progress.tsx` | `Progress` (`value`, `isIndeterminate`), `ProgressLabel` | |
| `separator.tsx` | `Separator` | |
| `spinner.tsx` | `Spinner` (`label?`) | `role="status"` only with a label. |
| `portal.tsx` | `ChatPortal` (`container`) | Group 3: wrap the chat tree with the `.wa-chat` root as `container` (a state/callback ref in the shell's hook), or tooltips and the select popover render in `document.body`, unstyled. |
| `sr-only.ts` | `SR_ONLY_CLASS` (`"wa:sr-only"`) | For new markup; legacy parts keep `SR_ONLY` from context (inline, works `unstyled`). |

`/ui`-only (D3, checked by `scripts/check-build.mjs` through their `data-slot` strings `field-set`, `field-error`,
`checkbox-indicator`, `table-container`, `alert-description` (not `table-cell`: tailwind-merge lists it as a display value)): `field`, `checkbox`, `table`, `alert`.
Never import them from `src/components/**`. `radio-group` and `select` are shared (adapter switcher, model picker).

## Utilities and tokens

- Prefix `wa`: `wa:flex`, `wa:data-hovered:bg-primary-hover`, `wa:rtl:-rotate-90`. Variants go after the prefix.
- No arbitrary values (`wa:w-[12px]`, `wa:transition-[height]`) and no physical left/right utilities (`ml-`, `pr-`,
  `left-`, `rounded-l`, `text-left`…): `test/chat-css.test.ts` fails on them in `components`, `primitives`,
  `ui/components` and `hooks`. Arbitrary *variants* (`wa:[&_svg]:size-4`, `wa:data-[state=open]:…`) are fine, and so
  is the CSS-variable shorthand `wa:h-(--disclosure-panel-height)`.
- Theme names (from `src/styles/chat.tailwind.css`, all mapped onto `--wa-chat--*`):
  - colors: `background`, `foreground`, `card`, `popover`, `primary` (+`-foreground`, `-hover`, `-pressed`,
    `-selected`), `secondary` (+ same), `ghost-foreground`/`-hover`/`-pressed`/`-selected`, `outline-*`, `muted`,
    `muted-foreground`, `accent`, `destructive` (+ same), `success`, `disabled`, `disabled-foreground`,
    `disabled-subtle-foreground`, `disabled-border`, `border`, `input`, `input-background`, `input-hover`,
    `input-focus`, `input-error`, `input-readonly`, `input-underline`, `ring`, `ring-gap`, `link`, `link-hover`,
    `link-pressed`, `overlay`, `error-background`, `user-bubble(-foreground)`, `assistant-bubble(-foreground)`,
    `tool`, `tool-border`, `mic-active`, `mic-level`, `read-aloud-active`, `voice-active`, `voice-speaking`,
    `voice-end(-foreground)`, `quote-highlight`;
  - text: `xs`, `sm` (the chat's base 14px), `base` (input size, no iOS zoom), `small`, `title`; fonts `sans`, `mono`;
  - radius: `xs`, `sm`/`md`/`lg` (= control), `xl` (bubble), `2xl` (card), `3xl` (panel), `4xl` (pill), and by name
    `control`, `card`, `bubble`, `panel`, `launcher`, `pill`, `composer`;
  - spacing: the numeric scale is `space.xs` (4px) per step (`wa:p-2` = 8px); named `xxs`…`xxl`, `pad`, and sizes as
    spacing: `control-sm`/`-md`/`-lg`, `target`, `icon`, `button`, `border`, `input-min`, `input-max`, `dot`,
    `progress`, `handle`, `wave-bar`, `status-max`, `bubble-max`;
  - shadows `control`, `chip`, `card`, `panel`, `launcher`; easing `ease-chat`; animations `animate-spin`,
    `animate-pulse`, `animate-enter`, `animate-exit` (for RAC `data-entering` / `data-exiting`);
  - custom utilities: `focus-ring` (keyboard focus: `wa:data-focus-visible:focus-ring`), `field-ring` (a frame around
    a text box, follows focus-within), `input-underline`, and shadcn's `shimmer`, `shimmer-none`, `scroll-fade-b`,
    `scroll-fade-x`, `scroll-fade-y`.
  - `dark:` follows the chat's own dark rules (`@custom-variant dark`).
- State tokens (D10): `color.<primary|neutral|subtle|outline|danger><Hover|Pressed|Selected>`, `<…>Ink` for neutral,
  subtle, outline, danger; `disabledBg`, `disabledInk`, `disabledInkSubtle`, `disabledLine`; `inputLineHover`,
  `inputLineFocus`, `inputLineError`, `inputLineReadonly`, `inputUnderline`; `link`, `linkHover`, `linkPressed`;
  `focusRingGap`; sizes `controlSm`, `controlMd`, `controlLg`, `inputUnderline`, `focusRingGap`.

## The CSS build

- `node packages/chat/scripts/build-css.mjs` writes `src/styles/chat.css` (gitignored) and `dist/chat.css`;
  `--watch` rebuilds `src/styles/chat.css` on change (the package's `dev` runs it). `pnpm --filter
  @webmcp-agents/chat build` runs it inside tsdown (`build:prepare` hook; the clean step keeps `dist/chat.css`, so
  publint finds the export).
- The output is `src/styles/tokens.css` + the legacy `src/chat.css` + the compiled utilities. Every utility selector
  gets `:where(.wa-chat, .wa-chat *)`, theme variables land on `:where(.wa-chat)`. It fails (nothing written) on an
  `@layer`, a rule outside the chat, or a `@keyframes` not named `wa-chat-*`.
- Sources scanned: `components`, `primitives`, `ui/components` (`.ts`, `.tsx`), `hooks`, `ui/hooks` (`.ts`). A class
  built at run time from pieces is not seen: write each class whole.
- Tests import `../src/styles/chat.css` (the compiled file); a Vitest global setup (`test/global-setup.ts`) builds it
  first, for both projects. The package's `./chat.css` export's source condition points at it too: an app on the
  source condition needs the package built (or the watcher) once.

## Parts, slots and messages added

- Parts (`customize/parts.ts`): `steps`, `reasoningTrigger`, `reasoningTitle`, `reasoningText`, `toolTrigger`,
  `toolIcon`, `toolDetail`, `toolError`, `subagentSteps`, `copyButton`, `workingSpinner`, `composerActions`,
  `tooltip` (beside the existing `reasoning`, `working`, `workingLabel`, `jumpToLatest`, `resizer`, `quotes`,
  `adapterSwitcher`).
- Slots (`ChatComponents`), types exported from `src/index.ts`:
  - `Reasoning` now `{ text, streaming, durationMs? }` (MessageList passes `streaming` for the last message; group 4
    passes `durationMs`);
  - `AdapterSwitcher`: `PartProps & ChatAdapterSwitcherProps` (`{ label, adapters: ChatAdapterChoice[], selected,
    select(id), disabled }`, a choice `{ id, label, state: "ready" | "pending" | "off", unavailable?, adapter }`);
  - `Working`: `{ label }`; `JumpButton`: `{ visible, jump(), label }`;
  - `ResizeHandle`: `ChatResizeHandleProps` (`{ side, width, min, max, label, hint, resize(width), onPointerDown,
    onKeyDown }`);
  - `Quotes`: `ChatQuotesProps` (`{ quotes, remove?, sent, label, notice, announcement }`);
  - `ToolResult`: `{ call, part, text, failed, long }`.
  None of these new slots is rendered yet: the group that rebuilds the part wires its slot through the D8 wrapper. The
  rows are already in `docs/reference/chat/chat-components.md`.
- Messages (en, ar, es): `composer.placeholderAnswer`; `reasoning.thoughtFor` (`{seconds}` plural),
  `reasoning.thoughtBriefly`; a `step` group (`running`, `done`, `failed`, `cancelled`, `awaitingConfirmation`,
  `awaitingAnswer`, `waitingForYou` with `{tool}`; `agentRunning`, `agentDone`, `agentFailed`, `agentCancelled` with
  `{agent}`; `error`, `showMore`, `showLess`); `code.copy`, `code.copied`; `conversation.workingLabel`;
  `status.loading`; top-level `resizeHint`; `ui.optional`.
- Icons (`IconName`, drawn in `components/icons.tsx`): `chevronDown`, `chevronRight` (mirrored in RTL), `spinner`,
  `copy`, `search`, `alert`, `info`.
- Theme: `extendChatTheme` (D11) exported; `src/themes/dga.ts` exports a typed placeholder `dga()` returning
  `{ light: {}, dark: {} }` (group 6 fills it; the `./themes/dga` export and tsdown entry exist).

## Deviations from design.md

1. `text-field`: shadcn's aria-nova registry has none. `src/primitives/text-field.tsx` is written on RAC `TextField` in
   the same style; `input` and `textarea` were vendored instead.
2. Extra devDependencies, all inlined by tsdown (D2's rule holds: no new dependency or peer):
   `@tailwindcss/node`, `@tailwindcss/oxide`, `tailwindcss` (the build), `tailwind-merge` (`cn`), `@shadcn/react`
   (message scroller), `react-aria` (for `UNSAFE_PortalProvider`, which `react-aria-components` does not re-export).
   (`lightningcss` was tried and removed: `@tailwindcss/node`'s `optimize` does the minifying.)
3. `@shadcn/react` lists `react >=19` as its peer and reads `ref` from props (React 19). The chat's peer is
   `react >=18`. The message scroller may not keep its scroll anchor under React 18; the group that adopts it should
   test React 18 or keep the current scroller there. The chat's own primitives that take a ref (`Button`,
   `LinkButton`, `Input`, `Textarea`, `InputGroupButton`, `InputGroupInput`, `InputGroupTextarea`) use `forwardRef`
   instead of shadcn's ref-as-prop, so they work on 18.
4. One more state token than D10 lists: `color.disabledInkSubtle`. A filled disabled button (primary, danger) and an
   unfilled one (ghost, outline, a radio label) cannot both reproduce today's `opacity: 0.4` look with one ink.
5. `src/styles/chat.css` is written by every build, not only in watch mode, so apps on the source condition and the
   tests find it.
6. D3's `/ui`-only list is `field`, `checkbox`, `table`, `alert`: `radio-group` (adapter switcher) and `select` (model
   picker) are shared, as D3 allows.
7. Vendoring edits beyond D1's list: tw-animate-css classes became `animate-enter` / `animate-exit` (keyframes in
   tokens.css, reduced motion collapses the scale); `dark:` classes in vendored files were dropped (tokens carry dark);
   Shiki highlighting, the tooltip arrow, code-block line numbers, bubble `tinted` / reactions, badge and marker
   `render` props, the select's search field and `md:text-sm` were dropped; arbitrary px / `calc` values became tokens.
8. `transition-[…]` property lists became `transition-all` (no arbitrary values).
9. Touch targets of 44 px are not enforced by the primitives (`icon-sm` is `size.target`, today 32 px); the groups
   choose sizes per part.
10. The `customization.browser.test.tsx` class assertion now checks that `wa-chat__send` is present and the app's
    classes come last, instead of the exact class list (the primitives add their utilities).
11. Docs: `docs/reference/chat/meta.ts` has no `pages` list, so the new `extend-chat-theme.md` is listed
    automatically; it is also linked from the chat reference README.

Bundle note: `tailwind-merge` and React Aria are now inlined into `dist/index.js` (about 1.1 MB unminified for the
whole dist). There is no size budget on the chat package today; group 7 may want one.

## Not verified here

By the brief, only typecheck, the CSS build and the package build ran. No test was run: `use-composer.test.ts`,
the new `customize.test.ts` and `chat-css.test.ts` cases, and the forced-scheme case in `theme.browser.test.tsx` are
written but first run in group 7's gate. The Composer's look was not compared in a browser.
