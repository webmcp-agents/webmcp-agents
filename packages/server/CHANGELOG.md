# @webmcp-agents/server

## 0.9.1

### Patch Changes

- [#25](https://github.com/webmcp-agents/webmcp-agents/pull/25) [`3124d3b`](https://github.com/webmcp-agents/webmcp-agents/commit/3124d3b38d9b286074ed8b9fc862036e1dd3a4c4) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Fix two 0.9.0 upgrade problems.
  
  - `@webmcp-agents/server`: the optional telemetry peers (`@ai-sdk/otel`, `@opentelemetry/api`, `@opentelemetry/sdk-trace`
    and the OTLP proto / gRPC exporters) no longer break `next build` (Turbopack or webpack) in an app that has not
    installed them. Their `import()`s carry `webpackIgnore` / `turbopackIgnore` / `@vite-ignore`, so bundlers leave them to
    Node at request time; an app with telemetry off needs no `resolveAlias` stubs.
  - `webmcp-agents-migrate`: a `@webmcp-agents/core`, `client` or `server` dependency already in package.json below the
    codemod's version now moves up to it (it left `core` at its old range).

- [#26](https://github.com/webmcp-agents/webmcp-agents/pull/26) [`347828b`](https://github.com/webmcp-agents/webmcp-agents/commit/347828bc9abe9aee6c3455edbac0427e0d28823d) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Realtime voice mode no longer stops after each tool. A question shown in the chat (`ask_choice` and the other `ask_*` components) is now answered by what the person says out loud; before, it waited for a click for ever, the AI SDK never asked the model to go on after a later tool, and the agent went quiet until the person spoke again. The engine also asks for the follow-up itself when a tool answers after its reply has ended. The agent can now hang up: hosted sessions get a third bridge tool, `end_call`, and voice mode ends (`reason: "agent"`) once the goodbye has been said.

- [#26](https://github.com/webmcp-agents/webmcp-agents/pull/26) [`386eeb8`](https://github.com/webmcp-agents/webmcp-agents/commit/386eeb829585774dc2f512ca6a21f892c859dbec) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Voice says why when the AI provider refuses the server's key. Dictation, read-aloud and voice mode used to end with
  "Voice failed" for any provider failure; the voice endpoints now answer a refused key as `provider_auth` (424), a
  used-up account as `provider_limit` (429), and the page shows the chat's own text for them ("The AI provider rejected
  the server's API key…"). This includes the realtime credential, whose failure the AI SDK reports by status only.

- [#26](https://github.com/webmcp-agents/webmcp-agents/pull/26) [`3cff3df`](https://github.com/webmcp-agents/webmcp-agents/commit/3cff3df1bcc68c70aaed40342ad766b215f155b2) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Voice mode's transcription takes the page's language as the likely one. A short English "yes" was transcribed as
  Japanese "はい": with no language set, the provider guesses from a word or two. The transcription prompt now names the
  page's language as a hint, so a short or unclear phrase is read in it, while a person who speaks another language is
  still transcribed in theirs. An app that sets `inputAudioTranscription.language` or its own prompt is unchanged.
- Updated dependencies [[`3124d3b`](https://github.com/webmcp-agents/webmcp-agents/commit/3124d3b38d9b286074ed8b9fc862036e1dd3a4c4), [`347828b`](https://github.com/webmcp-agents/webmcp-agents/commit/347828bc9abe9aee6c3455edbac0427e0d28823d)]:
  - @webmcp-agents/core@0.9.1

## 0.9.0

### Minor Changes

- [#23](https://github.com/webmcp-agents/webmcp-agents/pull/23) [`393be70`](https://github.com/webmcp-agents/webmcp-agents/commit/393be70fbde78c732b3c2193a115cad951e48971) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Three packages, named for where the code runs: `@webmcp-agents/core` (tools, agents, the cursor, shared by both),
  `@webmcp-agents/client` (the page: React, the chat, voice, on-device models, telemetry, devtools) and
  `@webmcp-agents/server` (one agent server). They replace `@webmcp-agents/react`, `chat`, `voice`, `local-agent`,
  `telemetry`, `devtools`, `tools`, `testing` and `polyfill`, which are no longer published.
  
  - One agent server: `createWebMCPAgentServer` serves chat, transcription, speech, realtime voice, telemetry and a
    manifest under one route (`/api/agents`), with sessions, limits, named `models`, and server tools
    (`defineServerTool`, sealed results, `confirm`). `webMCPAgents` from `@webmcp-agents/server/vite` serves it in dev.
  - The page reads the manifest: `<WebAgentsProvider endpoint challenge>`, `<AgentChat model llm>` with server model
    names and `createLocalLLM`; dictation, read-aloud and voice mode turn on from the server.
  - Renamed: `createServerTranscriber`, `createServerSpeaker` (were `createCloud*`). ElevenLabs is no longer in the
    packages; the Next.js example shows it as app code.
  - Each entry exports its main APIs and documented building blocks only.
  
  Breaking. Upgrade with the codemod, which rewrites imports and package.json and lists what needs a hand:
  
  ```sh
  npx -p @webmcp-agents/core@^0.9 webmcp-agents-migrate          # dry run: prints the diff
  npx -p @webmcp-agents/core@^0.9 webmcp-agents-migrate --write
  ```
  
  Every moved, renamed and removed API, with what replaces it: https://webmcp-agents.dev/docs/more/migration

### Patch Changes

- Updated dependencies [[`393be70`](https://github.com/webmcp-agents/webmcp-agents/commit/393be70fbde78c732b3c2193a115cad951e48971)]:
  - @webmcp-agents/core@0.9.0
