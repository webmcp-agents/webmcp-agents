# Wave 3: who owns what

Four sessions run at once in this wave: group 3 (UI catalog), group 5 (agent skills), group 7 (speech to text) and
group 8 (text to speech). This file says which existing files each may edit. A new file is always yours when it sits
where your brief says. `notes/apply/README.md` still holds for everything else.

## Two turns for groups 5, 7 and 8

Group 3 holds the shared chat files for the whole wave. Groups 5, 7 and 8 work in two turns:

- **Turn 1 (now):** everything in your own files and new files. Write code as if your edits to the shared files
  were already there. List each shared-file edit you still need under "Pending edits in others' files" in your
  note, exact enough to apply, then end your turn.
- **Turn 2 (when the orchestrator messages you):** you get the shared files to yourself. Apply your pending edits,
  finish what depended on them, run your typechecks, update your note.

## The shared files (group 3 in turn 1; then one session at a time)

- `packages/chat/src/customize/**`, `packages/chat/src/locales/**`, `packages/chat/src/chat.css`
- existing files in `packages/chat/src/components/**` and `packages/chat/src/session/**`
- `packages/chat/src/index.ts`, `packages/chat/src/types.ts`, `packages/chat/tsdown.config.ts`,
  `packages/chat/package.json`
- existing files in `packages/testing/src/**`, except those listed for group 5
- `docs/more/meta.ts`, `docs/reference/chat/meta.ts`, `docs/reference/chat/{agent-chat,chat-components,chat-parts,chat-messages,chat-error-codes}.md`,
  `docs/reference/testing/**`, `docs/more/ask-the-person.mdx`, `docs/more/shadcn-chat-blocks.mdx`
- `apps/docs/scripts/check-docs.mjs`, `docs/_examples/package.json`, `docs/_examples/tsconfig.json`
- `knip.json`, `konsistent.json`, `turbo.json`, root `package.json`, `biome.json`
- `registry/**`, `examples/ecommerce/**`

## Group 3 (UI catalog): turn 1 owns

The shared files above, plus new files under `packages/chat/src/ui/**`, `packages/chat/test/**` (new files),
`registry/default/agent-ui/**`, `docs/more/chat-ui-components.mdx`, new pages in `docs/reference/chat/`,
new files in `docs/_examples/`.

Not group 3's: `packages/chat/src/server/**`, `src/agent.ts`, `src/vite/**`, `src/adapter/**`, `src/shared.ts`
(group 5), and new files other groups add under `packages/chat/src/components/` and `packages/chat/src/voice/`.

## Group 5 (agent skills): turn 1 owns

- existing files in `packages/chat/src/server/**` except `models.ts` and `model-error.ts` (nobody edits those two)
- `packages/chat/src/agent.ts`, `packages/chat/src/vite/**`, `packages/chat/src/adapter/**`, `packages/chat/src/shared.ts`
- `packages/testing/src/chat/mock-chat-server.ts`, `packages/testing/src/server/**`
- `docs/security/**`, `docs/reference/chat/{create-chat-handler,define-web-agent,web-agents-chat-dev,system-prompt,chat-request-schema}.md`
- new: `packages/chat/src/server/skills/**`, test files, `docs/more/agent-skills.mdx`, new reference pages,
  new files in `docs/_examples/`
- `examples/nextjs/**`

Groups 7 and 8 add new files in `packages/chat/src/server/` (`transcription-handler.ts`, `speech-handler.ts`):
leave them alone, and do not export them (their turn 2 does).

## Group 7 (speech to text): turn 1 owns

- `packages/voice/src/browser/**`, `packages/voice/src/cloud/transcriber/**`, `packages/voice/src/local/transcriber/**`,
  new test files in `packages/voice/test/`
- new: `packages/chat/src/server/transcription-handler.ts`; new files under `packages/chat/src/voice/` (shared
  voice helpers for the chat UI and everything for dictation) and `packages/chat/src/components/MicButton.tsx`;
  new chat test files
- `packages/telemetry/**`, `packages/vercel-api/**`
- `docs/reference/voice/meta.ts`, new pages in `docs/reference/voice/` and `docs/reference/chat/`,
  `docs/more/voice-input.mdx`, new files in `docs/_examples/`

Turn 2 (shared files): the `transcriber` prop and the mic button in `AgentChat` / `Composer`, strings, parts,
tokens, error codes, the server index export, the dev route in `src/vite/`, the testing kit export, docs wiring.

## Group 8 (text to speech): turn 1 owns

- `packages/voice/src/cloud/speaker/**`, `packages/voice/src/local/speaker/**`, `packages/voice/package.json`,
  new test files in `packages/voice/test/`
- new: `packages/chat/src/server/speech-handler.ts`; new chat test files for it
- new pages in `docs/reference/voice/` and `docs/reference/chat/`, `docs/more/read-aloud.mdx`, new files in
  `docs/_examples/`
- only if the Kokoro spike says no-go: R-TTS-5 in `specs/text-to-speech/spec.md` and D32 in `design.md`
- the only session that may run `pnpm install` this wave

Turn 2 (shared files, after group 7's turn 2, so its helpers in `packages/chat/src/voice/` can be reused): the
`speaker` prop and `ReadAloud` in the chat, strings, parts, tokens, the server index export, the dev route, the
Vercel guard, the telemetry span, docs wiring.
