# Group 4: Text selection (handoff, turns 1 and 2)

Sections 1 to 6 are turn 1's; section 7 is turn 2 (what was applied), section 8 what is left.

## 1. Tasks

- 4.1 done as a desk check (the build is deferred): `::highlight(wa-quote)` parses in Lightning CSS 1.33.0 with no
  warning; the rule stays in `chat.css`. Outcome, command and what the final `next build` must confirm:
  `notes/selection.md`.
- 4.2 done: `packages/chat/src/selection/**` (capture, quotable filter, watcher). Browser tests in
  `test/text-selection.browser.test.tsx` (prop off, closed, opened with a selection, password, card number,
  `data-agent-sensitive`, `data-agent-no-quote`, the chat's own text, across a boundary, whitespace, image only, page
  textarea, open shadow root). The `<AgentChat>`-level "no listener with the prop off" test is turn 2 (needs the prop).
- 4.3 done: `QuoteButton.tsx`, `selection/place.ts`; tests: selection and focus untouched until the press, popover
  open, collapse hides, scroll-out hides, touch (no button while the handles move, then below the last line inside
  the viewport). Placement unit tests in `test/selection.test.ts`.
- 4.4 done: `selection/shortcut.ts`; tests: default, nothing selected (not swallowed), `shortcut: false`, custom combo.
- 4.5 partly: chip state, `QuoteChip.tsx` (`QuoteChip`, `QuoteChips`, `SentQuotes`), limits, duplicates, Backspace,
  live region, tests on a harness. Missing (turn 2, shared files): the chips in `Composer`, "Send needs text" test in
  the real chat, strings, parts, `ChatComponents` entries, CSS.
- 4.6 done: `selection/highlight.ts`; tests: marked while the chip exists, cleared on remove and `clear()`, passage
  removed (no throw, chip keeps text), no `Highlight` (works, no throw). The CSS rule is turn 2.
