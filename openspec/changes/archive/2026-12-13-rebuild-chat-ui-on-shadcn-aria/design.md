# Design

Motivation and scope: see `proposal.md`. Requirements: see `specs/` (R-numbers). This file decides how.

## Context

### Where things are wired today (v0.7.1, `fd2a664`)

- All React UI is in `packages/chat/src/components/` (17 files) and `src/ui/components/` (8 components plus
  `shared.tsx`). `src/voice/` and `src/selection/` hold hooks and logic only.
- Every built-in element spreads `partAttrs(ctx, part, builtInClass)` (`src/customize/context.tsx:51-59`): it adds
  `data-wa-part`, the `wa-chat__*` class (dropped when `unstyled`), `classNames[part]` and `styles[part]`. A
  replaceable component checks `ctx.components.X` first and renders it with `slotProps(...)` (`context.tsx:81-83`).
- `src/chat.css` (1,755 lines, about 104 class selectors) is copied to `dist` by tsdown. It declares no public
  variable: each `--wa-chat-<group>-<key>` is resolved on `.wa-chat` into a private `--wa-chat--<token>` with a
  fallback, often one of the eighteen 0.4.0 names. `test/chat-css.test.ts` enforces: no raw value outside token
  declarations, logical properties only, every `THEME_TOKENS` entry read, no `@layer`.
- `theme`, `colorScheme`, `classNames`, `styles`, `components` (21 slots), `unstyled`, `messages`, `locale`, `dir`
  already exist (`src/customize/types.ts:580-606`). `useHostAttributes` (`AgentChat.tsx:207-245`) writes
  `data-theme` and the theme's inline variables on the body-level host; a `{ light, dark }` theme becomes a
  `<style>` scoped by `data-wa-theme` (`schemedThemeCss`, `src/customize/theme.ts:61-73`).
- Reasoning parts render only when `components.Reasoning` is passed (`MessageList.tsx:21-24, 140, 155-157`).
- The package has no primitives dependency and no Tailwind. Dependencies: `@webmcp-agents/core`, `ai`, `yaml`,
  `zod`; peers `react`, `react-dom`.

### Facts the change relies on

- shadcn/ui has a React Aria base (July 2026): `shadcn init --base aria`, then `shadcn add <component>` writes the
  React Aria implementation. Message, Bubble, Message Scroller, Marker and Attachment (June 2026), Trace and Code
  Block (October 2026) exist for all three bases. AI Elements are copy-in patterns built from them (Reasoning,
  Tool, Subagent, Prompt Input, Confirmation, Model Selector…).
- Tailwind v4's `tailwindcss/theme.css` and `tailwindcss/utilities.css` can be imported without `layer()`, which
  yields unlayered output; `prefix(wa)` prefixes every utility and theme variable.
- Core confirms a parked call only on a trusted native `click` whose composed path holds an element with
  `data-web-agents-confirm` / `-decline` inside `[data-web-agents-ui]` (`packages/core/src/confirm.ts:306-314`).
  React Aria re-fires a scripted `click()` after a stopped trusted click; core swallows it for 300 ms (`REFIRE_MS`).
- Source code depends on markup in five places: `dock.tsx:108,116` (`.wa-chat__composer` by class), `dock.tsx:32`
  (`--wa-chat--size-dock-width`), `ui/components/shared.tsx:106` (`closest('[data-wa-part="uiComponent"]')`),
  `AdapterSwitcher.tsx:85` (`[role="radio"]`), `session/run-agent.ts:113` (`[aria-busy="true"]` outside library UI).
- DGA's values are published as CSS variables in `@platformscode/core@0.0.53` `dist/core/core.css` (MIT), with a
  `[data-theme=dark]` block, and per-component CSS for every state. DGA's site documents light only.

## Goals / Non-Goals

**Goals:**

- The same public surface, rendered from vendored shadcn (React Aria) components.
- Markup in components, logic in hooks, enforced by lint.
- A token set rich enough to express a third-party design system's states, proven by the DGA preset.
- Phases that can be built in parallel sessions without waiting on each other.

