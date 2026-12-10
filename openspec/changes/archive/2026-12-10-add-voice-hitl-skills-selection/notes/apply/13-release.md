# Group 13: Release and integration (handoff)

Nothing heavy was run. Run: `tsc -p packages/chat/tsconfig.json --noEmit` (clean, covers the new test), the bundle
script against the existing stale `examples/ecommerce/dist` plus a doctored copy (section 5), and the docs sweep script
(read-only). No build, test, lint, docs check, install or `generate-partials.mjs`.

## 1. Tasks

- 13.1 done: `CLAUDE.md` (structure, the confirm rule, gotchas) and `.agents/plans/00-web-agents-roadmap.md` (phase 19,
  layout, dependency direction, "0.7.0 contracts").
- 13.2 done: `.changeset/voice-hitl-skills-selection.md` (minor, written by hand in the 0.5.0/0.6.0 changesets' format).
  `.changeset/config.json` already has `@webmcp-agents/voice` in the `fixed` group (group 6). `pnpm changeset status`
  not run.
- 13.3 written, not run: `packages/chat/test/v060-compat.browser.test.tsx`.
- 13.4 done (script; not run on a fresh build): `scripts/check-voice-bundle.mjs`. Command for the orchestrator:
  `pnpm --filter @webmcp-agents/example-ecommerce build && node scripts/check-voice-bundle.mjs`
- 13.5 done: `notes/docs-sweep.mjs`, run before and after; missing pages and Import rows written (section 3).
- 13.6, 13.7: the orchestrator's.

## 2. Files

Created: `.changeset/voice-hitl-skills-selection.md`, `packages/chat/test/v060-compat.browser.test.tsx`,
`scripts/check-voice-bundle.mjs`, `notes/docs-sweep.mjs`, this note; the docs pages in section 3 (written with three
helper agents, checked against the sweep and the template's section order by me).

Changed: `CLAUDE.md`, `.agents/plans/00-web-agents-roadmap.md`, `docs/reference/{chat,voice}/README.md`, the
reference pages in section 3.

## 3. Docs sweep

Script: `node openspec/changes/add-voice-hitl-skills-selection/notes/docs-sweep.mjs` (reads files and
`git show @webmcp-agents/chat@0.6.0:…`; exit 1 when 1–3 find something). It checks D41's and Impact's pages exist and
sit in their folder's `meta.ts`; diffs every entry's exports against v0.6.0 (`core`, chat `.` `/server` `/ui` `/agent`,
voice's four entries, testing `.` `/chat` `/server`, new matchers, the `user` methods) and requires each new name in
a reference page's `## Import` line from its own entry; lists new `*Options`/`*Props` types missing from `OPTION_TYPES`
(advisory); greps the docs for statements the deviations made untrue (advisory).

Pages: all present and in `meta.ts` before the sweep (`more/` and `security/` list them; reference folders order
themselves). Stale text: one line, `docs/reference/voice/README.md` said realtime covers "OpenAI, Google, xAI";
fixed. The other advisory hits are correct statements (Kokoro not offered; `xai/` not enabled).

Exports with no reference page, before: 161 named nowhere in their package's reference, 49 more named only in prose
(no Import line). By entry: chat 63 (+17), `/server` 8 (+6), `/ui` 20 (+11), `/agent` 6, voice 8 (+7), voice `/local`
29 (+2), testing 1, testing `/chat` 23 (+5), testing `/server` 2 (+1); and `user.*` falsely flagged by the first run
(fixed in the script). Mostly: chat's dictation / read-aloud / voice-mode hooks and components, the quote components,
the catalog's input types, `/agent`'s quote helpers, `/local`'s worker-side exports, the voice and testing mock types.
After: 0 and 0 (`docs-sweep: nothing missing in 1–3`).

New reference pages (template sections in order, checked by reading): `reference/chat/{use-dictation, mic-button,
use-read-aloud, read-aloud, use-voice-mode, voice-control, voice-helpers, quote-button, quote-chip, quote-blocks}.md`,
`reference/voice/transcriber-engine.md`; their rows in `reference/chat/README.md` and `reference/voice/README.md`.
Import rows (plus a row or sentence where a page did not explain a name) in: chat `use-text-selection`,
`define-chat-component`, `chat-ui-catalog`, the eight `ask-*`/`show-*` pages, `use-agent-chat`, `define-web-agent`
(`SKILL_NAME`), `resolve-model`, `skills-from`, `create-realtime-handler`, `create-transcription-handler`,
`create-eleven-labs-handler`; voice `open-microphone`, `voice-detector`, `create-cloud-transcriber`,
`create-browser-transcriber`, `create-local-speaker`, `create-local-transcriber`; testing `user`, `voice-mocks` (also
the speech half of `mockSpeechServer`: `speech`, `speechOptions`, `speechPath`, `speechModel`, `mockSpeechModel`,
`speechRequest`), `skills`.

## 4. Choices

- CLAUDE.md: the confirm rule is now an Architecture bullet ("Only the person confirms"); the 10 s gotcha gains the
  120 s case and the marker exemption; the e2e line names `user.confirmInChat`. Eleven new gotchas, each from a
  note's deviation or fragile list (deploy together, `data-web-agents-ui` on a custom chat, chat-answered tools and
  D13, skills and one message per step, text selection's page-level highlight, voice workers and peers, Supertonic
  only, voice ids and realtime bounds, ElevenLabs' parked confirmation).
- Changeset lists core, chat, testing, telemetry and voice as `minor`; the fixed group bumps the rest with them.
- 13.3: the test asserts (a) `CHAT_PARTS` keeps every v0.6.0 part in order, (b) closed, open and empty render only
  v0.6.0 parts and the composer reads `composer, field, input, send, icon` as v0.6.0's `Composer.tsx` did, (c) a parked
  card adds exactly `toolActions, toolConfirm, toolDecline`, after its v0.6.0 parts, nowhere else, (d) after the
  confirm the page is back to v0.6.0 parts only. The v0.6.0 list comes from
  `git show @webmcp-agents/chat@0.6.0:packages/chat/src/customize/parts.ts` (the repo tags per package; there is no
  `v0.6.0` tag).
- 13.4: ecommerce uses `@webmcp-agents/local-agent`, whose worker (`name: "web-agents-local-model"`) loads
  transformers.js and its onnxruntime build. That is not voice, so the script allows transformers.js / onnxruntime
  only in chunks reached through that worker; anything the page loads otherwise fails. Voice is found by its worker
  names and file names (`web-agents-transcriber`, `web-agents-speaker`, `*.worker`) and its model repos
  (`Supertone/supertonic`, `onnx-community/{whisper-,moonshine-,silero-vad,Voxtral}`), none of which chat,
  local-agent or core contain. Catalog ids allowed are the ones the app imports from `@webmcp-agents/chat/ui`
  (ecommerce: `ask_choice`, `show_card`); it refuses to judge an app that imports `@webmcp-agents/voice`.

## 5. Unverified or fragile

- `v060-compat.browser.test.tsx`: the composer sequence assumes the mock adapter reports ready (no `status` part) and
  that `Icon` keeps `data-wa-part="icon"`; the closed render assumes `.wa-chat` exists before opening.
- `check-voice-bundle.mjs` was checked only against the stale dist (clean: 4 chunks, 1 local-agent worker) and a copy
  with a voice worker, a stray `show_table` and transformers on the page added (6 problems, exit 1). A Vite version
  that writes `new Worker(new URL(...))` differently would make the local-agent worker unrecognised: the script then
  reports transformers.js on the page, a false failure, not a false pass.

## 6. Dependencies

None.

## 7. Pending edits in others' files

1. `apps/docs/scripts/check-docs.mjs` `OPTION_TYPES` (not in my files), rows for the new pages' Props/Options tables:
   ```js
   { type: "UseDictationOptions", file: "packages/chat/src/voice/use-dictation.ts", page: "reference/chat/use-dictation.md" },
   { type: "MicButtonProps", file: "packages/chat/src/components/MicButton.tsx", page: "reference/chat/mic-button.md" },
   { type: "UseReadAloudOptions", file: "packages/chat/src/voice/read-aloud/use-read-aloud.ts", page: "reference/chat/use-read-aloud.md" },
   { type: "ReadAloudProps", file: "packages/chat/src/components/ReadAloud.tsx", page: "reference/chat/read-aloud.md" },
   { type: "UseVoiceModeOptions", file: "packages/chat/src/voice/voice-mode/use-voice-mode.ts", page: "reference/chat/use-voice-mode.md" },
   { type: "OpenVoiceOptions", file: "packages/chat/src/session/voice-bridge.ts", page: "reference/chat/use-voice-mode.md" },
   { type: "VoiceControlProps", file: "packages/chat/src/components/VoiceControl.tsx", page: "reference/chat/voice-control.md" },
   { type: "QuoteButtonProps", file: "packages/chat/src/components/QuoteButton.tsx", page: "reference/chat/quote-button.md" },
   { type: "QuoteChipProps", file: "packages/chat/src/components/QuoteChip.tsx", page: "reference/chat/quote-chip.md" },
   { type: "QuoteChipsProps", file: "packages/chat/src/components/QuoteChip.tsx", page: "reference/chat/quote-chip.md" },
   ```
   The tables were written to have one row per property, but no check has confirmed it: the docs check will.
2. Optional: a root `package.json` script, `"check:voice-bundle": "node scripts/check-voice-bundle.mjs"`.
3. `node apps/docs/scripts/generate-partials.mjs`: `docs/reference/testing/{user,voice-mocks,skills}.md` changed.
4. Defects found in package source: none. One question for review: `@webmcp-agents/voice/local` exports the worker
   side (`TranscriberEngine`, `createMessageHandler`, the protocol and Voxtral types). They are now documented as the
   way to build `createLocalTranscriber`'s `worker` yourself; if they were meant to be internal, unexport them
   (`packages/voice/src/local/transcriber/index.ts`) and delete `docs/reference/voice/transcriber-engine.md`.

## Docs check pass

`node apps/docs/scripts/check-docs.mjs`: 32 problems → "295 pages, 247 example files, no problems". Stray sections became
`###` under the template's (voice-mocks, bridge-tools with a new Options table for `BridgeOptions`, the three voice
factory pages); the four long fences were Import blocks, compacted to ≤ 12 lines; four guide fences got `title=`; five
option rows added from the TSDoc (`chatTools` marked internal); six `_examples` lines wrapped (the text-selection test
only had its name shortened). `docs/reference/testing/voice-mocks.md` changed: regenerate the testing partial.
Docs-examples typecheck: every project clean except `packages/chat/src/selection/quotable.ts(73,10)` TS6133
`unselectable` unused, package source outside this group.
