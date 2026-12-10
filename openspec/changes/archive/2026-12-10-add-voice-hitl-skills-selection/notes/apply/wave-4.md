# Wave 4: who owns what

Groups 9 (voice mode: the cascade) and 10 (hosted realtime) start while groups 5, 7 and 8 finish their second
turns in the shared chat files. `notes/apply/README.md` holds for everything else; `wave-3.md` explains the
two-turn rule, which applies to both groups here.

## The shared files (not yours in turn 1)

Groups 5, 7 and 8 are editing these, one after the other:

- `packages/chat/src/customize/**`, `packages/chat/src/locales/**`, `packages/chat/src/chat.css`
- existing files in `packages/chat/src/components/**`
- `packages/chat/src/index.ts`, `packages/chat/src/types.ts`, `packages/chat/package.json`, `packages/chat/tsdown.config.ts`
- `packages/chat/src/server/index.ts`, `packages/chat/src/vite/**`, `packages/vercel-api/**`, `packages/telemetry/**`
- existing files in `packages/testing/src/**`
- every `meta.ts` under `docs/`, `docs/reference/chat/{agent-chat,chat-components,chat-parts,chat-messages,chat-error-codes}.md`,
  `docs/reference/chat/README.md`, `docs/reference/voice/README.md`, `docs/reference/testing/**`
- `apps/docs/scripts/check-docs.mjs`, `knip.json`, root config files
- `registry/**`, `examples/ecommerce/**`, `examples/nextjs/**`, `examples/flights/**`

## Group 9 (the cascade): turn 1 owns

- `packages/voice/src/cascade/**`, new test files in `packages/voice/test/`
- existing files in `packages/chat/src/session/**` (the bridge that gives an engine its `VoiceContext` lives here;
  nobody else edits the session this wave)
- new: `packages/chat/src/voice/voice-mode/**`, `packages/chat/src/components/VoiceControl.tsx`, new chat test files
- new: `docs/more/voice-mode.mdx`, new pages in `docs/reference/voice/`, new files in `docs/_examples/`
- `examples/playground/**`

Turn 2 (shared files): the `voice` prop on `AgentChat`, strings, parts, tokens, error codes, exports, docs wiring.

## Group 10 (hosted realtime): turn 1 owns

- `packages/voice/src/realtime/**`, `packages/voice/src/bridge/**`, new test files in `packages/voice/test/`
- new: `packages/chat/src/server/realtime-handler.ts`, new chat test files for it
- new pages in `docs/reference/voice/` and `docs/reference/chat/`, new files in `docs/_examples/`

Group 10 needs what group 9 builds in the session (the `VoiceContext` the chat hands an engine). It is being
written at the same time, so code against the contract in `notes/apply/06-voice-foundations.md` (section 3.1)
and test with `mockVoice` and a hand-made `VoiceContext`; never against group 9's files.

Turn 2 (shared files, after group 9's): the server index export, the dev route, the Vercel guard, the realtime
section of `docs/more/voice-mode.mdx` (group 9 creates the page), `docs/security/limits.mdx`, docs wiring.