**Non-Goals:**

- Exporting primitives or the new hooks.
- Changing the session, adapters, server, voice engines or the wire format.
- Touching the registry blocks, `examples/ui` or the devtools.

## Decisions

### Delivery

#### D1. Vendor shadcn's React Aria components into `src/primitives/`, never export them

Files are produced with `shadcn add --base aria` into a scratch folder, then moved to
`packages/chat/src/primitives/<name>.tsx` and edited: TSDoc on every export, icons from `components/icons.tsx`,
`cn` from `src/primitives/cn.ts`, no `"use client"` reliance beyond what the package already has, no `lucide-react`.
The set: `button`, `spinner`, `message`, `bubble`, `message-scroller`, `marker`, `trace`, `code-block`,
`collapsible`, `select`, `radio-group`, `checkbox`, `text-field`, `input-group`, `field`, `tooltip`, `progress`,
`table`, `alert`, `badge`. A header comment in each names the shadcn component and the date it was taken.

*Why:* shadcn components are meant to be owned code; vendoring lets the package edit them and keeps the public
API free of a second component vocabulary. *Alternative:* depend on a published component package. Rejected:
shadcn ships none, and a third-party one would be a runtime dependency with its own theme model.

#### D2. React Aria is inlined into `dist`, not a dependency

`react-aria-components`, `class-variance-authority` and, if `message-scroller` needs it, `@shadcn/react` are
devDependencies of `packages/chat`, bundled by tsdown (`deps.alwaysBundle`). The published `package.json` gains no
dependency and no peer (R-PRIM-1).

*Why:* the user asked that nothing be installed, and an inlined copy cannot collide with the app's own React Aria
version (its contexts are private to the copy). ESM output keeps it tree-shakeable for the app's bundler.
*Alternative:* a regular `dependency`. Rejected: two versions in one app would be resolved by the package manager,
sometimes hoisted to one that the chat was not tested with.

#### D3. `/ui` primitives are reachable only from `src/ui/**`

`field`, `checkbox`, `radio-group`, `select` (the form one), `table`, `alert` are imported only by catalog
components. `scripts/check-build.mjs` gains a check that no chunk reached from `dist/index.js` holds a marker
string each of those files carries, next to the existing catalog-id check. A select the shell also needs
(`ModelPicker`) uses the same primitive; it is then in the shared chunk and is taken off the `/ui`-only list.

*Why:* R-UI-1 (the catalog costs nothing unused) must keep holding.

#### D4. Tailwind is compiled at library build time into the one `chat.css`

