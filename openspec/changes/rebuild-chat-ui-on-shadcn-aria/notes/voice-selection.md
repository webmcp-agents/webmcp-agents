# Voice and text selection (group 5): what the integrator needs

Rebuilt as markup on the primitives, logic in hooks (D7, D8): `components/MicButton.tsx` (`hooks/use-mic-button.ts`),
`ReadAloud.tsx` (`hooks/use-read-aloud.ts`, exporting `useReadAloudButton`; the file name is what the konsistent rule
wants), `VoiceControl.tsx` (`hooks/use-voice-control.ts`), `QuoteButton.tsx` (`hooks/use-quote-button.ts`),
`QuoteChip.tsx` (`hooks/use-quote-chip.ts`: `useQuoteChip`, `useQuotes`), plus `components/voice-looks.ts` (the
shared class lists). The builders (`micButtonProps`, `readAloudProps`, `voiceControlProps`), their prop types,
`quoteExcerpt` and `HoldSelectionProps` moved into the hooks and are re-exported from the component files, so
`src/index.ts` and `customize/types.ts` are unchanged.

## To wire

- Biome D7 override `includes` (biome.json was not edited): add `packages/chat/src/components/MicButton.tsx`,
  `ReadAloud.tsx`, `VoiceControl.tsx`, `QuoteButton.tsx`, `QuoteChip.tsx`, `voice-looks.ts`.
- Tooltips need group 3's `ChatPortal` around the chat tree, or they render in `document.body`, unstyled.
- `src/chat.css` keeps two voice things on purpose: `.wa-chat__field[data-voice-active]` (the composer field's rule)
  and `@keyframes wa-chat-wave` (the orb's bars play it through `--wa-chat-wave-animation`). Both could move to
  `styles/tokens.css` (shared file, not touched here).

## Behaviour changes (UX review)

- V1: toggles keep one accessible name with `aria-pressed` (mic "Dictate", read-aloud "Read aloud", mute "Mute
  microphone"); the state's words (`label`, `hint`, `muteLabel`, unchanged for replacements) are the tooltip. No `title`.
- V2: Start and End are plain buttons, no `aria-pressed`. Tests now read "voice mode on" from `data-active` on the
  `voice` part (or `data-state` on `voiceButton`).
- V3: an unavailable Start is `aria-disabled` and its press now goes through, so the engine's error shows inline.
- V6: one pressed / busy / disabled set (`voice-looks.ts`): tint of each button's own active token, the accent pulse
  ring while busy, the disabled ink with `not-allowed`; RAC's `data-hovered` gives hover only with a real mouse (V-Q5).
- V7: End and mute are described by the state words. V8: focus hand-over kept (now found by part inside the root).
- S3 / V4 / V-Q2: read-aloud and quote remove 32 px, mic / voice 40 px, quote button 32 px tall; 44 px under
  `pointer: coarse` through `wa:pointer-coarse:size-11` (no `size.targetCoarse` token exists: 11 steps of `space.xs`).
- `components.Quotes` (D8) wraps both lists: `ChatQuotesProps` plus the built-in chips as `children`.

## Not done here (owned elsewhere)

- V4's message action row shown on hover, V5 (card near the button, focus to Download), V-Q1 (quote button while the
  chat is closed) need `MessageList`, `AgentChat` and `DownloadCard` (group 3). V-Q2's placement above the selection
  needs `selection/place.ts` (`placeQuoteButton`, public, its tests assert positions): left as is.
- V-Q3's full-text tooltip on a chip: a chip is not focusable, so no tooltip; the text clamps to three lines with an
  ellipsis and is read in full by screen readers.
- M13 (one announcer): mic, voice and the quote list keep their own live regions until group 3's shell announcer exists.
