# Tasks

Order: the review and the foundation first (groups 1 and 2), then five areas that touch disjoint files and are
built in parallel (3 to 7), then integration (8). `design.md` decides how (D-numbers); `specs/` decides what
(R-numbers).

One session per group. A group writes its code, TSDoc, tests and docs, and verifies with the narrow type-check of
the package (`pnpm --filter @webmcp-agents/chat typecheck`, one at a time, with a timeout). No group runs the full
test suite or `pnpm check`, and no group waits on a later group or on anything outside the repository: the one
gate is group 8, where every suite runs and failures are fixed. Groups 3 to 7 edit only the files they own; the
shared files (`customize/types.ts`, `parts.ts`, `tokens.ts`, `styles/tokens.css`, `locales/*`) are changed in
group 2 only.

Code style for every group (D7): a component file is markup that consumes a hook; logic lives in
`src/hooks/use-<name>.ts`; TSDoc on every export and option; nothing is used that does not exist in the code base.

## 1. UX review (D20)

- [x] 1.1 Run the four example apps and walk the chat on desktop and phone width, in English and Arabic, light and dark: open and close, send, stop, restore, suggestions, model and adapter switch, download offer, error and retry; verify each finding is written in `notes/ux-review.md` with area, severity, what happens, and the fix
- [x] 1.2 Review thoughts, tool calls, sub-agent runs and a confirm-gated tool (confirm in chat, decline, confirm on the page): what is shown while running, on failure and while waiting; verify the findings are in the note under "Thoughts and tools"
- [x] 1.3 Review dictation, read-aloud and voice mode (start, mute, end, consent and download cards) and the text-selection quote button and chips, by mouse, keyboard and touch; verify the findings are in the note under "Voice" and "Selection"
- [x] 1.4 Review the eight catalog components by keyboard and with a screen reader's accessibility tree (`read_page` / agent-browser snapshot); verify the findings are in the note under "Catalog", and that the note ends with a table of fixes per group (3 to 7)

## 2. Foundation (R-PRIM-1, R-PRIM-2, R-CHAT-3, R-THEME-3; D1 to D12, D15)

- [x] 2.1 `packages/chat/package.json`: add devDependencies `react-aria-components`, `class-variance-authority`, `tailwindcss`, `@tailwindcss/node`; `tsdown.config.ts`: bundle them (`deps.alwaysBundle`), drop the `chat.css` copy, add the `themes/dga` entry and its `exports` key with the source condition (D2, D13); verify `pnpm install` leaves no new `dependencies` or `peerDependencies` in the package
- [x] 2.2 `src/styles/tokens.css`: move the token block, dark rules, 0.4.0 names, RTL helpers, keyframes, dock rules and the highlight rule out of `src/chat.css` unchanged (D5); verify a diff shows the moved declarations are identical
- [x] 2.3 `src/styles/chat.tailwind.css` with the unlayered imports, `prefix(wa)`, `@source` and the `@theme` mapping onto `--wa-chat--*` (D4); `scripts/build-css.mjs` compiling to `dist/chat.css` (and `src/styles/chat.css` in watch mode, gitignored), failing on `@layer` and on a selector outside `:where(.wa-chat)` other than the documented page-level rules; wire it into `build` and `dev`; verify `node scripts/build-css.mjs` writes a file with no `@layer`
- [x] 2.4 `src/primitives/cn.ts` and the primitives of D1, vendored from the shadcn aria registry into a scratch folder and moved in, each with a header naming its source, TSDoc on every export, icons from `components/icons.tsx`; verify `pnpm --filter @webmcp-agents/chat typecheck` passes and no file imports `lucide-react`
- [x] 2.5 State tokens (D10): add the keys to `styles/tokens.css` with defaults that reproduce today's computed look, to `THEME_GROUPS` in `customize/tokens.ts` and to `ChatTheme` in `customize/types.ts`, with TSDoc per key; add the six variables the stylesheet reads but a theme could not set; verify a unit test in `test/customize.test.ts` shows each new key becomes its variable through `themeToCssVars`
- [x] 2.6 `customize/theme.ts`: `extendChatTheme(base, ...overrides)` with TSDoc, exported from `src/index.ts` (D11); verify unit tests cover a flat override on a schemed base, a dark-only override, and group-level merge (R-THEME-3)
- [x] 2.7 Forced scheme (D12): `color-scheme` on the root and under the forced and dark rules, the `forced-colors` and `prefers-contrast` blocks in `tokens.css`; verify a test in `test/theme.browser.test.tsx` for a schemed theme under a dark ancestor with `colorScheme="light"` is written (R-CHAT-11)
- [x] 2.8 `customize/parts.ts` and `customize/types.ts`: add the new part names and the new `ChatComponents` slots of D15 with TSDoc; `locales/en|ar|es`: add `reasoning.thoughtFor` (plural) and every string groups 3 to 7 need (tool row sentences, working label, tooltips) per the review's known fixes; verify `pnpm konsistent` still finds each locale's export and the typecheck passes
- [x] 2.9 The pattern example (D7, D8): rebuild `components/Composer.tsx` as markup on `input-group` + `button` primitives with `hooks/use-composer.ts` holding its logic, the slot wrapper passing the hook's result to `components.Composer` with its existing prop type; unit test `test/use-composer.test.ts`; verify Enter, Shift+Enter, IME composition and Stop are covered by the hook's test (R-PRIM-5)
- [x] 2.10 Lint for the style (D7): the `konsistent.json` component ↔ hook rule with its two exceptions, and the Biome `noRestrictedImports` override for `src/components/**`, `src/ui/components/**`, `src/primitives/**`, scoped to files already rebuilt through an `includes` list that groups 3 to 6 extend; verify `pnpm exec konsistent validate` accepts the config
- [x] 2.11 `scripts/check-build.mjs`: the `/ui`-only primitive check (D3); `test/chat-css.test.ts`: point the rules at `tokens.css`, the component sources and the compiled file (D5); `apps/docs/scripts/generate-partials.mjs`: read `styles/tokens.css`; verify `node apps/docs/scripts/generate-partials.mjs` rewrites `docs/_partials/chat-tokens.mdx` with the new rows
- [x] 2.12 Docs: `docs/reference/chat/extend-chat-theme.md` (the reference template), and the state-token and forced-scheme sections of `docs/more/chat-theming.mdx` and `docs/reference/chat/chat-theme.md`; verify the new page is in its folder's `meta.ts`
- [x] 2.13 Commit the group on `feat/chat-ui-shadcn-aria`; verify `git status` is clean and `pnpm --filter @webmcp-agents/chat typecheck` passes

