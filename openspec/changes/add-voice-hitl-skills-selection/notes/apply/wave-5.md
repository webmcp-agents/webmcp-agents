# Wave 5: who owns what

Group 4 (text selection) starts while group 8 finishes read-aloud in the shared chat files and groups 9 and 10
build voice mode. Groups 11 (ElevenLabs Agents) and 12 (registry voice blocks and examples) start once group 10's
bridge and group 9's voice control exist. `notes/apply/README.md` holds for everything else; `wave-3.md` explains
the two-turn rule, which applies here.

## The shared files (nobody's in turn 1; the orchestrator hands them out one session at a time)

- `packages/chat/src/customize/**`, `packages/chat/src/locales/**`, `packages/chat/src/chat.css`
- existing files in `packages/chat/src/components/**` (`AgentChat.tsx`, `Composer.tsx`, `MessageList.tsx`, …)
- `packages/chat/src/index.ts`, `packages/chat/src/types.ts`, `packages/chat/package.json`, `packages/chat/tsdown.config.ts`
- `packages/chat/src/server/index.ts`, `packages/chat/src/vite/**`, `packages/vercel-api/**`, `packages/telemetry/**`
- existing files in `packages/testing/src/**`
- every `meta.ts` under `docs/`, `docs/reference/chat/{agent-chat,chat-components,chat-parts,chat-messages,chat-error-codes}.md`,
  `docs/reference/chat/README.md`, `docs/reference/voice/README.md`, `docs/reference/testing/**`, `docs/security/**`
- `apps/docs/scripts/check-docs.mjs`, `knip.json`, root config files
- `registry/**`, `examples/nextjs/**`, `examples/flights/**`

Order for the second turns: group 8 (running) → group 9 → group 10 → group 4 → group 11 → group 12.

## Other groups' areas (never yours)

- `packages/chat/src/session/**`: group 9 (the voice bridge). `session/chat-ui.ts`, `packages/chat/src/ui/**`: group 3.
- `packages/chat/src/adapter/**`: groups 3 and 5 (just changed: one assistant message per model step,
  `fitStructuredContent`).
- `packages/chat/src/server/skills/**`: group 5. `server/transcription-handler.ts`: group 7.
  `server/speech-handler.ts`: group 8. `server/realtime-handler.ts`: group 10.
- `packages/voice/**`: groups 6 to 11. `packages/chat/src/voice/**`: groups 7, 8, 9.
- `examples/playground/**`: group 9.

## Group 4 (text selection): turn 1 owns

- new: `packages/chat/src/selection/**`; new component files `packages/chat/src/components/QuoteChip.tsx` and
  `QuoteButton.tsx`; new test files in `packages/chat/test/`
- the quote conversion on the server (task 4.7): `packages/chat/src/server/handler.ts`, `web-agent.ts`,
  `system-prompt.ts`, `validate.ts`. Group 5 changed these for skills (`createAgentUIStream`, `hideSkillText`,
  `rehydrateSkillCalls`, the step loop): re-read before editing and keep all of it working
- new: `packages/testing/src/matchers/to-have-quote.ts` (the file konsistent expects: it exports `toHaveQuote`)
- new: `docs/more/text-selection.mdx`, new files in `docs/_examples/`
- `examples/ecommerce/**` (task 4.13), written as if the `textSelection` prop were already on `AgentChat`
- `notes/selection.md` (task 4.1)

Turn 2 (shared files): the `textSelection` prop on `AgentChat`, chips in `Composer`, quotes in `MessageList`
(4.8), strings, parts, `ChatComponents`, the highlight rule and chip styles in `chat.css`, exports, `user.select`
and the matcher's registration in the testing kit, the telemetry test (4.9), docs rows and `meta.ts`,
`docs/security/redaction.md`, and, once group 12 has finished in `registry/**`, the registry's `agent-chat` block (4.11).

Task 4.1 without a build: do not run `next build` (builds are deferred and other sessions are mid-edit). Check
the `::highlight(wa-quote)` rule against the CSS parser Next.js 16 uses (Lightning CSS, from `node_modules`) in a
scratch script, record the outcome and the command in `notes/selection.md`, and name it as a thing the final
`next build` must confirm.

## Update: second turns for groups 9 and 10 run together

Group 8 is done, so groups 9 and 10 take their second turns at the same time, split by file:

- Group 9: `packages/chat/src/components/**`, `customize/**`, `locales/**`, `chat.css`, `src/index.ts`, `src/types.ts`,
  `packages/voice/vitest.config.ts`, `docs/reference/chat/**` rows, `docs/more/meta.ts`.
- Group 10: `packages/chat/src/server/index.ts`, `packages/chat/src/vite/**`, `packages/vercel-api/**`,
  `docs/security/limits.mdx`, `docs/more/deploy.md`, the "Hosted realtime" section of `docs/more/voice-mode.mdx`.

Files more than one running session adds a line to: `apps/docs/scripts/check-docs.mjs`, `knip.json`,
`docs/reference/voice/README.md`, `docs/reference/chat/README.md`, `docs/more/voice-mode.mdx`. For these: read the
file right before the edit, make one small `Edit` that adds only your lines, never rewrite the file, and never
reformat lines that are not yours.

## Group 11 (ElevenLabs Agents): turn 1 owns

- new: `packages/voice/src/elevenlabs/**`, new test files in `packages/voice/test/`
- new: `packages/chat/src/server/elevenlabs-handler.ts` (and a sibling file for the setup function if you split it),
  new chat test files for them
- new: `docs/reference/voice/create-eleven-labs-voice.md`, `docs/reference/chat/create-eleven-labs-handler.md`,
  `docs/reference/chat/setup-eleven-labs-agent.md`, new files in `docs/_examples/` (the vendor type stand-in included)
- `notes/elevenlabs-manual.md` as a checklist for the manual check (11.4 itself is deferred: it needs a real agent)

Reuse group 10's bridge (`notes/apply/10-hosted-realtime.md`, section 3.3: `runBridgeTool`, `pageTools`, `mayCall`,
`BRIDGE_TOOLS`, `BRIDGE_INSTRUCTIONS`); do not edit `packages/voice/src/bridge/**` or `src/realtime/**`.

Turn 2 (when the orchestrator says): the server index export, the dev route, the Vercel guard, the ElevenLabs
section of `docs/more/voice-mode.mdx`, `OPTION_TYPES`, the `docs/_examples` tsconfig `paths` and `knip.json` entries,
README rows, `packages/voice/package.json` (the optional peer `@elevenlabs/client`).

## Group 12 (registry voice blocks and examples): owns

- `registry/**` (the new blocks, `registry.json`, the `agent-chat` block's voice props, registry tests)
- `examples/nextjs/**` and `examples/flights/**`
- `docs/more/shadcn-chat-blocks.mdx`, `docs/examples/**`

Not group 12's: `examples/ecommerce/**` (group 4), `examples/playground/**` (group 9), and the `textSelection`
prop on the `agent-chat` block (group 4 adds it after group 12 is done). Group 12 codes against the chat's public
surface as groups 7, 8 and 9 describe it in their notes (`transcriber`, `speaker`, `voice` props; `useDictation`,
`useVoiceMode`; the `Transcriber`, `Speaker` and `VoiceEngine` contracts); group 9 is adding its exports to
`packages/chat/src/index.ts` right now, so an import that does not resolve yet is expected: list it in the note.

The copy into `examples/nextjs/components/web-agents` (12.3) is done once, by the orchestrator, in the final pass.
