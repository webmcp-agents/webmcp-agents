# UX review of `<AgentChat>` (v0.7.1, before the rebuild)

Task group 1 of `rebuild-chat-ui-on-shadcn-aria` (D20). Reviewed on Dec 13, 2026 at `a538e97`.

## How it was reviewed

- **Live**, in the Claude desktop app's built-in Chromium, one dev server at a time:
  - `examples/ecommerce` with a real model (`groq/openai/gpt-oss-120b` from the example's `.env.local`): a
    three-tool turn, a sub-agent checkout parked for confirmation (confirmed in the chat by mouse, declined by
    keyboard), `textSelection` quoting, the Arabic toggle, a forced network error and Retry, Stop, jump-to-latest,
    New chat, switching to the on-device adapter (download offer and model picker; nothing was downloaded).
    Desktop (1024 × 768) and phone (375 × 812, touch emulation), light and dark, English and Arabic.
  - `examples/flights` (same model): a reply, its read-aloud button and the voice download offer it opens.
  - `examples/playground` (no key: the cloud adapter is unavailable): the voice-mode button and its download offer.
- **Code reading** for what needs a microphone, a model download or a model that cooperates: dictation while
  listening, read-aloud while playing, voice mode while running (orb, mute, End), the download progress card, the
  eight catalog components (`gpt-oss` never called `ask_choice` even when asked to), a confirmation completed on the
  page, and thoughts (not rendered without an app `Reasoning` part). These findings are marked **(code)**; every
  other finding was observed.
- Screenshots of the worst findings are in `../verification/before/` (named in each finding).

Severity: **high** = someone is blocked, loses their place, or is told something false; **medium** = works, but
slow, unclear, or fails a WCAG 2.2 AA criterion in a common case; **low** = polish.

Line numbers are at `a538e97` (`packages/chat/src/...`).

---

## 1. Shell (launcher, panel, header, dock, sheet, empty state, adapter and model, download card)

**S1 — high — Focus falls to `<body>` whenever the focused control disappears.**
Observed after: New chat (`components/AgentChat.tsx:534`, the button only renders while there are messages), the
download card's Download / Cancel (`components/DownloadCard.tsx:101,112,128`, the card swaps its whole body), and
switching adapter when the switcher re-renders disabled. With focus on `<body>`, Escape (bound on the panel,
`AgentChat.tsx:439`) stops working and a screen reader starts again at the top of the page.
Fix: one rule for the rebuild, applied in each hook: when an action removes the control that has focus, move focus
to the next sensible place in the same commit. New chat → composer. Download → the progress card's Cancel; Cancel →
the offer's Download; Retry → composer. React Aria's `useFocusManager` or a `focusAfter(ref)` helper in
`hooks/use-chat-shell.ts`.

**S2 — medium — The docked panel is last in Tab order and is announced as a dialog.**
The host is appended to `<body>` (`AgentChat.tsx:178`), so from the page Tab reaches the chat only after every
page link, though it is drawn first on the left. It is `role="dialog" aria-modal="false"` (`AgentChat.tsx:609`):
screen readers enter dialog mode for a panel that is really a side region the person works beside.
Fix: docked layout → `<aside aria-labelledby={titleId}>` (a `complementary` landmark, reachable by landmark
navigation); keep `role="dialog"` only for the phone sheet and `layout="floating"`. Add F6 (or the launcher's
shortcut) to move focus between the page and the panel.

**S3 — medium — Icon buttons are 36 px at every width, 24 px for restore, quote remove and read-aloud.**
Measured: close / New chat 36 × 36, restore 24 × 24, quote remove 24 × 24, read-aloud 24 × 24, Send 40 × 40, the
same at 375 px (`chat.css:101-104`: `--wa-chat--size-icon` 36, `--size-target` 24; no phone override).
Fix (D20): 32 px minimum hit area on desktop, 44 px under `@media (pointer: coarse)` (not width: a touch laptop is
wide). Visual size may stay smaller; grow the hit area with padding or a `::before` inset. State token
`size.target` / `size.targetCoarse`.

**S4 — medium — Only some icon buttons have a tooltip, and the tooltip is the native `title`.**
New chat has `title` (`AgentChat.tsx:540`), Close does not (`:545`); restore, mic, read-aloud and quote remove use
`title`, which never shows on keyboard focus or touch.
Fix (D20): the shadcn `Tooltip` on every icon-only button, text = the accessible name, shown on hover and on
keyboard focus, never as the only label. Drop every `title` attribute.

**S5 — medium — On phones the sheet covers about 80 % of the page the agent is working on.**
Observed: the sheet is `min(85dvh, 640px)` (`chat.css:99`) with no drag handle, no way to make it smaller, and
the agent's cursor, the fields it fills and the control it parks on are all behind it
(`verification/before/phone-sheet-covers-page.jpg`). It also makes quoting almost impossible (V-Q1).
Fix: a sheet with two snap heights (full, and a "peek" of header + last row + composer, about 30 %), a drag handle
(`button` with an accessible name, arrow keys toggle), and the sheet dropping to peek on its own while a tool runs
or parks on the page and rising again when the run ends. New token `size.sheetPeek`.

**S6 — medium — The adapter switcher's name is "Assistant", the same as the panel heading.**
Screen reader: heading "Assistant", radiogroup "Assistant" (`adapter.label`). An unavailable option is
`disabled` with the reason only in `title` (`components/AdapterSwitcher.tsx:57-58`): unreachable by keyboard,
invisible on touch.
Fix (D20 RadioGroup): label "Who answers" (new string `adapter.label` value, or a new key), keep unavailable
options focusable with `isDisabled` semantics from React Aria plus a visible reason under the group
(`Field` description), linked with `aria-describedby`.

**S7 — low — A long adapter name wraps inside its segment.**
"GPT-OSS 120B via Groq (cloud)" breaks to two lines in a 169 px segment (desktop and phone). Fix: one line with
ellipsis and the full name in the tooltip; or a short label ("Cloud") with the model shown by the model picker.

**S8 — medium — The composer is disabled while the adapter is not ready, and the reason sits in small text above it.**
On-device before its download: the textarea is `disabled` (`components/Composer.tsx:128`), so keyboard users cannot
reach it to hear why; the placeholder still says "Ask about this page"; the reason ("Download the model to start")
is an 11 px line above the field.
Fix: keep the input focusable with `aria-disabled` / `readOnly`, set the placeholder to the reason, keep
`aria-describedby` to it.

**S9 — medium — The download offer has no "Not now", repeats the size, and is not announced.**
Observed on the adapter's card, read-aloud's (`verification/before/read-aloud-offer-no-dismiss.jpg`) and voice
mode's: only Download (plus "Use the other assistant" on the adapter card). The size is said twice (title and body:
"Download a voice (399 MB) …" / "Downloads 399 MB once"); the model picker repeats it a third time below the
select. The card appears far from the button that opened it (read-aloud's at the bottom of the log, voice mode's
above the composer, the adapter's in the empty state) and nothing tells a screen-reader user it appeared.
Fix: one `DownloadCard` shape: title (what it enables), one line with size and privacy, Download (primary) and
Not now (secondary, closes the offer and returns focus to the button that opened it). Move focus to the card's
Download when it opens from a press. Error state gets the same "Use the other assistant" escape the offer has
(`DownloadCard.tsx:107-116` has only Retry). New string `download.notNow`.

**S10 — medium — Voice mode offers a 476 MB download while the chat cannot answer.**
Playground without a key: "Chat isn't configured on this site." is shown, yet the voice button stays the primary
action and offers to download Whisper + Supertonic (`verification/before/voice-download-while-chat-unavailable.jpg`).
The cascade engine runs the chat's own agent, so it would fail after the download.
Fix: when the current adapter is `unavailable`, the voice control is `aria-disabled` with the adapter's reason as
its tooltip, and no download is offered.

**S11 — low — The model picker's brief is English text in an Arabic panel, with its full stop flipped.**
"Fastest. Good at short tool calls…" renders as ".Fastest …" in RTL (`components/ModelPicker.tsx:64`). Fix: see
M3 (`dir="auto"`), and treat `brief` as app text (document that it should be localized by the app).

**S12 — low — "On-device" stays English in the Arabic chat.** The example passes `labelParts.model: "On-device"`;
the built-in fallback `adapter.onDevice` is localized. Example-only; no package change.

**S13 — low — Empty state: the hint sits at the bottom with a large blank area above it.** Fine as a chat
convention, but the empty title is `""` in the examples, so nothing marks the panel as ready. Optional: a small
heading in the empty state ("What should I do?") from `empty.title`.

**S14 — low — New chat discards the conversation with no confirmation and no undo.** Fix: a toast-like line
"Conversation cleared · Undo" for 5 s (the session can keep the last snapshot), or the same two-step confirm the
restore control uses. New strings `header.cleared`, `header.undo`.

**S15 — low — The resize handle is first in the panel's Tab order and reads its value in pixels.**
(`components/dock.tsx:172-180`). Fix: put it after the header in DOM order (it is absolutely positioned anyway) and
give `aria-valuetext` as a percentage of the window.

---

## 2. Messages (log, bubbles, working indicator, scrolling, restore, errors)

**M1 — high — Messages say nothing about who said them.**
The log is a list of `div`s with `data-role` only (`components/MessageList.tsx:189`). A screen reader reads the
person's words and the assistant's reply as one stream with nothing between them.
Fix (D19 Message): each message is an `article` (or `li` in a list) with an accessible name or a visually hidden
prefix: "You said" / "Assistant said" (new strings `message.user`, `message.assistant`).

**M2 — high — A streamed reply is not announced reliably.**
The log is `aria-live="polite" aria-relevant="additions"` (`MessageList.tsx:252-254`) while the reply grows by
changing a text node inside an existing `<p>`: some screen readers read the first few words, some nothing, some
every chunk. Tool cards changing state in place are not announced at all.
Fix: `aria-busy="true"` on the log while a run streams; announce the finished reply once through the shell's
announcer (text, cut to ~300 characters), and announce tool state changes there too ("Running Add to cart",
"Add to cart done"). Keep the log as `role="log"` without `aria-live` additions of partial text.

**M3 — high (RTL) — Model and tool text is laid out in the chat's direction, scrambling punctuation.**
Observed in Arabic: English replies and tool results become ".this page", ":Opened Accessories", and
"[slug wool- × 1 - beanie, variant Rust]" (`verification/before/rtl-tool-results-bidi.jpg`,
`phone-rtl-bidi.jpg`). Only quote chips set `dir="auto"` (`components/QuoteChip.tsx`).
Fix: `dir="auto"` on every element that shows model, tool or page text: `Text`'s `<p>`
(`components/Text.tsx:16`), tool name, args and result, nested-run bubbles, the model brief, catalog titles,
labels and cells (`ui/components/*`). Chrome text (buttons, chips) keeps the chat's direction.

**M4 — high — Stop drops focus to `<body>`.**
Observed: clicking Stop replaces it with Send, which is disabled with an empty box (`Composer.tsx:133-140`), so
focus is lost. Same for jump-to-latest (observed; the button unmounts, `MessageList.tsx:294-308`) and Retry (code;
`AgentChat.tsx:575`).
Fix: Send and Stop are one button that changes its label, icon and action (D20: "one control in one place"); it is
never `disabled` while focused (`aria-disabled` instead). Jump-to-latest moves focus to the log (make the log
focusable, M5) and Retry to the composer.

**M5 — medium — The conversation cannot be scrolled by keyboard.**
The log has no `tabIndex` (`MessageList.tsx:249-261`); Tab goes from the last button inside it straight to the
header, and a reply without buttons is unreachable for arrow-key scrolling.
Fix (D19 Message Scroller): the scroll region is focusable (`tabIndex={0}`, named "Conversation"), with a visible
focus ring.

**M6 — medium — Jump-to-latest only appears when new content arrives while scrolled up.**
Scrolling up in a finished conversation shows nothing (`behind` is set only in the layout effect on new messages,
`MessageList.tsx:231-236`). Fix: show it whenever the log is more than one screen from the bottom, labelled "Jump to
latest" or, when something new arrived, "New messages"; same 32/44 px target.

**M7 — medium — The working indicator is three 6 px dots with no visible text.**
`MessageList.tsx:285-292`; under reduced motion the dots stop and say nothing. Fix (D20): `Spinner` + visible label
("Thinking…" / "Working…"), same `role="status"`; reduced motion → no rotation, the label still there.

**M8 — medium — Tool output written for the model is shown to the person as the result.**
Observed: "Opened Trail Cap ($29.00). Next (for you, the assistant): call add_to_cart, now on this page."
(`verification/before/tool-cards-agent-text.jpg`). The card prints `outputText(call.output)`
(`components/ToolCallCard.tsx:139-140`).
Fix: in the trace row (D15) the title sentence carries the meaning ("Opened Trail Cap"); the raw result is behind
the row's disclosure, never in the collapsed row. Optionally strip a trailing `Next (for you…)` sentence from what
is shown (core's tool results use that phrasing). See also T3.

**M9 — medium — Retry is a 19 px underlined text link.**
`AgentChat.tsx:575-578` (`wa-chat__link`). Fix: the error is an `Alert` (destructive) with a secondary `Button`
"Try again" at the control size.

**M10 — medium — Restore controls are invisible until hover and 24 px; confirm/cancel are bare ✓ and ✕.**
`chat.css:739-746` hides them at `opacity: 0` on hover devices; `MessageList.tsx:76-96` shows two icon-only buttons
named only by `title`. After "ask", the ask button unmounts and focus is lost; after Cancel the same (code).
Fix: a visible-on-focus `Button` (ghost, icon + tooltip "Restore to here"), confirm step as two labelled buttons
("Restore" / "Keep"), focus to "Restore" when the step opens and back to the ask button on Keep.

**M11 — low — Consecutive text parts render as separate bubbles.**
Observed: a reply came as "Sure! …", "...", "..." in three bubbles. Fix: merge adjacent text parts of one message
into one bubble; drop parts that are only punctuation or whitespace.

**M12 — low — A stopped reply shows no mark.** Voice barge-in gets "cut short" (`MessageList.tsx:160-163`); Stop
gets nothing. Fix: the same small note, "Stopped" (new string `conversation.stopped`).

**M13 — low — Two elements carry `data-wa-part="announcer"`** (`AgentChat.tsx:647,652`, plus one each in mic,
voice and quote chips). Fix: one shell announcer (`hooks/use-chat-shell.ts`) with a queue; parts call
`announce(text)`.

**M14 — low — The panel fades in visibly slowly on the first open** (a screenshot taken right after the click
caught it at about 50 % opacity). Fine under reduced motion. Keep the enter at ≤ 150 ms.

---

## 3. Composer

**C1 — high — Stop/Send focus loss.** See M4 (the fix belongs to the composer hook, `hooks/use-composer.ts`).

**C2 — medium — While a catalog question waits, the placeholder does not say so** (D20, known). Code:
`Composer.tsx:125`. Fix: placeholder "Answer above, or type something else" (new string
`composer.awaitingAnswer`).

**C3 — medium — The voice button replaces Send when the box is empty.**
Observed in the playground: the main button is a waveform icon; typing turns it into Send. Two different primary
actions in the same spot, with no visible label, surprise keyboard and screen-reader users (the control under the
same Tab stop changes name as you type). Fix: keep Send (disabled-looking, `aria-disabled`) in its place and put the
voice button beside it; the waveform-as-primary can stay as an opt-in prop.

**C4 — low — The mic is a muted grey icon next to Send with no pressed look beyond colour** (code:
`chat.css:1118-1123`). Covered by the shared voice states (V1).

---

## 4. Thoughts and tools (tool cards, sub-agents, confirmation, thoughts)

**T1 — high — After Confirm or Decline in the chat, focus falls to `<body>`.**
Observed both ways: mouse Confirm and keyboard (Enter) Decline (`verification/before/declined-focus-lost.jpg`).
The prompt block unmounts with its buttons (`ToolCallCard.tsx:151-168`).
Fix (D17): when the row leaves `awaiting-confirmation`, focus moves to the row's header (a focusable disclosure
button) or, if the run continues, to the composer. Never to `<body>`.

**T2 — high — A confirmation parked inside a sub-agent is not announced.**
Observed: the announcer stayed empty while "Checkout" waited inside "Checkout agent". The shell only looks at the
last message's top-level parts (`AgentChat.tsx:509`), never into `part.agent.messages`. The announcement also uses
the raw id (`parked.name`, `AgentChat.tsx:511`: "checkout") instead of the label.
Fix: search nested runs for the parked call; announce with `toolLabel(name)`; move nothing automatically, but the
row is open and its Confirm is the next Tab stop after the composer's Shift+Tab (as today).

**T3 — medium — "Show me" does nothing for tools located by role and name.**
`showOnPage` only queries `[toolname=…]` (`ToolCallCard.tsx:60-65`); the examples' tools have none (counted 0 on
the checkout page), so the click is a no-op. Its label "Show me" is vague and its target is 18 px tall.
Fix: scroll to the control core marks while parked (`[data-agent-active]`, the same attribute the e2e `parkedOn`
helper reads) before falling back to `[toolname]`; label "Show on page" (change the `en`/`ar`/`es` value of
`tool.showOnPage`); a link-styled `Button` at the control size.

