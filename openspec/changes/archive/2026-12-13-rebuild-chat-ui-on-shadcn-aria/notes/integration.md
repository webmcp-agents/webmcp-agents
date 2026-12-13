# Group 8: integration decisions

What the integrator decided on its own, and why. The UX rows' status is in `ux-review.md` ("Status (group 8)").

## Merges

The five branches merged in order (shell, trace, voice, catalog, dga). Conflicts: `docs/reference/chat/chat-parts.md`
(trace's rows kept, with the shell's "You said / Assistant said" and `dir="auto"` text) and `src/chat.css` (both
sides' tool, nested, progress and typing rules dropped; the catalog's `unicode-bidi: plaintext` rule dropped too, as
every component sets `dir="auto"`). Groups 3, 6 and 7 left their notes only in the shared notes folder; they are
copied here as `group-3-shell.md`, `group-6-catalog.md`, `group-7-dga.md`.

## Styles

- `src/chat.css` is gone. What it still held moved to `src/styles/layout.css`, written by part
  (`:where(.wa-chat) [data-wa-part="…"]`): launcher, panel, docked panel, resize handle, composer frame and safe area,
  phone sheet, reduced motion, and a forced-colors border for trace rows (`CanvasText`, `Highlight` while parked).
  `build-css.mjs` compiles tokens.css, then layout.css, then the utilities.
- Dropped with it: `.wa-chat__button` and `.wa-chat__link` (every user is on `buttonVariants` now), `.wa-chat__sr`
  (replaced by `SR_ONLY_CLASS`), `.wa-chat__ui`, `.wa-chat__offline` and `[data-voice-active]` (utilities in place).
  The `wa-chat__*` classes stay on the elements as hooks; they carry no rules.
- Overlays (tooltips, the model list's popover, ask_form's select) render into a new `overlays` part: an empty,
  full-viewport fixed layer after the panel, `pointer-events: none` except on what it holds. React Aria positioned
  them against the chat root, a 0×0 fixed box, which put them off-screen. With `unstyled` there is no layer and they
  render into the root as before. The v0.6 compatibility test allows this one structural part.
- A hovered, focused field keeps its focus border (`data-hovered:not-data-focused:` on the hover rule): Tailwind sorted
  the hover variant after the focus one.

## Tokens and DGA

- New tokens: `color.warning` (#b45309 light, #fbbf24 dark; the notice's warning tone), `radius.send`,
  `size.targetCoarse` (44 px), `motion.durationUnderline` (the field's border and underline).
- `field-ring` draws the ring and the underline in one `box-shadow`, so a focused composer shows both;
  `InputGroup` takes `focusRing` and `InputGroupButton` keeps its focus gap.
- DGA: `durationUnderline` is DGA's 0.2 s (not `durationFast`); `radius.send` is 4 px; `warning` is DGA's yellow 700 /
  400.
- DGA contrast: readability wins (the brief's choice). Light `linkHover` is SA green 700 (#166a45, DGA draws #54c08a,
  2.26:1 on white) and `linkPressed` SA green 800 (#14573a, DGA draws #88d8ad). The contrast test has no exception
  list left. R-THEME-4 now says where a DGA value fails R-THEME-5 the preset takes the nearest passing step of the same
  scale and the docs name DGA's value; design D13's table and the DGA docs say so.

## Components and hooks

- `MessageList` renders the built-in `Reasoning` (thoughts by default). `visibleParts(message)` lost its second
  parameter: it keeps a reasoning part with text, or the last part while it streams.
- The announcer finds a parked call at any depth (`findParked`) and names it by `toolLabel`. A sub-agent's run is
  announced when it starts and when it finishes (T13), once each.
- `FieldError` takes `announce` (default true) instead of a `role={undefined}` override.
- "Stopped" (M12) is shell state (`stoppedId`), not a field on the message: a stored field would change
  `AgentMessage` and the server's closed request schema. A reload drops the mark; it reuses the `cutShort` part with
  `data-reason="stopped"`.
- `DownloadCard` takes `onDismiss` (Not now) and the custom slot gets `dismiss`; only the three voice cards pass it.
  The size line is left out when the heading already says the size.
- The switcher's reasons line is the `adapterReasons` part. `steps` and `composerActions`, two part names this branch
  had declared but never rendered, are removed (they were never released).
- Native-click audit: Confirm and Decline are native `<button>`s (core's gate wants a trusted click; React Aria's
  press handling runs `onPress` from the keyboard with no click). Catalog answers stay React Aria `Button`s with
  `onPress`: the session answers them, no native click is needed. `data-answer`, `data-web-agents-confirm` and
  `-decline` still drive `user.answer` / `user.confirmInChat` (their tests pass).

## Dead code

Knip found four vendored primitive files and 23 exports nothing used; they are deleted (with `@shadcn/react`, used
only by the deleted message scroller). `scripts/build-css.mjs` became a knip entry and resolves Tailwind's stylesheets
up front, which is also where knip sees the `tailwindcss` dependency. No ignore was added.

## Tests

- Send is `aria-disabled` while empty, so colour tests type a draft first; colours ease, so they wait for the value
  to settle. At 414 px the sheet's Send sits where the launcher was: tests move the mouse off it.
- Standalone renders (a bare `MessageList`, a tool card) sit inside a `.wa-chat` wrapper: utilities are scoped to it.
- React Aria shows a hover tooltip only after a pointer interaction; the read-aloud test clicks before hovering, and
  now checks the tooltip lands inside the chat and on screen.
- The every-part walk covers thoughts, the model list open and an unavailable second adapter; React Aria's own
  plumbing (its `template`, the elements whose nearest part is `overlays`) and its "Dismiss" string are exempt.
- The table test waits for React Aria's collection (headers render a tick after the table).

## Voice mode while the chat cannot answer (S10)

Group 3 hides the voice control while the current adapter is `unavailable` (`voiceOffered`). The review proposed
an `aria-disabled` control with the reason as its tooltip. Hiding is kept: the panel already says why the chat cannot
answer, beside the composer, and a disabled primary action next to a disabled textbox adds nothing that can be
done. The playground e2e (`voice-mode.spec.ts`) assumed the button with no model key, so it now answers
`/api/chat`'s readiness check as configured, as the ecommerce and flights specs do. A chat test pins the hidden
state: "no button while the chat cannot answer".

## Gate findings (group 8)

- Consumer check: React Aria's `use-sync-external-store` shim kept a `require("react")` that threw in Vite. The shim
  now maps to React's own hook, and `check-build.mjs` guards against a `require` in a browser chunk. See
  `consumer-check.md`.
- Cold Vite cache: voice, telemetry and the testing kit render the chat from source. They found React Aria, cva and
  tailwind-merge mid-run and reloaded, which failed every chat test there. The fix pre-bundles them
  (`@webmcp-agents/chat > …` in each config's `optimizeDeps.include`).
- E2e: a finished reply is also said by the announcer, so reply text is found in the conversation log.
  `ask_choice` is a radiogroup whose radio is hidden in its label.
