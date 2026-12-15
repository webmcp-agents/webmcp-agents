# @webmcp-agents/client

## 0.9.1

### Patch Changes

- [#26](https://github.com/webmcp-agents/webmcp-agents/pull/26) [`347828b`](https://github.com/webmcp-agents/webmcp-agents/commit/347828bc9abe9aee6c3455edbac0427e0d28823d) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Realtime voice mode no longer stops after each tool. A question shown in the chat (`ask_choice` and the other `ask_*` components) is now answered by what the person says out loud; before, it waited for a click for ever, the AI SDK never asked the model to go on after a later tool, and the agent went quiet until the person spoke again. The engine also asks for the follow-up itself when a tool answers after its reply has ended. The agent can now hang up: hosted sessions get a third bridge tool, `end_call`, and voice mode ends (`reason: "agent"`) once the goodbye has been said.

- [#26](https://github.com/webmcp-agents/webmcp-agents/pull/26) [`386eeb8`](https://github.com/webmcp-agents/webmcp-agents/commit/386eeb829585774dc2f512ca6a21f892c859dbec) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Voice says why when the AI provider refuses the server's key. Dictation, read-aloud and voice mode used to end with
  "Voice failed" for any provider failure; the voice endpoints now answer a refused key as `provider_auth` (424), a
  used-up account as `provider_limit` (429), and the page shows the chat's own text for them ("The AI provider rejected
  the server's API key…"). This includes the realtime credential, whose failure the AI SDK reports by status only.
- Updated dependencies [[`3124d3b`](https://github.com/webmcp-agents/webmcp-agents/commit/3124d3b38d9b286074ed8b9fc862036e1dd3a4c4), [`347828b`](https://github.com/webmcp-agents/webmcp-agents/commit/347828bc9abe9aee6c3455edbac0427e0d28823d)]:
  - @webmcp-agents/core@0.9.1

## 0.9.0

### Minor Changes

- [#23](https://github.com/webmcp-agents/webmcp-agents/pull/23) [`a3007ed`](https://github.com/webmcp-agents/webmcp-agents/commit/a3007ed89f7afeeb8f15ab0768561e0172fd0b12) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - `useChatPanel()` from `@webmcp-agents/client/chat` opens, closes and toggles the page's `<AgentChat>` from any
  component, and `<AgentChat launcher={false}>` drops the chat's own button. Closing gives focus back to the control
  that opened the panel.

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