- 4.7 done: `server/quotes.ts` (new), `handler.ts` (`convertDataPart`, `quotes: hasQuotes(messages)`),
  `web-agent.ts` (`quotes` option), `system-prompt.ts` (`quoted` param, `QUOTES_NOTE` last). `validate.ts` needed no
  change (group 1's schema already caps 8 quotes and 2,000 characters). Tests: `test/quotes-handler.test.ts`.
- 4.8 turn 2 (MessageList; `SentQuotes` is ready).
- 4.9 turn 2 (telemetry).
- 4.10 partly: `packages/testing/src/matchers/to-have-quote.ts` and `packages/testing/test/to-have-quote.test.ts`
  (registers the matcher locally, so it holds before turn 2). `user.select` and the matcher's registration: turn 2.
- 4.11 turn 2 (prop on `AgentChatProps`; the registry block after group 12).
- 4.12 partly: `docs/more/text-selection.mdx` and snippets. Rows in the reference pages, `docs/security/redaction.md`,
  `meta.ts`: turn 2.
- 4.13 done (written as if the prop existed): `examples/ecommerce/src/root.tsx` (`textSelection`),
  `examples/ecommerce/e2e/quote-selection.spec.ts`.
- 4.14 deferred (orchestrator).

Run: only `pnpm --filter @webmcp-agents/chat typecheck` and `... testing typecheck` (section 5). Note: `pnpm --filter
… typecheck` ran pnpm's install check first ("Already up to date": nothing changed).

## 2. Files

Created:
- `packages/chat/src/selection/{index,types,quotable,capture,quotes,highlight,shortcut,place,watcher,use-text-selection}.ts`
- `packages/chat/src/components/QuoteButton.tsx`, `packages/chat/src/components/QuoteChip.tsx`
- `packages/chat/src/server/quotes.ts`
- `packages/chat/test/{text-selection.browser.test.tsx, selection.test.ts, quotes-handler.test.ts}`
- `packages/testing/src/matchers/to-have-quote.ts`, `packages/testing/test/to-have-quote.test.ts`
- `docs/more/text-selection.mdx`; `docs/_examples/chat/{text-selection.tsx, text-selection-shortcut.tsx, no-quote.tsx, quote-chip.tsx}`,
  `docs/_examples/testing/text-selection.browser.test.tsx`
- `examples/ecommerce/e2e/quote-selection.spec.ts`
- `notes/selection.md`, this note

Changed: `packages/chat/src/server/{handler.ts, web-agent.ts, system-prompt.ts}`, `examples/ecommerce/src/root.tsx`.

## 3. Public surface

### `<AgentChat textSelection>` (turn 2 adds it to `AgentChatProps`)

```ts
textSelection?: boolean | TextSelectionOptions;   // default off
interface TextSelectionOptions {
  shortcut?: string | false;   // default "Alt+Shift+Q"; "Ctrl+Shift+K", "Cmd+Option+1", "Ctrl+Enter"…; false = none
}
```

### `packages/chat/src/selection` (internal module; exports for the index in section 7)

```ts
useTextSelection(o: { textSelection?: boolean | TextSelectionOptions; open: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>; t: Translate }): TextSelectionControls
interface TextSelectionControls {
  enabled: boolean;
  quotes: readonly PendingQuote[];          // in order
  inputs: QuoteInput[];                     // for session.send(text, { quotes })
  offer: QuoteOffer | null;                 // null: no button
  quote(): void;                            // the button's press: add, focus the box
  remove(id: string): void;                 // a chip's remove: remove, focus the box
  onComposerKeyDown(e): boolean;            // Backspace at the start of an empty box → removes last; true = handled
  clear(): void;                            // after send / new chat; clears the highlight
  notice: string | null;                    // visible note: limit or duplicate
  announcement: string;                     // the live region's text (alternates a U+200B so a repeat is re-read)
  selectionPending(): boolean;              // a quotable selection exists now (sync)
}
interface PendingQuote extends QuoteInput { id: string }
interface QuoteOffer { rect: { top; right; bottom; left }; touch: boolean; rtl: boolean }
type QuoteRefusal = "limit" | "duplicate";
placeQuoteButton(offer, size: { width; height }, viewport?): { x; y }    // pure; exported for replacements
readSelection(doc?, roots?): Captured | null
quotableText(range: Range): { text; segments; partial }
isExcluded(node: Node): boolean
NO_QUOTE_ATTR = "data-agent-no-quote"
QUOTE_HIGHLIGHT = "wa-quote"; setQuoteHighlight(ranges); clearQuoteHighlight(); supportsQuoteHighlight()
DEFAULT_QUOTE_SHORTCUT = "Alt+Shift+Q"; parseShortcut(s): Shortcut | null; matchesShortcut(e, s)
addQuote(quotes, text, path?) → { ok: true; quotes; quote } | { ok: false; quotes; reason: "limit" | "duplicate" | "empty" }
clipQuote(text) → { text; shortened }; toQuoteInputs(quotes)
watchSelection({ doc?, shortcut, onOffer, onShortcut }): { current(); stop() }; TOUCH_SETTLE_MS = 400
```

Behaviour: listeners (`pointerdown`/`pointerup`/`pointercancel`/`keyup`/`keydown` capture, `selectionchange`,
`scroll` capture, window `resize`) exist only while on and open. Events from inside `[data-web-agents-ui]` are ignored.
Mouse: hidden while dragging, read on pointerup. Keyboard/script: read 120 ms after `selectionchange`, or on keyup.
Touch: hidden on each change, shown 400 ms after the last. Scroll/resize: follows, hidden out of view. Shortcut:
`keydown` capture, `e.code` for letters/digits, exact modifiers; with nothing quotable it neither prevents nor stops
the event. A quote's `source.path` is `location.pathname`.

### Components

```ts
// QuoteButton.tsx
function QuoteButton(p: { offer: QuoteOffer | null; quote(): void }): JSX | null
interface QuoteButtonProps { offer: QuoteOffer; quote(): void; label: string; holdProps: HoldSelectionProps }
interface HoldSelectionProps { onPointerDown(e): void; onMouseDown(e): void }   // both preventDefault
// QuoteChip.tsx
function QuoteChip(p: { quote: QuoteInput; remove?: () => void })
interface QuoteChipProps { quote: QuoteInput; remove?: () => void; removeLabel: string; shortenedLabel?: string }
function QuoteChips(p: { quotes: readonly (QuoteInput & { id })[]; remove(id); notice: string | null; announcement: string })
function SentQuotes(p: { quotes: readonly QuoteInput[] })     // a sent message's quotes, no remove buttons
quoteExcerpt(text): string                                     // first 40 chars, one line, "…"
```

Built-in button: `<button type="button" popover="manual" data-wa-part="quoteButton" data-touch>` + `Icon "quote"` +
the label, inline `position: fixed; inset: auto; margin: 0; left/top` (measured, clamped), `visibility: hidden` until
measured; without the Popover API `z-index: var(--wa-chat-z, 2147483000)`. Built-in chip: `<li data-wa-part="quoteChip"
data-shortened data-sent>` with `quoteText` (`dir="auto"`), `quoteShortened`, `quoteRemove` (aria-label + title);
list `<ul data-wa-part="quotes" aria-label=quote.list>`; `quoteNotice` `<p>`; live region `announcer` `role=status`.

### Parts (new, turn 2 adds them to `CHAT_PARTS`)

`quoteButton`, `quotes`, `quoteChip`, `quoteText`, `quoteShortened`, `quoteRemove`, `quoteNotice`.

### Strings (`quote.*`, turn 2)

| key | type | en | ar | es |
|---|---|---|---|---|
| `quote.button` | string | Quote in chat | اقتبس في المحادثة | Citar en el chat |
| `quote.list` | string | Quoted passages | المقاطع المقتبسة | Pasajes citados |
| `quote.remove` | `Message<{ quote: string }>` | Remove quote: {quote} | إزالة الاقتباس: {quote} | Quitar cita: {quote} |
| `quote.shortened` | string | Shortened | مختصر | Recortado |
| `quote.added` | string | Quote added. | أُضيف الاقتباس. | Cita añadida. |
| `quote.removed` | string | Quote removed. | أُزيل الاقتباس. | Cita quitada. |
| `quote.limit` | `Message<{ max: number }>` | You can quote up to {max} passages in one message. | يمكنك اقتباس {max} مقاطع كحد أقصى في الرسالة الواحدة. | Puedes citar hasta {max} pasajes en un mensaje. |
| `quote.duplicate` | string | That passage is already quoted. | هذا المقطع مقتبس بالفعل. | Ese pasaje ya está citado. |

### Token (turn 2)

`color.quoteHighlight` → `--wa-chat-color-quote-highlight` (default `Mark`). Read by the page-level
`::highlight(wa-quote)` rule, so a page sets it on `:root` (chat-root values do not reach page text). Chips and button
use existing tokens only.

### Server

```ts
// packages/chat/src/server/quotes.ts
QUOTE_DATA_PART = "data-quote"; QUOTES_NOTE: string
escapeQuoted(s)          // & < > " → entities
quotePagePath(p): string | undefined   // "/…" only, not "//" or "/\", same origin after parsing; pathname only, ≤200
quoteBlock(data): string               // <quote page="/p" shortened="true">escaped</quote>; control chars removed
convertQuotePart(part): TextPart | undefined   // passed as createAgentUIStream({ convertDataPart })
hasQuotes(messages): boolean
buildSystemPrompt(base, path?, instructions?, delegation = false, skills?, quoted = false)   // QUOTES_NOTE last
ToToolLoopAgentOptions.quotes?: boolean   // default false
```

The model sees, per user message: one text part per quote (`<quote …>…</quote>`), then the person's text part.

### Testing kit

`toHaveQuote(expected: string | RegExp | asymmetric)` on an `AgentMessage`, an `AgentMessage[]` (last user message)
or an `Element` (its `[data-wa-part="quoteChip"]`, text from `quoteText`). Failure: `Expected <source> to carry a
quote matching … Its quotes: 1. "…"` or `(none)`; bad input: `toHaveQuote takes a message (AgentMessage), …`.

## 4. Choices and deviations

- `server/quotes.ts` is a new file (D20 names no file): the conversion, escaping and path check in one place.
- `"` is escaped too (D20 says `&`, `<`, `>`): a quote must not be able to leave the `page` attribute.
- The page keeps only its pathname (no query or fragment), capped at 200, like `samePagePath`; the path is parsed
  (percent-encoded) before escaping.
- A shortened quote carries `shortened="true"` on its block, and `QUOTES_NOTE` explains it ("the model is told so").
- `QUOTES_NOTE` goes last in the system prompt so everything before it is the prompt without quotes (cached prefix).
- The validation (8 quotes, 2,000 chars, 400) was already group 1's schema; `validate.ts` is unchanged.
- The highlight marks only the quoted stretches (one range per text node) when part of a selection was excluded, so
  it never marks text the quote left out.
- The opening-with-a-selection scenario: `AgentChat` focuses the composer on open, which drops the page's selection.
  Turn 2 skips that focus while `selectionPending()` (section 7). Focus moves on the press instead.
- A visible note for the limit and for a duplicate (`notice`), besides the announcement; `quote.duplicate` is a string
  design.md does not list.
- RTL: the button sits after the selection's end in the text's direction (`rtl` on the offer).
- Composed ranges: a selection whose two ends sit in different trees (crossing into a shadow root) falls back to the
  document's range, which does not see into the shadow root. A selection wholly inside one open shadow root works.
- One page-wide highlight name (`wa-quote`): two chats with text selection on one page would share it.

## 5. Unverified or fragile

- Typecheck: `@webmcp-agents/testing` passes. `@webmcp-agents/chat` fails only on the pending shared-file edits:
  `quote.*` keys (`MessageKey`), the parts (`ChatPart`), `ChatComponents.QuoteButton` / `.QuoteChip`, `IconName "quote"`
  (in `QuoteButton.tsx`, `QuoteChip.tsx`, `use-text-selection.ts`). `examples/ecommerce`, `docs/_examples` will fail
  on `textSelection` / `user.select` / `toHaveQuote` / `ChatComponents["QuoteChip"]` until turn 2. Not run.
- `quotes-handler.test.ts` assumes the AI SDK keeps each converted data part as its own text part in the user
  message (no merge of adjacent text parts). If it merges, assert on the joined text instead.
- Browser tests set selections with `setBaseAndExtent` (a `selectionchange` follows); the shadow-root test dispatches
  an untrusted composed `keyup` to hand the roots over; the touch test dispatches untrusted `PointerEvent`s with
  `pointerType: "touch"` (the watcher does not check `isTrusted`; only the button's press must be a real click).
- The scroll-out test scrolls the window 3,000 px; the viewport must be shorter than that.
- `userEvent.keyboard("{Alt>}{Shift>}Q…")` must produce `code: "KeyQ"`.
- The e2e skips the mobile project (the open panel covers the description on a phone); its triple-click relies on
  Chrome keeping the selection while the panel is open on desktop.
- `to-have-quote.test.ts` declares `toHaveQuote` on Vitest's `Matchers` locally; once turn 2 adds it to
  `WebAgentsMatchers`, delete that local `declare module` and `expect.extend` (they would duplicate).

## 6. Dependencies

None.

## 7. Turn 2: applied

Nothing was run except the typechecks (all clean): `tsc -p tsconfig.json` in packages/chat, packages/testing and
packages/telemetry, and `pnpm registry:typecheck` (group 12's seven missing-key errors are gone too). No tests, builds,
lint, docs check, `generate-partials.mjs` or install.

- Catalog (`customize/types.ts`, `en.ts`, `locales/ar.ts`, `locales/es.ts`): the `quote` group, plus group 12's
  `voice.mic.discard` and `voice.device.{label,menu,default,unnamed}` with their values. The device `label` and
  `unnamed` are typed `Message<{ device }>` / `Message<{ number }>` (plain strings still fit), not `string`.
- `customize/parts.ts`: `quoteButton`, `quotes`, `quoteChip`, `quoteText`, `quoteShortened`, `quoteRemove`,
  `quoteNotice`. `customize/tokens.ts`: `color.quoteHighlight`. `components/icons.tsx`: `quote`.
- `ChatComponents.QuoteButton` / `QuoteChip`; the `Composer` component props gain `quotes?: ReactNode` (the chips)
  and `onQuoteKeyDown?` (call it first in the box's keydown).
- `chat.css`: the private alias `--wa-chat--color-quote-highlight: var(--wa-chat-color-quote-highlight, Mark)` in
  `.wa-chat` (chat-css.test requires every token read through one), the chip and button rules, and
  `::highlight(wa-quote)` reading the public name with `Mark` as fallback. 4.1's desk check: the rule stays in chat.css.
- `Composer.tsx`, `AgentChat.tsx` (`textSelection` prop), `MessageList.tsx` (`SentQuotes` first in a user message's
  body: 4.8). Opening the chat with a selection on the page does not focus the box (`selectionPending()`).
- `selection/place.ts`: `placeQuoteButton(offer, size, viewport?, avoid?)` tries after the end, the other side, below,
  above (touch: below, above) and takes the first that covers no `avoid` box; none free gives `hidden: true`.
  `QuoteButton` gets `avoid` (the open panel's box) and is `visibility: hidden` while hidden.
- Voice decision (4.10 / item 3): the listeners and the shortcut are off while voice mode runs
  (`open && voiceState === "idle"`), so no button over its controls and Alt+Shift+Q does nothing then; chips already
  added stay. Dictation fills the box and goes through the same send, so its chips go with it. The button's press
  prevents `pointerdown` / `mousedown` (never takes focus), and never sits over the panel (mic, voice button). A voice
  turn itself (`context.send`) does not carry pending chips: they wait for the next typed or dictated send.
- Index exports: `QuoteButton`, `QuoteChip`, `QuoteChips`, `SentQuotes`, `quoteExcerpt`, `useTextSelection`,
  `placeQuoteButton`, `QUOTE_HIGHLIGHT`, `NO_QUOTE_ATTR`, `DEFAULT_QUOTE_SHORTCUT` and the types `HoldSelectionProps`,
  `QuoteButtonProps`, `QuoteChipProps`, `QuoteChipsProps`, `PendingQuote`, `PlaceRect`, `QuoteButtonPlace`,
  `QuoteOffer`, `TextSelectionControls`, `TextSelectionOptions`, `UseTextSelectionOptions`. `supportsQuoteHighlight`
  was removed (test-only, Knip).
- Testing kit: `toHaveQuote` registered in `matchers.ts` (type on `WebAgentsMatchers`), the local registration in
  `test/to-have-quote.test.ts` removed; `user.select(text, { within?, offer? })` in `fake-user.ts`, `SelectOptions`
  exported from the index; kit test in `test/kit.browser.test.tsx`.
- Telemetry (4.9): no code change. Quote parts reach the model as text through the server's `convertDataPart`, so the
  AI SDK spans record them only with `recordInputs`, through the layer's redactor. `packages/telemetry/test/quotes.test.ts`
  (Node): content off, no quote text, page path or `<quote` in any span or event; content on, the quote is recorded
  and the card number in it masked.
- Registry (4.11): `registry/default/agent-chat/agent-chat.tsx` takes `textSelection`, on `useTextSelection`; its own
  shadcn chips (`QuoteChipList`, `QuoteItem`), button (`QuoteSelectionButton`: `popover="manual"`, placed by
  `placeQuoteButton` away from the panel's box, press held) and a `<style>` with the `::highlight` rule; sent quotes
  read from `data-quote` UI parts above the bubble's text; off while voice mode runs; Backspace removes the last chip.
  Test: `registry/test/text-selection-block.test.ts` (SSR + source + `placeQuoteButton`). Not copied to examples/nextjs.
- Chat integration test: `packages/chat/test/text-selection-chat.browser.test.tsx` (no prop, no listener; closed,
  nothing; selection before open is offered and kept; quote alone cannot send; send carries quotes, chips and mark
  go; sent quotes above the words survive a reload; sentinel catalog check; dictated message sends its chips; voice
  mode: no button, no shortcut; the button never covers the panel).
- Docs: rows in `reference/chat/agent-chat.md` (+ a `TextSelectionOptions` table), `chat-components.md`,
  `chat-parts.md`, `chat-messages.md` (quote.*, voice.device.*, voice.mic.discard); new
  `reference/chat/use-text-selection.md` + its README row; `reference/testing/to-have-quote.md`, its README row, the
  `select` row in `reference/testing/user.md`; "Quotes" section in `security/redaction.mdx` (the brief said `.md`: the
  file is `.mdx`); `"text-selection"` in `more/meta.ts`; `TextSelectionOptions` in `OPTION_TYPES`
  (`apps/docs/scripts/check-docs.mjs`). `security/limits.mdx` already says quotes over the caps get a 400.
  `knip.json` needed nothing (every `docs/_examples` file is an entry).

## 8. Left for the orchestrator

- `node apps/docs/scripts/generate-partials.mjs`: chat.css gained a token (`color-quote-highlight`) and
  `docs/reference/testing` gained `to-have-quote.md`, so both partials are stale until it runs.
- The registry copy into `examples/nextjs/components/web-agents/` (agent-chat.tsx changed).
- Then `pnpm check`. Fragile spots: `user.select` relies on a trusted `{Shift}` press ending the selection for the
  watcher; the overlap test in the chat suite accepts a hidden button in the ~414 px viewport (the panel can fill it);
  the reload test assumes `storageKey` restores into sessionStorage and that `afterEach` `sessionStorage.clear()` is
  enough; the registry SSR test renders `AgentChatBlock` with `mockAdapter` in Node.

## 9. Review fixes (after turn 2)

All four defects were real; each is fixed with a test. Typechecks clean: chat, testing, telemetry, local-agent
(`pnpm --filter @webmcp-agents/local-agent typecheck`) and `pnpm registry:typecheck`. Nothing run otherwise.

1. On-device adapter dropped quotes. The pure formatting moved to `packages/chat/src/quote-format.ts`
   (`QUOTES_NOTE`, `escapeQuoted`, `quotePagePath`, `quoteBlock`, new `quoteBlocks(quotes, budget?)`), re-exported from
   the isomorphic `@webmcp-agents/chat/agent` entry (one line in `src/agent.ts`). `server/quotes.ts` and
   `server/system-prompt.ts` import it from there (no second copy; the server-only `cleanText` is not used for quotes
   now, the module strips the same control characters). Dependency direction holds: local-agent already has chat as a
   peer; it now imports `/agent` at runtime (no widget, no DOM), tsdown keeps peers external.
   `packages/local-agent/src/prompt.ts`: `userTurnText` puts the blocks before the words; `toChatTemplateMessages`
   gives the newest message's quotes `QUOTE_BUDGET` 4,000 characters (about 1,000 tokens) and earlier ones 600,
   cut evenly and marked `shortened="true"`; `buildLocalSystemPrompt({ quoted })` appends `QUOTES_NOTE`.
   `loop.ts`: when the prompt still does not fit after fewer tools and dropping older turns, the newest message's
   quotes are cut to `MIN_QUOTE_BUDGET` 800 and the fit retried; only then the existing "too long for the on-device
   model" error. The person's words are never cut. Tests: `packages/local-agent/test/quotes.test.ts` (same blocks as
   `quoteBlock`, escaping, rule only when quoted, 8×2,000 within budget, earlier share, the loop sends quote + rule,
   shrink-then-run, still too long → error) and `quoteBlocks` cases in `packages/chat/test/quotes-handler.test.ts`.
   Docs: `docs/more/text-selection.mdx` says quotes work with both adapters and what the budget does.
2. Touch button back mid-drag: `watcher.ts`'s touch branch now calls `hide()` (clears `captured`), so a scroll or
   resize during a handle drag offers nothing until the selection settles. Test in `text-selection.browser.test.tsx`.
3. Touch placement above the line: `place.ts` never flips above on touch; with no room below it pins the button to the
   bottom edge, moved sideways off the selection's end (its line and handles) when it would cover it; if `avoid`
   leaves no place it is hidden, never above. Unit tests in `test/selection.test.ts`.
4. Placement over the chat: new `libraryUIRects(doc, except)` (exported) returns every `[data-web-agents-ui]` host's
   box except the one holding the button; `QuoteButton` and the registry block add it to `avoid`, and `AgentChat`
   now also passes the launcher's box with the panel's. Tests: unit (selection ending left of a panel), browser (a
   second host beside the selection), registry source check. (Turn 2 had already avoided the open panel; this
   widens it to the launcher and other hosts.)

4.9 telemetry: `packages/telemetry/test/quotes.test.ts` covers content recording off (no quote text, page path or
`<quote` in any span name, attribute or event) and on (quote recorded, card number masked).

Still for the orchestrator: as section 8 (generate-partials, the nextjs copy, `pnpm check`). The registry block
changed again, so copy it after this.

## 10. Fix pass (tests)

All passing twice: chat `no-hardcoded-strings`, `chat-css`, `text-selection`, `text-selection-chat`, `voice-mode`,
`selection`, `quotes-handler`; local-agent `quotes`. Chat and local-agent typecheck clean.

- "prop off: no selectionchange listener" (both files): no listener of ours. React DOM adds its own `selectionchange`
  on the document with the first root it creates (for `onSelect`). Test fix: a React root mounted and gone before the spy
  (`warmUpReactDom`, a plain `createRoot`: a vitest-browser-react `render().unmount()` broke later renders in the file).
- Quote-button timeouts (6): code fix. A selection made while focus sat in the chat's own message box was read as a field
  selection of that box (excluded, so nothing was offered). `fieldSelection` (capture.ts) now ignores a focused field
  inside library UI (`inLibraryUI`, quotable.ts) and reads the page's selection.
- local-agent quotes (2): test fix. The fake provider kept a reference to the loop's `turns`, which the loop appends to
  after the call; it now records a `structuredClone` of the messages.
- chat-css: the voice groups' `max-inline-size: 16rem` (`.wa-chat__mic-status`, `.wa-chat__voice-status`) → new token
  `--wa-chat--size-status-max` (`--wa-chat-size-status-max`, default 256px). chat.css changed: partial to regenerate.
- no-hardcoded-strings: (a) "Pay" was the starter suggestion made from the test's own `pay_now` description: page text,
  added to ALLOW (longest-first order). (b) The test confirmed `pay_now`, after which `canRestoreTo` rightly hides every
  restore control (a committed action), so "restore idle" never came: it now presses Decline (both buttons' strings
  still checked). (c) `voice*`, `cutShort`, `quote*` parts never render without an engine / `textSelection`: excluded
  like `mic*` / `readAloud*`, each with its own sentinel test that also asserts every part renders (new test at the end
  of voice-mode.browser.test.tsx; text-selection-chat's sentinel test now reaches a shortened chip and the limit notice).

## 11. Fix pass (e2e)

`examples/ecommerce/e2e/quote-selection.spec.ts` "select a product description…": product fix. Chrome's triple click on
the description ends the range inside the quantity stepper (`<div button-group>:1`), past shadcn's `Label` "Quantity",
which is `select-none`: the browser leaves that text out of the selection (`toString()` is the description alone), but
`quotableText` took every intersecting text node. `rendered` (quotable.ts) now skips text under `user-select: none`
(`unselectable`: the nearest ancestor with a non-`auto` value decides). The spec is unchanged. New browser test in
text-selection.browser.test.tsx (fails without the fix). Ecommerce e2e: 54 passed, 2 skipped.