## 3. Shell, messages and composer (R-PRIM-3, R-PRIM-5, R-PRIM-6; D6 to D8, D18, D19)

- [x] 3.1 `components/AgentChat.tsx` + `hooks/use-chat-shell.ts` (open state, Escape, host attributes, announcer, theme CSS): header, launcher, panel, empty state, error and restored note as markup on primitives, icon buttons with tooltips; verify the typecheck passes and every part name of the old markup is still written
- [x] 3.2 `components/dock.tsx`: move `useDock` / `useSheetInset` and the resize logic to `hooks/`, query the composer by part (D18), `ResizeHandle` as markup + `hooks/use-resize-handle.ts`, replaceable through `components.ResizeHandle`; verify a browser test `test/resize-handle.browser.test.tsx` is written for arrow-key and pointer resizing
- [x] 3.3 `components/MessageList.tsx` + `hooks/use-message-list.ts` on `message-scroller`, `message`, `bubble` (D19); `components/Working.tsx` (spinner + label, `role="status"`) and the jump button, both replaceable; `Restore` + `hooks/use-restore.ts`; verify tests are written for stick-to-bottom, the jump button and a replaced `Working`
- [x] 3.4 `components/Suggestions.tsx`, `AdapterSwitcher.tsx` (RadioGroup, replaceable) + `hooks/use-adapter-switcher.ts`, `ModelPicker.tsx` (Select) + `hooks/use-model-picker.ts`, `DownloadCard.tsx` (progress, buttons) + `hooks/use-download-card.ts`; verify a test is written for one tab stop and RTL arrow keys on the switcher (R-PRIM-3)
- [x] 3.5 Apply this group's rows of `notes/ux-review.md` if the file exists; delete the legacy rules these components used from `src/chat.css`; add the files to the Biome `includes` list; verify no `wa-chat__` selector for these parts is left in any stylesheet source
- [x] 3.6 Update the tests that select these parts by class or order to part names (`agent-chat`, `model-picker`, `agent-session` browser tests); docs: `docs/reference/chat/agent-chat.md` and `chat-parts.md` for the new slots; verify the typecheck of `packages/chat` (tests included) passes
- [x] 3.7 Commit the group on its branch; verify `git status` is clean

## 4. Thoughts, tool calls, sub-agents and confirmation (R-CHAT-12, R-CHAT-13, R-PRIM-4; D15 to D17)