`packages/chat/src/styles/chat.tailwind.css` imports `tailwindcss/theme.css` and `tailwindcss/utilities.css`
without `layer()`, uses `prefix(wa)`, has no preflight, and `@source` only `../**/*.tsx`. Its `@theme` block maps
shadcn's names onto the chat's private tokens (`--color-primary: var(--wa-chat--color-accent)`,
`--color-primary-foreground`, `--color-muted`, `--color-border`, `--color-ring`, `--radius-*`, `--spacing`,
`--font-*`, `--shadow-*`), so vendored class names keep meaning what shadcn means and every value resolves to a
`--wa-chat-*` variable. `packages/chat/scripts/build-css.mjs` compiles it with `@tailwindcss/node`, prepends
`src/styles/tokens.css`, and fails if the output holds `@layer` or a selector not under `.wa-chat` (except the
documented page-level rules: the dock's `html` / `body` rules and `::highlight(wa-quote)`). `build` runs it after
tsdown; the `copy` of `src/chat.css` is removed. In dev, apps resolve `@webmcp-agents/chat/chat.css` through the
source condition to `src/styles/chat.css`, a file the same script writes in watch mode (`dev` script) and that is
gitignored.

*Why:* decided with the user. Apps need no Tailwind, the import path does not move, and unlayered output keeps
R-CHAT-3's "an app's own element rule" scenario true. The prefix keeps an app's own Tailwind from colliding
(R-PRIM-2). *Alternative:* keep writing CSS by hand for the new components. Rejected by the user: it keeps the
legacy stylesheet.

#### D5. Tokens stay hand-written, in `src/styles/tokens.css`

The `.wa-chat { --wa-chat--… }` block, the dark rules, the 0.4.0 names, the RTL helpers, keyframes, dock rules and
the highlight rule move there unchanged, then grow (D10). Per-component legacy rules are deleted by the phase that
rebuilds the component. `apps/docs/scripts/generate-partials.mjs` reads this file. The `chat-css` tests run on
`tokens.css` (no public token declared, 0.4.0 names kept), on the component sources (no arbitrary-value utility
such as `wa:p-[13px]` or `wa:text-[#fff]`, no physical `left` / `right` utility), and on the compiled file
(no `@layer`, every `THEME_TOKENS` variable read).

*Why:* the token contract is the public one; it should not depend on a compiler's output order.

#### D6. Part attributes are the stable hook; the `wa-chat__*` class stays on every part

`partAttrs` keeps writing the built-in class beside the utility classes. No rule in the new stylesheet selects by
it, but pages and tests that do keep finding the part.

*Why:* cheap, and it keeps about a hundred selectors in apps and tests valid (R-CHAT-7).

### Code style

#### D7. A component file is markup; its logic is one hook in `src/hooks/`

`src/components/<Name>.tsx` takes props, calls `use<Name>` and other hooks, and returns JSX built from primitives.
`src/hooks/use-<name>.ts` holds state, effects, refs, DOM queries, timers, session and adapter calls, and derived
values; it returns plain data and handlers, never JSX. React-free helpers go in `src/lib/<topic>.ts`. Existing
logic hooks (`useDock`, `useSheetInset`, `useDictation`, `useReadAloud`, `useVoiceMode`, `useVoicePrepare`,
`useTextSelection`, `useAgentChat`, `useAgentSession`) stay where they are and are consumed. The catalog follows
the same rule in `src/ui/hooks/use-<name>.ts`.

Enforced by: a `konsistent` rule (each `src/components/<Name>.tsx` has `src/hooks/use-<name>.ts`, each
`src/ui/components/<name>.tsx` has `src/ui/hooks/use-<name>.ts`; pure-markup files listed as exceptions:
`icons.tsx`, `Text.tsx`), and a Biome `noRestrictedImports` override for `packages/chat/src/components/**`,
`src/ui/components/**` and `src/primitives/**` that bans importing `useState`, `useEffect`, `useLayoutEffect`,
`useRef`, `useReducer`, `useSyncExternalStore` from `react` (primitives may use `useId` and context).

*Why:* asked for by the user; it is also what makes D8 possible. *Alternative:* a convention without lint.
Rejected: seventeen files rebuilt by five sessions would drift.

#### D8. A slot replacement receives the hook's result

The built-in component and `components.X` are both rendered by a thin wrapper that calls the hook once and passes
its result: to the built-in as props, to the replacement mapped onto the existing slot prop type (unchanged).
New slots (D15) take the hook result shape directly.

*Why:* R-PRIM-5. Today a replaced `Composer` gets the state because `AgentChat` computes it; a replaced
`MessageList` child does not. One rule for all.

#### D9. Hooks are internal in this change

`src/hooks/**` is not re-exported. Each hook has TSDoc and its own test (Node where it has no DOM, browser
otherwise); component tests then assert markup only.

*Why:* "no external API change". Exporting them is additive and can follow once their shapes have settled.

### Theme

#### D10. State tokens, with defaults that reproduce today

Added to `tokens.css`, `THEME_GROUPS` and `ChatTheme` (all optional keys):

- `color`: for each of `primary`, `neutral`, `subtle`, `outline`, `danger`: `<v>Hover`, `<v>Pressed`,
  `<v>Selected` (bg), plus `<v>Ink` where it differs; `disabledBg`, `disabledInk`, `disabledLine`;
  `inputLineHover`, `inputLineFocus`, `inputLineError`, `inputLineReadonly`, `inputUnderline`; `link`, `linkHover`,
  `linkPressed`; `focusRingGap` (the inner stroke); and the six the stylesheet already reads but a theme cannot set
  (`voiceEnd`, `voiceEndInk` here; `radius.composer`, `size.waveBar`, `size.statusMax`, `motion.durationWave`).
- `size`: `controlSm`, `controlMd`, `controlLg`, `inputUnderline`, `focusRingGap`.
- `opacity` is not a group: today's `opacity: 0.4 / 0.55` disabled looks become `disabledBg` / `disabledInk`
  defaults computed with `color-mix` from the current colours.

Defaults are `color-mix` expressions of the existing base tokens equal to what the stylesheet computes inline
today (for example primary hover = accent 88% mixed with fg), so a page with no theme looks the same.

*Why:* DGA and any real design system specify states as colours, not as opacity or mixes.

#### D11. `extendChatTheme(base, ...overrides)`

Exported from the main entry beside `defineChatTheme`. Each argument is a `ChatThemeInput`. The result is always
`{ light, dark }` when any argument is schemed; a non-schemed override applies to both schemes; group objects merge
key by key, later wins. Pure, no DOM.

*Why:* R-THEME-3; it is what "extend the theme and make your own" means in code.

#### D12. A forced scheme: one attribute, `color-scheme`, and no ancestor leak

`colorScheme` keeps setting `data-theme` on the chat's root. `tokens.css` adds `color-scheme: light dark` on
`.wa-chat`, `color-scheme: light` / `dark` under the forced attribute and under the dark rules, so native controls
and scrollbars follow. `schemedThemeCss` is checked so that `[data-theme="dark"] ancestor` never beats
`.wa-chat[data-theme="light"]` for a schemed theme (it already emits `:not([data-theme="light"])`; a browser test
is added for the ancestor case with a preset). `forced-colors: active` and `prefers-contrast: more` blocks give
every control a `ButtonBorder` / `CanvasText` boundary and a `Highlight` focus ring.

*Why:* R-CHAT-11. The prop exists; what was missing is native controls and the test for the pair case.

#### D13. Presets are entries under `./themes/*`; DGA is the first

`src/themes/dga.ts` exports `dga(options?: DgaThemeOptions): ChatThemeInput` and the type. tsdown entry
`themes/dga`, `exports["./themes/dga"]` with the source condition. Values are literals copied from
`@platformscode/core@0.0.53` (file header: package, version, file, MIT, date read), grouped as named constants
(`SA_GREEN`, `NEUTRAL`, `RED`…) so the mapping reads as a table. Light and dark both. `options.font` (default
`true`) sets `font.family` to DGA's stack; `false` leaves the font keys out. Mapping highlights:

| Chat token | Light | Dark |
| --- | --- | --- |
| `accent` / `primaryHover` / `primaryPressed` / `primarySelected` | `#1b8354` / `#166a45` / `#104631` / `#14573a` | same |
| `bg` / `soft` / `line` | `#ffffff` / `#f3f4f6` / `#d2d6db` | `#0c111b` / `#1f2a37` / `#6c727e` |
| `fg` / `muted` | `#161616` / `#6c727e` | `#ffffff` / `#e5e7eb` |
| `danger` / `dangerHover` / `dangerPressed` | `#d92c20` / `#b42318` / `#7a2619` | same |
| `disabledBg` / `disabledInk` | `#e5e7eb` / `#9da4ae` | `#384250` / `#9da4ae` |
| `inputLine` / `inputLineHover` / `inputUnderline` / `inputLineError` | `#9da4ae` / `#384250` / `#0c111b` / `#b42318` | `#6c727e` / `#e5e7eb` / `#fcfcfd` / `#b42318` |
| `focusRing` / `focusRingGap` | `#161616` / `#ffffff` | `#ffffff` / `#0c111b` |
| `link` / `linkHover` / `linkPressed` | `#1b8354` / `#166a45` / `#14573a` (DGA draws `#54c08a` / `#88d8ad`, 2.3:1 and 1.7:1 on white: readability wins, the next darker SA-green steps that pass and differ from rest) | `#54c08a` / `#88d8ad` / `#b8eacb` (the package's dark `#1b8354` reads 4.0:1) |
| `warning` | `#b54707` (yellow 700) | `#fdb022` (yellow 400) |
| radius control / card / panel / pill / send | 4 px / 8 px / 16 px / 9999 px / 4 px | |
| control sm / md / lg | 24 / 32 / 40 px | |
| space scale | 2, 4, 6, 8, 12, 16, 20, 24 px | |
| shadow control / card / panel | DGA `xs` / `md` / `2xl` | |
| font | IBM Plex Sans Arabic stack; 14/20 body, 12/18 small, 16/24 input, weights 400 / 500 / 600 | |

The focus ring is 2 px with a 1 px inner gap, as DGA's official drawing shows (the package's CSS omits the gap).
The input's focus underline is a `box-shadow: inset 0 -2px` in the `inputUnderline` colour, sized by
`size.inputUnderline` (0 by default, 2 px in DGA), so the default theme is unchanged. It changes at
`motion.durationUnderline` (DGA's 0.2 s; the default follows `durationFast`), and in the composer it shares one
`box-shadow` declaration with the field's focus ring (`field-ring`), so neither hides the other. Send and Stop take
`radius.send` (a pill by default, 4 px in DGA), and `show_notice`'s warning tone takes `color.warning`.

*Why:* R-THEME-1/2/4. A separate entry keeps it out of apps that do not use it. Literals, not a dependency: the
values are stable and the package's own code is not needed. *Alternative:* read the values from the npm package at
build time. Rejected: a build-time network dependency on a package whose publisher is not DGA's own organisation.

#### D14. The DGA docs state what the preset is and is not

The page says the values come from DGA's MIT-licensed package, that DGA's site documents light mode only (dark
comes from the package), that the font is loaded by the app, and that DGA has not published who may present a
product in its identity.

### Structure

#### D15. Part names hold; the trace changes the nesting

No entry leaves `CHAT_PARTS`. New names are added for new elements only (`reasoning`, `reasoningTrigger`,
`reasoningText`, `toolTrigger`, `toolDetail`, `working`, `workingLabel`, `tooltip`), declared in phase 2 so later
phases only use them. A tool call becomes `Trace > TraceCollapsible > TraceCollapsibleTrigger > TraceLine`, and the
old parts map onto it: `toolCard` is the collapsible, `toolHead` the trigger, `toolName` the title, `toolState` the
description, `toolInput` and `toolResult` code blocks in the content, `toolPrompt…toolDecline` unchanged inside the
content. `test/v060-compat.browser.test.tsx` keeps asserting the part *set* is a superset-safe list and has its two
exact *order* lists rewritten to the new order.

New `ChatComponents` slots, declared in phase 2: `AdapterSwitcher`, `Working`, `JumpButton`, `ResizeHandle`,
`Quotes`, `ToolResult`.

*Why:* decided with the user (same names, new structure).

#### D16. Thoughts: a built-in `Reasoning`, closed by default

`components/Reasoning.tsx` + `hooks/use-reasoning.ts`. The row is a plain `TraceLine` with status `running` and the
`reasoning.thinking` string until text arrives, then a collapsible. It stays closed while streaming (the person
opens it to follow); after the end the title is "Thought for {seconds}s" (new message key `reasoning.thoughtFor`,
plural-aware, in `en`, `ar`, `es`). Duration is measured in the hook from the first and last reasoning delta of the
part and stored on nothing: a restored conversation shows `reasoning.show` instead. `components.Reasoning` still
replaces it and receives the same props as today plus `streaming` and `durationMs`.

*Why:* decided with the user. Closed by default keeps a long thought from pushing the reply off screen.

#### D17. Confirm and Decline stay native buttons carrying the marker

The `Button` primitive renders React Aria's `Button`, which renders a native `<button>`; `confirmProps` /
`declineProps` are spread on it. Core's listener and `REFIRE_MS` cover the rest. The existing
`confirm-in-chat.browser.test.tsx` is the proof and must pass unchanged in behaviour.

*Why:* R-PRIM-4. No change to core.

#### D18. Source that reads markup is moved into hooks and made part-based

`dock.tsx`'s class query becomes `[data-wa-part="composer"]` (which also fixes it under `unstyled`); the adapter
switcher's `[role="radio"]` query disappears (React Aria's RadioGroup owns roving focus); `shared.tsx`'s `closest`
stays. `run-agent.ts:113` is untouched.

#### D19. The message list uses Message Scroller's behaviour

`hooks/use-message-list.ts` owns stick-to-bottom, the jump button's visibility and anchoring a new turn; it wraps
the vendored scroller's behaviour (or `@shadcn/react/message-scroller` if the aria registry's component depends on
it). `role="log"` and `aria-live="polite"` stay on the same part.

