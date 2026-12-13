# Live check (task 8.7)

Method:

- Ran examples/ecommerce (`pnpm dev`, :5174) in Playwright's Chromium with reduced motion (the agent cursor snaps).
- The page, its tools, core's confirm gate and the chat are real. `/api/chat` is scripted per scene, so every state
  shows deterministically.
- A temporary example edit put `?dga=1` → `theme={dga()}` and `?scheme=light` → `colorScheme`. It was reverted after.
- All 25 checks passed. Screenshots are in `verification/after/`, run on the final CSS.

## What was checked

| Scene | Result |
| --- | --- |
| Thoughts plus a tool call | Thought row collapsed and opens to its text; "Ran Search products · Done" (`thoughts-tool-*.jpg`). |
| Gated checkout, Confirm in the chat by mouse | Parks in the chat, the order is placed, the agent reads it (`confirm-parked.jpg`). |
| The same with keyboard: focus Confirm, Enter | Order placed: a keyboard Enter on the native button counts as the person's (`confirm-done.jpg`). |
| The same on the page: Place order | Order placed. |
| Quoted selection | The offer, the chip in the composer, sent with the message (`quote-*.jpg`). |
| `ask_choice` | Waiting; Submit with nothing picked says so (alert); answered by arrows, Tab, Enter (`ask-choice-*.jpg`). |
| Arabic | RTL, Arabic strings, an Arabic thought and tool row (`arabic-rtl.jpg`). |
| Phone width (Pixel 7) | Bottom sheet; Close is 44 × 44 (`phone-*.jpg`). |
| `colorScheme="light"` under a dark page | Panel white, `color-scheme: light`, page `oklch(0.145 0 0)` (`scheme-light-under-dark.jpg`). |
| `theme={dga()}`, light and dark | Empty, composer focus, done and failed rows, waiting question, its error, the error with Retry, the confirm card hovered and focused, declined (`dga-*.jpg`). |

## Found and fixed here

- Double focus ring on the composer. `tokens.css` drew `.wa-chat :focus-visible` (0,2,0) over every
  `wa:outline-none` utility, which is `:where`-scoped (0,1,0). So the text box inside the ringed pill got its own
  square outline, and so did the select list, the table rows and the message list.
  Fix: the rule skips `.wa\:outline-none`. It stays strong enough that an app's `button:focus-visible { outline: none }`
  cannot remove it. Test: theme-dga, "the focused message box has one ring".
- The restore chip covered the user bubble's words. It was always visible on touch, where the chip is 44 px. v0.7.1
  padded the bubble's bottom when a chip followed it; the rebuild had lost that. `layout.css` restores it, sized to the
  chip (`control-md`, or `target-coarse` for a coarse pointer). Test: agent-chat, the restore test checks the chip
  sits below the words.

## Not checked live, and why

- Dictation and voice mode start/end with real speech: Chromium's fake microphone carries no words, and the on-device
  models are about 400 MB. Covered by the flights e2e (dictation fills the box), the playground e2e (one consent for
  both downloads, Escape leaves it off) and the chat/voice browser tests (start, end, focus hand-over, Escape, mute).
- A real model turn: the scenes are scripted. A live model would only change the words, not the states.

## Seen, not changed (reported)

- With the cloud adapter a thought row says "Show reasoning", never "Thought for N seconds". `adapter/wire.ts` yields
  the reasoning only at `reasoning-end`, so `useReasoning` never sees it stream and has nothing to time. Timing it
  needs a reasoning delta in `AgentStreamPart`, a public type change outside this group.
- Under `dga()` on this Mac, "$" draws as a riyal sign in the chat. The locally installed IBM Plex Sans Arabic, first
  in DGA's font stack, maps the glyph that way. The page's own font shows "$". Not chat code.
- The chat renders model text as plain text, so `**…**` and links show as typed. v0.7.1 did the same.