- [x] 4.1 `components/Reasoning.tsx` + `hooks/use-reasoning.ts` on `trace` (D16), rendered by default from `MessageList`'s reasoning branch through one exported render function this group owns (`components/steps.tsx`), `components.Reasoning` still winning; verify tests are written for streaming, finished with a duration, a restored conversation, and no thoughts (R-CHAT-12)
- [x] 4.2 `components/ToolCallCard.tsx` + `hooks/use-tool-call.ts`: the trace row of D15 with the title sentence, states, args and result in `code-block`, the result replaceable through `components.ToolResult`; verify tests are written for running, failed, done and a clamped long result (R-CHAT-13)
- [x] 4.3 The parked confirmation inside the row: open by default, question, "Show on page", Confirm (primary) and Decline on the `button` primitive carrying `confirmProps` / `declineProps` (D17); verify `test/confirm-in-chat.browser.test.tsx` is updated only in its selectors and still covers a real click, a scripted click and Enter (R-PRIM-4)
- [x] 4.4 Sub-agent runs as a nested trace (`NestedRun`), and `components/UICall.tsx` as markup; verify a test is written that a sub-agent's steps render inside its row
- [x] 4.5 Apply this group's rows of `notes/ux-review.md` if the file exists; delete the legacy tool-card and nested rules from `src/chat.css`; add the files to the Biome `includes` list; update `test/v060-compat.browser.test.tsx`'s tool-card order list to the new order (D15); verify the part set assertion in that file is unchanged
- [x] 4.6 Docs: the thoughts row and the trace in `docs/more/chat-theming.mdx`'s "replace a part" section and `docs/reference/chat/chat-parts.md`; verify the typecheck of `packages/chat` passes
- [x] 4.7 Commit the group on its branch; verify `git status` is clean

## 5. Voice and text selection (R-PRIM-3; D7, D20)

- [x] 5.1 `components/MicButton.tsx` and `ReadAloud.tsx` as markup on `button` + `tooltip`, with `hooks/use-mic-button.ts` and `hooks/use-read-aloud-button.ts` wrapping the existing `micButtonProps` / `readAloudProps` builders (which keep their exports and signatures); verify the exported builders' types are unchanged in `dist`-facing `src/index.ts`
- [x] 5.2 `components/VoiceControl.tsx` + `hooks/use-voice-control.ts` (focus hand-over, states), pressed, busy and disabled looks from the state tokens; the three `*Download` components as markup; verify a test is written for focus moving from Start to End and back
- [x] 5.3 `components/QuoteButton.tsx` + `hooks/use-quote-button.ts` (placement, hold handlers), `QuoteChip.tsx` / `QuoteChips` / `SentQuotes` on `badge` + `button`, the list replaceable through `components.Quotes`; verify the selection is kept when the button is pressed (existing test, selectors updated)
- [x] 5.4 Apply this group's rows of `notes/ux-review.md` if the file exists; delete the legacy mic, voice, read-aloud and quote rules from `src/chat.css`; add the files to the Biome `includes` list; update the voice and selection browser tests' selectors; verify the typecheck of `packages/chat` passes
- [x] 5.5 Commit the group on its branch; verify `git status` is clean

## 6. Generated UI catalog (R-UI-11, R-UI-13; D3, D7)

- [x] 6.1 `src/ui/components/shared.tsx`: `Group`, `Paragraphs`, `AnswerNote`, `SafeLink`, `SafeImage` as markup on primitives, `useUI` and the focus logic in `src/ui/hooks/`; verify no primitive from the `/ui`-only list is imported outside `src/ui/**`
- [x] 6.2 `ask-choice` (RadioGroup / CheckboxGroup), `ask-confirmation`, `ask-form` (Field, text field, select, checkbox, linked errors) with `src/ui/hooks/use-ask-choice.ts`, `use-ask-confirmation.ts`, `use-ask-form.ts`; verify tests are written for one tab stop per choice group and for a required field's error being linked and focused (R-UI-11)
- [x] 6.3 `show-list`, `show-card`, `show-table` (Table), `show-details`, `show-notice` (Alert) with their hooks where they hold state; verify `data-answer` attributes and `data-component` are still written (the testing kit reads them)
- [x] 6.4 A test that a catalog holding a component with a built-in's id renders the app's component, and one that a preset's values reach an `ask_form` field (R-UI-13); verify both files exist under `packages/chat/test`
- [x] 6.5 Apply this group's rows of `notes/ux-review.md` if the file exists; delete the legacy `wa-chat__ui-*` rules from `src/chat.css`; add the files to the Biome `includes` list; docs: `docs/reference/chat/` pages of the catalog components where behaviour is described; verify the typecheck of `packages/chat` passes
- [x] 6.6 Commit the group on its branch; verify `git status` is clean

