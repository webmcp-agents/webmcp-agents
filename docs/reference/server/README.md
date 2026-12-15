---
slug: reference/server
description: "@webmcp-agents/server is the agent server: one route for the chat, voice, skills, server tools and telemetry, with sessions and limits."
---

# `@webmcp-agents/server`

`@webmcp-agents/server` is the agent server: `createWebMCPAgentServer` serves the chat's model steps, dictation,
read-aloud, realtime voice and the telemetry relay from one route, with sessions and limits, in any runtime with
`fetch` (Node 22+, Bun, Deno, edge runtimes). It holds the keys and the models; the page sends only an agent's id and a
model's name. It depends on `@webmcp-agents/core` and never imports `@webmcp-agents/client`. Agents are defined with
[`defineWebAgent`](../core/agent/define-web-agent.md) from `@webmcp-agents/core/agent`.

Install `core` beside it, since you import `@webmcp-agents/core/agent` directly:

```sh
pnpm add @webmcp-agents/core @webmcp-agents/server
```

## `server`

The `telemetry` option is on [The `telemetry` option](../../observability/telemetry-option.mdx).

| API | Description |
|---|---|
| [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) | One server for everything a page's agents need from the backend: the manifest, the chat, voice and the telemetry relay on one route, with sessions and limits, mounted in any framework. |
| [`defineServerTool`](./define-server-tool.md) | Define a tool that runs on the server, with the server's access: registered with createWebMCPAgentServer({ tools }) and named by id in an agent's tools. |
| [`defineSkill`](./define-skill.md) | Defines an agent skill inline, for runtimes without a file system or skills built in code. |
| [`listModels`](./list-models.md) | The model ids a provider key can use, read from the provider's own list, for the agent server's models. |
| [`LimitStore`](./limit-store.md) | Where the agent server's limits count: one method over your own database or key-value store, so every instance shares the counts. |
| [`remoteSkills`](./remote-skills.md) | Registers the skills a site publishes in its well-known agent-skills index, each checked against its digest. |
| [`skillsFrom`](./skills-from.md) | Reads a folder of Agent Skills (one sub-folder per skill, each with a SKILL.md) for the agent server. |
| [`toNodeHandler`](./to-node-handler.md) | The agent server as a Node (req, res) handler, for Express, Fastify and NestJS: every route under the mount, responses streamed as they are produced. |
| [`webMCPAgents`](./web-mcp-agents.md) | A Vite plugin that serves your production agent server file in vite dev, on the dev server's own origin, reloaded on every edit. |

## `server/testing`

| API | Description |
|---|---|
| [`mockChatServer`](./testing/mock-chat-server.md) | An in-memory agent server on a scripted model, for testing a chat or agent.invoke with no server. |
| [`mockModel`](./testing/mock-model.md) | A scripted AI SDK model for createWebMCPAgentServer: no provider key, no network. |
| [`chatRequest, readChatStream, withSession`](./testing/server-requests.md) | Build agent-server chat requests, read the streamed answer, carry a session. |
| [`loadSkill, readSkillFile, skillMarkdown, mockSkillOrigin`](./testing/skills.md) | Test agent skills: script a skill load, write a SKILL.md, serve remote skills from a stubbed origin. |
| [`mockSpeechServer, mockTranscriptionModel, mockSpeechModel, transcriptionRequest, speechRequest, wavPhrase`](../client/testing/voice-mocks.md#mockspeechserveroptions) | Test the voice routes: an in-memory transcription and speech endpoint, scripted AI SDK voice models, and the requests the page makes. Documented with the client's voice mocks. |