### UX

#### D20. The review is written first and feeds the area phases without blocking them

`notes/ux-review.md` in this change records findings per area (shell, messages, composer, thoughts and tools,
voice, selection, catalog) with a severity and the fix. The area phases start from the list already in the
proposal and design; they pick up `notes/ux-review.md` if it exists when they start and otherwise the leftovers
are applied in the last phase. Known fixes, decided now:

- Every icon-only button has a tooltip with its accessible name; targets are 32 px (44 px at phone width).
- Hover styles only inside `@media (hover: hover)` (two rules leak today).
- Send and Stop are one control in one place; while a catalog question waits, the composer's placeholder says so.
- The working indicator is a spinner with a visible label, not three dots; same `role="status"`.
- A tool row's title is a sentence ("Running Add to cart", "Add to cart failed"); state is never colour alone.
- Voice: mic, read-aloud and voice mode share pressed, busy and disabled looks from the state tokens; focus
  hand-over between Start and End is kept.
- The adapter switcher is a RadioGroup, the model picker a Select with typeahead.

## Risks / Trade-offs

- [Bundle size grows by the inlined React Aria parts] → only the imported components are bundled; measure
  `dist/index.js` and `dist/ui.js` before and after, and set a budget at the measured size in the last phase.
- [Compiled utilities collide with an app's Tailwind] → `prefix(wa)` plus the `.wa-chat` scope; a test loads the
  stylesheet beside an unprefixed Tailwind build.
- [Unlayered utilities and specificity: a utility under `.wa-chat` outranks an app's single-class override] →
  `classNames` already adds the app's class on the same element; the build wraps the scope in `:where(.wa-chat)`
  so utilities keep one-class specificity and a later app rule wins, while still beating element rules.
- [React Aria's press handling and core's confirm gate] → covered by `REFIRE_MS`; `confirm-in-chat` tests run
  against the new buttons.
- [Five sessions editing one package] → disjoint file ownership per phase; shared files (`types.ts`, `parts.ts`,
  `tokens.ts`, `tokens.css`, message catalogs) are changed in phase 2 only, with everything later phases need.
- [Tests not run between phases] → each phase type-checks only what it touched; all suites run once at the end,
  where failures are fixed before the pull request.
- [DGA's dark values are shipped but undocumented by DGA] → stated in the docs; contrast pairs tested (R-THEME-5).
- [A stored conversation's thoughts have no duration] → the row falls back to the "Show thinking" label.

## Migration Plan

Nothing for apps to do. `chat.css` keeps its path; props, parts and variables hold. Apps that select by the order
of elements inside a tool card or the composer should select by part name instead (release note). Rollback is
reverting the pull request: no data or wire format changes.

## Open Questions

- Whether the hooks should become public in a later release (does not affect this change).
