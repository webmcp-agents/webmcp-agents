# @webmcp-agents/client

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