**T4 — medium — Each tool call is a full card; three calls fill the panel.**
Observed: name + chip + monospace args + 3-line result per call. Fix (D15 Trace): a one-line row per call ("Opened
Accessories", "Added Trail Cap to the cart") that expands to args and result; the running row shows a spinner; a
sub-agent is a row with its own nested rows. The parked row is the only one open by default.

**T5 — medium — The result is clamped to three lines with no way to read the rest.**
Measured: scrollHeight 156 vs 59 visible (`chat.css:839-844`, `data-clamp` when > 140 chars). Fix: the result
lives in the expanded row inside `code-block` (or plain `pre`) with its own max height and scroll; no clamp in the
collapsed row.

**T6 — medium — Tool state is a coloured chip word; "Done" is green text on a grey pill.**
`chat.css:845-868`. Fine for colour-blind users only because the word is there; but the row's title does not say
it (D20: "Running Add to cart", "Add to cart failed"). Cancelled lowers the whole card to `opacity: 0.65`
(`chat.css:868-870`), which drops its text below 4.5:1 in light mode.
Fix: title sentence per state from the existing, unused `trace.*` strings (plus a new `trace.declined`), an
icon per state (spinner, check, cross, pause), muted colour token for cancelled instead of opacity.

**T7 — medium — A call the person declined shows "Cancelled".**
Observed after Decline. The person said no; "Cancelled" reads like something went wrong. The model then told the
person to confirm on the page, partly because the card gave no clear signal. Fix: a `declined` wording when core
reports the decline marker (or when the state follows a decline press): "You declined Checkout"
(new string `trace.declined`).

**T8 — medium — Redaction shows `[REDACTED]` in the card, and a sub-agent's task text leaks what the fields
redact.** Observed: the delegate's task line shows "card [REDACTED] … cvc 123"; the nested call shows
`cardNumber: [REDACTED], email: [REDACTED]`, while the sub-agent's reply right below prints the e-mail in clear.
Fix (UI part): render masked values as `••••` with a visually hidden "hidden" (string `tool.hidden`), not the
literal `[REDACTED]`. The leak of `cvc` through the free-text `task` argument is a redaction issue, not UI: logged
as a follow-up below.

**T9 — medium — Accessible names of Confirm and Decline are long sentences.**
"Confirm Checkout: Click "Place order · $40.00" to confirm" (from `confirmControls`). Fine as a description, too long
as a name. Fix: name "Confirm" / "Decline" (`aria-describedby` → the row's question), keeping the marker attributes.

**T10 — low — The confirm prompt and "Show me" share a wrapping flex row** and wrap unpredictably at 300 px
(`chat.css:871-877`). Fix: question on its own line, then a button row: Confirm (primary), Decline, Show on page
(link, end-aligned).

**T11 — low — The parked card's border is the accent colour, the only "waiting" signal besides the chip.** Keep it
and add a left/start accent bar (logical property) so it survives forced colours (`forced-colors: active` →
`Highlight` border).

**T12 — (code) — Thoughts are not shown unless the app writes a `Reasoning` part** (`MessageList.tsx:21-24`). Known:
D16 renders them by default. Two review notes for it: the row must have a visible label ("Thinking…" → "Thought for
5s", `reasoning.thoughtFor`), be collapsed by default, and its text must be excluded from the log's live
announcements (nobody wants thoughts read aloud).

**T13 — low — `subagent.working` / `subagent.finished` strings exist but are never used.** Use them in the
announcer when a delegate run starts and ends.

---

## 5. Voice (dictation, read-aloud, voice mode)

**V1 — medium — Toggle buttons change their name and are also `aria-pressed`.**
Mic: "Dictate" ↔ "Stop dictating" with `aria-pressed` (`components/MicButton.tsx:98-99`); read-aloud: "Read aloud"
↔ "Stop reading" (`ReadAloud.tsx:84-85`); mute: "Mute microphone" ↔ "Unmute microphone" (`VoiceControl.tsx:162-163`).
A screen reader says "Unmute microphone, toggle button, pressed": two signals that disagree. **(code)**
Fix: either a stable name + `aria-pressed` ("Dictation", "Read aloud", "Mute") or a changing name without
`aria-pressed`. Recommend stable names with the React Aria `ToggleButton`; the tooltip may show the action.

**V2 — medium — End voice mode is `aria-pressed="true"`.** (`VoiceControl.tsx:175`) **(code)**. "End voice mode,
toggle button, pressed" is confusing. Fix: a plain button "End voice mode" (visible "End"), no `aria-pressed`.

**V3 — medium — An unavailable voice button does nothing when pressed.**
`VoiceControl.tsx:201-203` ignores the click when `unavailable`; the reason shows only after a failed press for mic
(`micStatus`) and not at all for voice mode. **(code)**
Fix: `aria-disabled` + tooltip with the reason; a press shows the reason inline (role="alert") for all three.

**V4 — medium — Read-aloud is a 24 px muted icon under the reply.**
Observed 24 × 24 at `--wa-chat--color-muted` (`chat.css:1061-1071`). Fix: 32/44 px target, a message action row
(read aloud, and later copy) shown under every finished reply on touch and on hover/focus on desktop.

**V5 — medium — Pressing read-aloud before the voice is downloaded opens a card at the bottom of the log,
not near the button, with no announcement.** See S9; focus should go to the card's Download.

**V6 — low — Mic, read-aloud and voice mode each have their own pressed/busy look** (`chat.css:1075-1135`,
`1140-1290`). D20: one set from the state tokens (pressed = accent fill, busy = spinner ring, disabled = 40 % +
`not-allowed`). **(code)**

**V7 — low — Voice mode's state words ("Listening", "Thinking"…) are small text next to the orb** and the orb
animates even when the person cannot see it. Fine; keep the reduced-motion path (`chat.css:1280-1290`) and make
the state text the control's `aria-describedby`. **(code)**

**V8 — keep — Focus hand-over between Start and End** (`VoiceControl.tsx:115-136`) is correct and must survive the
rebuild (D20).

---

## 6. Selection (quote button, chips)

**V-Q1 — medium — On phones, quoting is nearly impossible.**
Observed: the quote offer only exists while the chat is open (`AgentChat.tsx:367`), and the open sheet covers
~80 % of the page, so only the top 170 px of text can be selected; with the chat closed, selecting text offers
nothing. Fix: with S5's peek height the page is reachable; also offer the button while the chat is closed, and
open the chat (at peek) when it is pressed.

**V-Q2 — low — The quote button sits over the text right after the selection.** Observed: it covered "objects. Ask
an agent". Fix: prefer placing it above the selection's first line (or below the last line, not inline at its end),
clear of the selected text; it is 25 px tall on desktop (`QuoteButton.tsx`), 45 px on touch: make the desktop one
32 px.

**V-Q3 — low — Chip text is cut at 40 characters with no ellipsis in the visible chip** ("…slow-living objec"):
the CSS clamps visually while `quoteExcerpt` adds "…" only in the remove label. Fix: CSS `text-overflow: ellipsis`
on one line; full text in the chip's tooltip.

**V-Q4 — keep —** Removing a chip returns focus to the composer (observed); the selection survives pressing the
button (observed); the page highlight and "Quote added" announcement work (observed).

**V-Q5 — low — `.wa-chat__quote-remove:hover` is outside `@media (hover: hover)`** (`chat.css:1737`): sticky
hover after a tap. One of the D20 leaks (with `.wa-chat__ui-item-button:hover`, `chat.css:1582`, and
`.wa-chat__resize:hover::after`, `chat.css:379`).

---

## 7. Catalog (`ask_choice`, `ask_confirmation`, `ask_form`, `show_list`, `show_card`, `show_table`, `show_details`, `show_notice`)

All **(code)**: the model did not call the catalog in the live session. Overall the catalog's semantics are the best
part of the chat (native radios and checkboxes, fieldset + legend, linked errors, focus to the first invalid field,
focus to the answer note when the controls disable). Findings:

**K1 — medium — Answered choices become disabled buttons with `aria-pressed`.**
`ask_confirmation` (`ui/components/ask-confirmation.tsx:29-49`), `show_card` (`show-card.tsx:63-70`) and
`show_list` (`show-list.tsx:51-56`) keep both buttons, `disabled`, with `aria-pressed` on the chosen one. Disabled
buttons drop out of Tab order, and "pressed" is the wrong idea for "this was the answer".
Fix: after answering, replace the buttons with the answer note only (it already says "You chose …" and takes
focus), or keep them as static text with a check icon. No `aria-pressed`.

**K2 — medium — A wide `show_table` cannot be scrolled by keyboard.**
`.wa-chat__ui-table-scroll` (`chat.css:1608`) is an overflow container with no `tabIndex` or name.
Fix: `tabIndex={0}`, `role="region"`, `aria-labelledby` the caption, focus ring (shadcn `Table` wrapper pattern).

**K3 — medium — `ask_choice` with one answer still needs two steps (pick, then Submit).** Fine for multiple; for a
single choice of ≤ 5 options, answering on pick (RadioGroup `onChange` + a short "Change" affordance until the
model moves on) is faster. Keep Submit when `submitLabel` is given. Decision for group 6; not required.

**K4 — medium — No catalog component sets `dir="auto"` on model text.** See M3: titles, option labels, cells,
details values, notice text.

**K5 — low — `show_notice` tones differ by colour only** (`chat.css:1653-1662`; warning and error share a rule
until the error override). The visually hidden "Error:" prefix covers screen readers. Fix: shadcn `Alert` with an
icon per tone; `role="alert"` only for `error`.

**K6 — medium — Option rows are 24 px high around the native 13 px radio or checkbox.**
The label is the hit target, but its row minimum is `--wa-chat--size-target` (24 px, `chat.css:1491-1497`), below
D20's 32 px and far below 44 px on touch. Fix: RadioGroup/CheckboxGroup primitives with a 16 px indicator and a row
of at least 32 px (44 px under coarse pointers).

**K7 — low — `ask_form`'s "(required)" is plain text after the label** (`ask-form.tsx:229`). Fine for screen
readers (also `aria-required`); visually use `Field`'s required marker and the same text in a tooltip.

**K8 — low — A pending call (`aria-busy`, controls disabled) shows no visual "not ready yet".** Add the spinner
from M7 in the group header while `state === "pending"`.

---

## Fixes per implementation group

| Group | Fix | Findings | Status (group 8) |
| --- | --- | --- | --- |
| 3 shell, messages, composer | Never leave focus on `<body>`: focus targets for New chat, Download/Cancel, Retry, Stop, jump-to-latest | S1, M4, C1 | done (group 3) |
| 3 | Docked panel is `<aside>` (complementary); dialog only for sheet / floating; F6 between page and panel | S2 | `<aside>` done (group 3). F6: not doing: a page-wide shortcut the chat would claim on every page it is on; the launcher and Tab reach the panel |
| 3 | 32 px targets, 44 px under `(pointer: coarse)`; Tooltip on every icon button, no `title` | S3, S4 | done: tooltips (group 3), 44 px under a coarse pointer through `size.targetCoarse` (group 8) |
| 3 | Sheet with peek height, drag handle, auto-peek while a tool runs or parks | S5 | not doing: peek height, drag handle and auto-peek are a new interaction (a drag gesture, a third sheet state) beyond this rebuild; the sheet opens and closes as before |
| 3 | Adapter RadioGroup labelled "Who answers", unavailable reason visible and linked; one-line names | S6, S7 | done: "Who answers", the reasons line (`adapterReasons`) as the group's description (group 8), one line with an ellipsis (group 3). No hover tooltip with the full name: the radio's label is not a tooltip trigger (the hidden input takes focus); screen readers read the full name |
| 3 | Composer focusable when the adapter is not ready; placeholder = reason / waiting question | S8, C2 | done (group 3) |
| 3 | One `DownloadCard`: Not now, size once, focus to Download, "use other" on error too | S9 | done for voice downloads (group 8): Not now (closes the offer, focus back on the control that opened it), the size said once, Use other on error. Not doing: Not now on the adapter's own card (the chat cannot answer without that model), moving the card next to its button (V5) |
| 3 | Voice offered only when the adapter is ready | S10 | done (group 3) |
| 3 | Messages named "You said" / "Assistant said"; announce the finished reply once; `aria-busy` while streaming | M1, M2 | done (group 3) |
| 3 | `dir="auto"` on model/page text (Text, model brief) | M3, S11 | done (groups 3, 4, 6) |
| 3 | Focusable scroll region; jump button whenever far from the bottom | M5, M6 | done: focusable log, jump whenever far (group 3), "New messages" when something arrived (group 8) |
| 3 | Spinner + visible label for working | M7 | done (group 3) |
| 3 | Retry as a Button in an Alert | M9 | done (group 3) |
| 3 | Restore: visible on focus, labelled confirm step, focus kept | M10 | done (group 3) |
| 3 | Merge adjacent text parts; "Stopped" note; one announcer with a queue | M11, M12, M13 | M11 done (group 3). M12 done (group 8): "Stopped" under the reply, kept in the shell until the next turn (not stored in the conversation: that would change `AgentMessage` and the server's request schema). M13: one shell announcer for replies, waits, sub-agents and read-aloud; not doing for the mic, voice and quote failure lines, which stay `role="alert"` beside their control |
| 3 | Send and voice side by side, Send/Stop one control | C3, M4 | M4 done (group 3). C3 not doing: Send and voice side by side changes documented behaviour (an empty box offers voice in Send's place) |
| 3 | New chat undo; resize handle order and value text | S14, S15 | S15 done (group 3). S14 not doing: Undo needs a way to put a conversation back into the session (a new `AgentSession` method, a public API change this rebuild rules out), and a two-step confirm would add a step to every new chat |
| 4 thoughts, tools, confirmation | Focus after Confirm/Decline to the row header or composer | T1 | done: focus goes to the row's trigger, which stays in place ("or the composer" not needed) |
| 4 | Announce a parked call found in nested runs, with its label | T2, T13 | done (group 8: `findParked` at any depth, sub-agent start and finish announced once) |
| 4 | "Show on page" scrolls to `[data-agent-active]`; real button size | T3 | done (group 4) |
| 4 | Trace rows: title sentence per state, icon per state, result behind the disclosure, no clamp | T4, T5, T6, M8 | done (group 4) |
| 4 | "You declined …" wording for a declined call | T7 | done (group 4) |
| 4 | Masked values as `••••` + hidden text | T8 | done (group 4) |
| 4 | Confirm/Decline short names, question as description; question on its own line | T9, T10 | T10 done (group 4). T9 done as the integration brief set it: visible names "Confirm" / "Decline", the question as `aria-describedby`; the accessible name keeps the question (`confirmProps` / `declineProps`, asserted by confirm-in-chat and relied on by v0.6 pages) |
| 4 | Parked accent bar via logical property; forced-colors border | T11 | done: start accent bar (group 4), forced-colors `Highlight` border in layout.css (group 8) |
| 4 | Thoughts row: labelled, collapsed, not announced | T12 | done (group 4) |
| 4 | `dir="auto"` on tool name, args, result, nested bubbles | M3 | done (group 4) |
| 5 voice, selection | Toggle buttons: stable names + `aria-pressed` (ToggleButton); End is a plain button | V1, V2 | done (group 5) |
| 5 | Unavailable voice controls: `aria-disabled` + tooltip + inline reason on press | V3 | done (group 5) |
| 5 | Read-aloud in a message action row at target size; card near it, focus to Download | V4, V5 | V4: 32 / 44 px done (group 5); not doing: a hover-only action row (it would hide read-aloud from touch and keyboard users until focus). V5 not doing: the card renders where the chat's cards render; Not now returns focus to the button (S9) |
| 5 | Shared pressed/busy/disabled looks from state tokens; keep Start↔End focus hand-over | V6, V7, V8 | done (group 5) |
| 5 | Quote button while closed (opens at peek), placed off the selection, 32 px; chip ellipsis + tooltip | V-Q1, V-Q2, V-Q3 | 32 px done (group 5). Not doing: V-Q1 (opening the panel from a closed chat drops the selection), V-Q2's placement (`placeQuoteButton` is public and its positions are tested), V-Q3 (a chip is not focusable: it clamps with an ellipsis and screen readers read it all) |
| 5 | Hover rules inside `@media (hover: hover)` (quote remove, resize) | V-Q5 | done (groups 3, 5, 6) |
| 6 catalog | Answered state: note only, no disabled `aria-pressed` buttons | K1 | done (group 6) |
| 6 | Table scroll region focusable and named | K2 | done (group 6) |
| 6 | Optional answer-on-pick for single `ask_choice` | K3 | done (group 6) |
| 6 | `dir="auto"` on titles, labels, cells, values, notice text | K4 | done (group 6) |
| 6 | Notice as Alert with an icon per tone; RadioGroup/CheckboxGroup indicators; Field required marker; pending spinner | K5–K8 | done (group 6) |
| 6 | `.wa-chat__ui-item-button:hover` inside `@media (hover: hover)` | V-Q5 | done (groups 3, 5, 6) |
| 7 DGA preset | Nothing from this review beyond the state tokens below | — | — |

## Fixes that need a new theme token or message string

Theme tokens (group 2 adds them; defaults reproduce today's look where one exists):

- `size.target` (32 px) and `size.targetCoarse` (44 px), applied under `(pointer: coarse)` — S3, V4, V-Q2, K6.
- `size.sheetPeek` (≈ 30dvh) and `size.sheetHandle` — S5.
- `color.mutedStrong` (cancelled rows, instead of opacity) — T6.
- `color.toolStateRunning|Done|Failed|Waiting` (icon colours; `done` = today's `color.success`) — T6.
- Forced-colors mapping for the parked accent (`Highlight`) — T11 (no key; a rule in `tokens.css`).

Message strings (group 2 adds them to `en`, `ar`, `es`):

- `message.user` ("You said"), `message.assistant` ("Assistant said") — M1.
- `conversation.thinking` ("Thinking…") beside `conversation.working`, used as visible labels — M7.
- `conversation.stopped` ("Stopped") — M12.
- `conversation.newMessages` ("New messages") — M6.
- `composer.awaitingAnswer` ("Answer above, or type something else") — C2.
- `download.notNow` ("Not now") — S9.
- `header.cleared` ("Conversation cleared"), `header.undo` ("Undo") — S14.
- `adapter.label` value "Who answers" (changed value, same key) — S6.
- `tool.showOnPage` value "Show on page" (changed value) — T3.
- Row titles: reuse the `trace.*` keys that already exist in `customize/en.ts` but no component uses yet
  (`trace.running` "Running {tool}…", `trace.done` "Ran {tool}", `trace.failed` "Failed to run {tool}",
  `trace.cancelled`, `trace.waiting`, `trace.agent*`); add only `trace.declined` ("You declined {tool}") — T6, T7.
- `tool.hidden` ("hidden") for masked values — T8.
- `reasoning.thoughtFor` (plural, already planned in 2.8) — T12.

## Follow-ups outside this change

- Redaction: a sub-agent's free-text `task` argument carries values the page marks `sensitive` (observed: the CVC
  in clear in "Checkout agent"'s task while `cardNumber` is masked in the nested call). Belongs to `redact` /
  `delegate_to_*`, not the UI.
- Core visuals: after the agent filled "Order note", a dark rounded focus ring stayed drawn around the field on the
  checkout page (seen in two screenshots). Worth a look in `visuals.ts`.
- Model behaviour, not UI: `gpt-oss-120b` never used `ask_choice` even when asked, and after a decline told the person
  to confirm on the page. The tool descriptions and the decline result's wording could be checked.