## 7. The DGA preset (R-THEME-1, R-THEME-2, R-THEME-4, R-THEME-5; D13, D14)

- [x] 7.1 `src/themes/dga.ts`: the named scales and `dga(options?)` returning `{ light, dark }` per D13, with TSDoc on the function, the options and each scale, and the source header; verify `test/theme-dga.test.ts` asserts the values of R-THEME-4's scenarios and that `font: false` leaves the font keys out
- [x] 7.2 `test/theme-dga.browser.test.tsx`: the send button's computed colours at rest, hovered, pressed and disabled; the focus ring; the composer's hover border and focus underline; dark; `colorScheme="light"` under a dark ancestor (R-THEME-1, R-THEME-4); verify the file exists and type-checks
- [x] 7.3 A contrast test over the documented pairs in both schemes (R-THEME-5), using the contrast helper the theming tests already use; verify the file exists and type-checks
- [x] 7.4 `scripts/check-build.mjs`: no DGA value reachable from `dist/index.js` (R-THEME-2); `knip.json`: the new entry; verify the check is written beside the catalog-id check
- [x] 7.5 Docs: `docs/more/chat-theme-dga.mdx` (turn it on, the options, the font, what it sets, the statements of D14, a still placeholder to capture later), `docs/reference/chat/dga.md`, a "write your own theme" section in `docs/more/chat-theming.mdx` using `extendChatTheme`, and `docs/_examples/chat/theme-dga.tsx`; add the pages to `meta.ts`; verify the example file type-checks in `@webmcp-agents/docs-examples`
- [x] 7.6 Commit the group on its branch; verify `git status` is clean

## 8. Integration and the gate

- [x] 8.1 Merge the branches of groups 3 to 7 into `feat/chat-ui-shadcn-aria`; delete `src/chat.css` once no rule is left in it; turn the Biome `includes` list into the folder globs; verify `git grep "wa-chat__" packages/chat/src/styles` returns nothing
- [x] 8.2 Apply any row of `notes/ux-review.md` not yet applied; verify each row of its fix table is marked done or "not doing" with a reason
- [x] 8.3 Examples and e2e: update selectors in `examples/*/e2e` that depend on the old nesting; add `theme={dga()}` behind the ecommerce example's Arabic toggle only if the review asks for it, otherwise leave the examples' props alone; verify `pnpm e2e` passes
- [x] 8.4 Measure `dist/index.js` and `dist/ui.js` (min+gz) against v0.7.1, record both in `notes/size.md`, add a `size` script with budgets at the measured values, and wire it into the package's `check` path as core does; verify `pnpm --filter @webmcp-agents/chat size` passes
- [x] 8.5 The consumer check: pack `@webmcp-agents/chat`, install the tarball in a scratch Vite app with only `react` and `react-dom`, import the component and `chat.css`; verify it builds and renders with no missing peer and no Tailwind (R-PRIM-1, R-PRIM-2), and record the result in `notes/consumer-check.md`
- [x] 8.6 Run `pnpm check` (stop `pnpm dev` first), `pnpm e2e` and `pnpm turbo run check-exports`, one at a time; fix what fails; verify all three are green
- [x] 8.7 Live check in agent-browser (software compositing flags) on the four apps: a message with thoughts and a tool call, a gated tool confirmed in the chat and on the page, dictation, voice mode, a quoted selection, the `ask_*` forms, Arabic, phone width, `colorScheme="light"` under a dark page, and `theme={dga()}` in light and dark with every state; verify screenshots are saved under `verification/`
- [x] 8.8 `pnpm changeset` (minor, `@webmcp-agents/chat`) with the release note of the Migration Plan; update `CLAUDE.md`'s `packages/chat` entry and gotchas for the new layout; verify `pnpm check` is still green

## Workflow follow-up

- Sync the delta specs into `openspec/specs/` (`openspec-sync-specs`) and archive the change (`openspec-archive-change`).
- Open the pull request from `feat/chat-ui-shadcn-aria` to `main`. No release is made by this change.
- `pnpm capture` to refresh `docs/media/**` after the merge (needs ffmpeg and, for chat stills, a model key).
