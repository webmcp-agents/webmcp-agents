---
slug: reference/chat
description: "A chat widget whose agent works the live page through its WebMCP tools (document.modelContext)."
---

# `@webmcp-agents/chat`

A chat widget whose agent works the live page through its WebMCP tools (`document.modelContext`). The model runs on
your server (any frontier model through the Vercel AI SDK: Claude by default, or OpenAI, Gemini, DeepSeek, Grok,
Mistral, OpenRouter, Groq, HUMAIN Node, the AI Gateway) with the key server-side; every tool call runs in the browser, so the agent
cursor from `@webmcp-agents/core` plays as it does for any agent, and anything a form gates on a click waits for the
person. `defineWebAgent` gives the assistant its instructions, a tool subset and sub-agents, shared by the browser and
the server; each request is run by an AI SDK `ToolLoopAgent` built from it. The same adapter contract also takes an
on-device model ([`@webmcp-agents/local-agent`](../local-agent/README.md)). An agent can also be run from code with no chat on the page (`agent.invoke("…")`, or `useWebAgent(agent)` for live status).

## Install

```bash
pnpm add @webmcp-agents/chat
pnpm add @ai-sdk/anthropic   # the SDK of your model's provider, server only (none for the AI Gateway)
```

Peer dependencies: `react` and `react-dom` (≥ 18); optional, for the server: `@ai-sdk/anthropic`, `@ai-sdk/openai`,
`@ai-sdk/google`, `@ai-sdk/deepseek`, `@ai-sdk/xai`, `@ai-sdk/mistral`, `@openrouter/ai-sdk-provider`, `@ai-sdk/groq`,
`@ai-sdk/openai-compatible` (HUMAIN Node); install the one your model id needs. Optional `vite` (≥ 6, for the dev plugin).

## Entry points

| Import | What |
|---|---|
| `@webmcp-agents/chat` | The widget, `defineWebAgent` (with `agent.invoke`), `useWebAgent`, the cloud adapter, the session hook and reducer, tool helpers, adapter types |
| `@webmcp-agents/chat/agent` | `defineWebAgent` alone: plain data, importable from `vite.config.ts` and `api/chat.ts` |
| `@webmcp-agents/chat/server` | The agent server (`createWebMCPAgentServer`, `defineServerTool`, `toNodeHandler`), the `/api/chat` handler, `resolveModel`, `toToolLoopAgent`, system prompt, request schema |
| `@webmcp-agents/chat/vite` | Vite plugins that serve the agent server (`webMCPAgents`) or `/api/chat` in `vite dev` |
| `@webmcp-agents/chat/ui` | The [UI catalog](./chat-ui-catalog.md): `catalog`, the eight built-ins (`askConfirmation`, `askChoice`, `askForm`, `showList`, `showCard`, `showTable`, `showDetails`, `showNotice`), `defineChatComponent`, `createChatCatalog`, `safeUrl` |
| `@webmcp-agents/chat/chat.css` | The widget's styles |
| `@webmcp-agents/chat/locales/ar`, `/es` | The chat in Arabic and Spanish, one entry each ([Locales](./locales.md)) |

## Quick start

The chat panel, with the agent the page defines:

```tsx
import { AgentChat } from "@webmcp-agents/chat";
import "@webmcp-agents/chat/chat.css";

// Inside <WebAgentsProvider tools={tools}>:
<AgentChat agent={shopper} /> // the agent server at /api/agents, else /api/chat
```

The endpoint it talks to, on your server:

```ts api/chat.ts
import { createChatHandler } from "@webmcp-agents/chat/server";

const handler = createChatHandler({ agents });
export const GET = handler;
export const POST = handler;
```

And in development, the same endpoint from `vite dev`:

```ts vite.config.ts
import { webAgentsChatDev } from "@webmcp-agents/chat/vite";

// In defineConfig({ … }):
plugins: [react(), webAgentsChatDev({ agents })],
```

## APIs

| API | Entry | What it is |
|---|---|---|
| [`defineWebAgent`](./define-web-agent.md) | `@webmcp-agents/chat/agent` | An agent (instructions, tool subset, sub-agents, model) as plain data, shared by the browser and the server; `agent.invoke` runs it from code. Includes `WebAgent`, `WebAgentConfig`, `WebAgentInvokeOptions`, `WebAgentResult`, `WebAgentStep`, `selectTools`, `delegateTool`, `flattenWebAgents`. |
| [`<AgentChat>`](./agent-chat.md) | `@webmcp-agents/chat` | The launcher and docked chat panel, with `chat.css` theming; `model` names the agent server's models, `llm` an on-device one. Includes `AgentChatProps`, `ChatModelOptions`, `ModelName`. |
| [`ChatTheme`](./chat-theme.md) | `@webmcp-agents/chat` | Every visual value as a `--wa-chat-*` variable, and the theme object. Includes `ChatThemeInput`, `THEME_TOKENS`. |
| [`themeToCssVars`](./theme-to-css-vars.md) | `@webmcp-agents/chat` | A theme as CSS variables, for a page without React. Includes `ChatCssVar`. |
| [`defineChatTheme`](./define-chat-theme.md) | `@webmcp-agents/chat` | A theme, typed where it is written. |
| [`extendChatTheme`](./extend-chat-theme.md) | `@webmcp-agents/chat` | A theme with a few keys changed, in both color schemes or one. |
| [`dga`](./dga.md) | `@webmcp-agents/chat/themes/dga` | The DGA Platforms Code theme, light and dark. Includes `DgaThemeOptions` and DGA's scales. |
| [`ChatMessages`](./chat-messages.md) | `@webmcp-agents/chat` | Every string the chat shows, by key; `en`, the English catalog. Includes `ChatMessagesInput`, `Message`, `MessageKey`, `DeepPartial`. |
| [`defineChatMessages`](./define-chat-messages.md) | `@webmcp-agents/chat` | A catalog override, typed where it is written. |
| [`createTranslator`](./create-translator.md) | `@webmcp-agents/chat` | The catalog as a translate function, with locale formatting. Includes `Translate`, `ChatFormat`, `MessageValues`, `deepMerge`, `directionOf`. |
| [Locales](./locales.md) | `@webmcp-agents/chat/locales/*` | `ar` and `es`. |
| [Chat parts](./chat-parts.md) | `@webmcp-agents/chat` | Every element's `data-wa-part` name and state attributes. Includes `CHAT_PARTS`, `ChatPart`. |
| [`ChatComponents`](./chat-components.md) | `@webmcp-agents/chat` | Replace a part with your own component; `unstyled`. Includes `PartProps`, `IconName`, `ChatCustomization`. |
| [Chat error codes](./chat-error-codes.md) | `@webmcp-agents/chat` | Every failure as a code the catalog words. Includes `ChatErrorCode`, `CHAT_ERROR_CODES`, `chatErrorCode`. |
| [`adapterLabel`](./adapter-label.md) | `@webmcp-agents/chat` | An adapter's name in the page's language. |
| [`createWebMCPAgentServer`](./create-web-mcp-agent-server.md) | `@webmcp-agents/chat/server` | One server for every route a page's agents need (the manifest, the chat, voice, the telemetry relay), with sessions and limits, mounted in any framework. Includes `AgentServerOptions`, `AgentServerVoiceOptions`, `AgentServerSessionOptions`, `AgentServerLimits`, `AgentServerManifest`, `AgentServerTelemetry`, `WebMCPAgentServer`, `ServerModel`, `ServerModelSpec`, `SessionChallenge`, `BeforeContext`, `RequestHook`, `AGENT_SERVER_FEATURES`, `CHALLENGE_HEADER`. |
| [`defineServerTool`](./define-server-tool.md) | `@webmcp-agents/chat/server` | A tool that runs on the server, its result sealed to the session. Includes `ServerTool`, `ServerToolConfig`, `ServerToolContext`. |
| [`toNodeHandler`](./to-node-handler.md) | `@webmcp-agents/chat/server` | The agent server as a Node `(req, res)` handler, for Express, Fastify and NestJS. Includes `NodeHandler`, `NodeRequestLike`, `NodeResponseLike`. |
| [`LimitStore`](./limit-store.md) | `@webmcp-agents/chat/server` | Where the agent server's limits count: one method over your own store. Includes `LimitHit`, `createMemoryLimitStore`. |
| [`createChatHandler`](./create-chat-handler.md) | `@webmcp-agents/chat/server` | The `/api/chat` endpoint as a web-standard function. Includes `ChatHandlerOptions`, `ChatServerMessages`, `SERVER_MESSAGES`, `DEFAULT_MODEL`, `ReasoningLevel`, and the experimental run telemetry: `ChatTelemetryOptions`, `ChatObservability`, `ChatRefusal`, `ChatRequestContext`, `PrepareAgentContext`, `RUNTIME_CONTEXT_KEYS`. |
| [`createTranscriptionHandler`](./create-transcription-handler.md) | `@webmcp-agents/chat/server` | The dictation endpoint: one WAV phrase in, its text out, the provider key on the server. Includes `TranscriptionHandlerOptions`, `DEFAULT_TRANSCRIPTION_MODEL`, `TRANSCRIPTION_LIMITS`, `TRANSCRIPTION_LANGUAGE_HEADER`, `readWavHeader`, `VoiceObservability`, `VoiceSpanInfo`, `VoicePhraseInfo`, `VOICE_CALL_TELEMETRY`, `maskedProviderError`. |
| [`createRealtimeHandler`](./create-realtime-handler.md) | `@webmcp-agents/chat/server` | Voice mode's realtime endpoint: mints a short-lived credential for one hosted session whose instructions and tools the server sets. Includes `RealtimeHandlerOptions`, `RealtimeRequestContext`, `RealtimeEndpointInfo`, `RealtimeTokenResponse`, `DEFAULT_REALTIME_MODEL`, `REALTIME_LIMITS`, `REALTIME_BRIDGE_TOOLS`, `REALTIME_BRIDGE_INSTRUCTIONS`, `REALTIME_VOICE_NOTE`. |
| [`createElevenLabsHandler`](./create-eleven-labs-handler.md) | `@webmcp-agents/chat/server` | Voice mode's ElevenLabs endpoint: a conversation token for your ElevenLabs agent, the API key on the server. Includes `ElevenLabsHandlerOptions`, `ElevenLabsRequestContext`, `ElevenLabsEndpointInfo`, `ElevenLabsTokenResponse`, `ElevenLabsAllowedTool`, `ELEVENLABS_API_URL`, `ELEVENLABS_KEY_ENV`, `elevenLabsKey`. |
| [`setupElevenLabsAgent`](./setup-eleven-labs-agent.md) | `@webmcp-agents/chat/server` | Registers the two bridge tools on your ElevenLabs agent, once, from a script. Includes `ElevenLabsSetupOptions`, `ElevenLabsSetupResult`, `ElevenLabsSetupTool`, `ElevenLabsSetupError`, `ELEVENLABS_TOOL_TIMEOUT_SECS`, `elevenLabsBridgeTools`. |
| [`createSpeechHandler`](./create-speech-handler.md) | `@webmcp-agents/chat/server` | Read-aloud's speech endpoint: one sentence in, the provider's audio out, the key on the server, the length limit before any provider call. Includes `SpeechHandlerOptions`, `SpeechRequestContext`, `DEFAULT_SPEECH_MODEL`, `SPEECH_MAX_CHARS`. |
| [`onAgentRun`](./on-agent-run.md) | `@webmcp-agents/chat` | Experimental. Every agent run on the page as events: runs, model steps (with token usage), tool calls. Includes `AgentRunEvent`, `AgentRunListener`, `OnAgentRunOptions`, `RunRef`, `StepUsage`. |
| [`webMCPAgents`](./web-mcp-agents.md) | `@webmcp-agents/chat/vite` | A Vite plugin that serves your production agent server file in `vite dev`. Includes `WebMCPAgentsOptions`. |
| [`webAgentsChatDev`](./web-agents-chat-dev.md) | `@webmcp-agents/chat/vite` | A Vite plugin that serves `/api/chat` in `vite dev`. Includes `WebAgentsChatDevOptions`. |
| [`useWebAgent`](./use-web-agent.md) | `@webmcp-agents/chat` | Run an agent from a component with live status and no chat. Includes `WebAgentHandle`, `WebAgentStatus`, `UseWebAgentOptions`. |
| [`createCloudAdapter`](./create-cloud-adapter.md) | `@webmcp-agents/chat` | The adapter that talks to an `/api/chat` endpoint, for `agent.invoke`; the chat talks to the agent server itself. Includes `CloudAdapterOptions`, `turnstileHeaders`. |
| [`useAgentChat`](./use-agent-chat.md) | `@webmcp-agents/chat` | The chat as a `useChat`-shaped hook, to render with your own components. Includes `AgentChatState`, `AgentChatError`, `ToolPhase`, `UseAgentChatOptions`. |
| [`useTextSelection`](./use-text-selection.md) | `@webmcp-agents/chat` | Quoting page text for a chat of your own: the button's offer, the chips, the page's mark. Includes `placeQuoteButton`, `quoteExcerpt`, `QUOTE_HIGHLIGHT`, `TextSelectionControls`. |
| [`QuoteButton`](./quote-button.md) | `@webmcp-agents/chat` | The "Quote in chat" button at the end of the selection, and what a `components.QuoteButton` replacement gets. Includes `QuoteButtonProps`, `HoldSelectionProps`, `QuoteButtonPlace`, `PlaceRect`. |
| [`QuoteChip`](./quote-chip.md) | `@webmcp-agents/chat` | Quotes as chips: the composer's pending ones with their live region, and a sent message's. Includes `QuoteChips`, `SentQuotes`, `QuoteChipProps`, `QuoteChipsProps`. |
| [`quoteBlock`](./quote-blocks.md) | `@webmcp-agents/chat/agent` | Quoted passages as escaped `<quote page="…">` blocks for the model, and the system prompt's sentence about them. Includes `quoteBlocks`, `escapeQuoted`, `quotePagePath`, `QUOTES_NOTE`, `QuoteData`. |
| [`useDictation`](./use-dictation.md) | `@webmcp-agents/chat` | Dictation for a message box of your own: the microphone opened in the press, text at the caret, Escape to discard. Includes `UseDictationOptions`, `DictationControls`, `DictationState`, `DictationAnnouncement`, `createDictationDraft`, `DictationDraft`, `DraftState`. |
| [`MicButton`](./mic-button.md) | `@webmcp-agents/chat` | The composer's microphone button and the dictation model's download card. Includes `MicButtonProps`, `micButtonProps`, `DictationDownload`. |
| [`useReadAloud`](./use-read-aloud.md) | `@webmcp-agents/chat` | Read-aloud for a chat of your own: one reply at a time, its text parts only, started by the press. Includes `UseReadAloudOptions`, `ReadAloudControls`, `ReadAloudState`, `ReadAloudAnnouncement`, `canReadAloud`, `spokenText`. |
| [`ReadAloud`](./read-aloud.md) | `@webmcp-agents/chat` | A reply's speaker button and the on-device voice's download card. Includes `ReadAloudProps`, `readAloudProps`, `ReadAloudDownload`. |
| [`useVoiceMode`](./use-voice-mode.md) | `@webmcp-agents/chat` | Voice mode for a chat of your own: a `VoiceEngine`'s session started in the press, the conversation kept. Includes `UseVoiceModeOptions`, `VoiceModeControls`, `VoiceModeState`, `VoiceModeAnnouncement`, `OpenVoiceOptions`, `VoiceBridge`. |
| [`VoiceControl`](./voice-control.md) | `@webmcp-agents/chat` | The voice-mode control and its one download card for every model. Includes `VoiceControlProps`, `voiceControlProps`, `VoiceModeDownload`. |
| [Voice helpers](./voice-helpers.md) | `@webmcp-agents/chat` | What dictation, read-aloud and voice mode share: status, models, language, the download flow, the level meter, error codes. Includes `useVoicePrepare`, `VoicePrepare`, `VoiceReadiness`, `VoiceDownloadStatus`, `useVoiceStatus`, `useVoiceModels`, `selectedModel`, `useVoiceLanguage`, `primaryLanguage`, `languageName`, `supportsLanguage`, `voiceErrorCode`, `useLevelMeter`, `LEVEL_PROPERTY`, `prefersReducedMotion`, `READY`. |
| [`useAgentSession`](./use-agent-session.md) | `@webmcp-agents/chat` | Deprecated: the conversation in the chat's own message shape; use `useAgentChat`, which runs the same session. Includes `AgentSession`, `UseAgentSessionOptions`, `OpenVoiceOptions`, `VoiceBridge` (voice mode's `openVoice`). |
| [`resolveModel`](./resolve-model.md) | `@webmcp-agents/chat/server` | A `"<provider>/<model>"` id as an AI SDK model. Includes `modelAvailability`, `parseModelId`, `providerOptionsFor`, `displayName`, `PROVIDERS`, `ModelUnavailableError`. |
| [`toToolLoopAgent`](./to-tool-loop-agent.md) | `@webmcp-agents/chat/server` | A `WebAgent` as an AI SDK `ToolLoopAgent`. Includes `toToolLoopAgentSettings`, `toToolSet`. |
| [`buildSystemPrompt`](./system-prompt.md) | `@webmcp-agents/chat/server` | The system prompt the handler sends, and `DEFAULT_SYSTEM_PROMPT`. |
| [`chatRequestSchema`](./chat-request-schema.md) | `@webmcp-agents/chat/server` | The zod schema and `LIMITS` for the POST body. Includes `ChatRequest`, `chatTraceSchema`, `TRACE_ID`, `validTraceparent`, `isCrossSite`. |
| [Adapter types](./adapter-types.md) | `@webmcp-agents/chat` | The contract an adapter implements. Includes `AgentAdapter`, `AdapterStatus`, `AgentRunRequest`, `AgentStreamPart`, `AgentMessage`, `AgentPart`, `ToolDescriptor`, `ToolOutput`, `ToolCallState`. |
| [`callModelContextTool`](./call-model-context-tool.md) | `@webmcp-agents/chat` | Run one page tool for an agent, with a time limit and error codes. Includes `CallToolOptions`, `TOOL_TIMEOUT_MS`, `NAVIGATED`, `CANCELLED`, `isCancelled`. |
| [`listToolDescriptors`](./list-tool-descriptors.md) | `@webmcp-agents/chat` | The tools on the page right now, as a model sees them. |
| [`redactToolCall`](./redact-tool-call.md) | `@webmcp-agents/chat` | A tool call as a UI shows it: through the page's redaction rules, the tool's `sensitive` fields masked. Includes `ToolCallView`. |
| [`sessionReducer`](./session-reducer.md) | `@webmcp-agents/chat` | The session as a pure state machine. Includes `resumable`, `SessionAction`, `SessionState`, `SessionError`. |

## When a tool fails

A failed tool never ends the run: the result goes back to the model with a code (`Error [timeout]: …`), and the
system prompts say what to do per code. See [tool error codes](../core/tool-error.md) and
[`callModelContextTool`](./call-model-context-tool.md). If the run itself fails (the model, the network), Try again
resumes it from the last finished tool call ([`resumable`](./session-reducer.md#resumable)).

## Security

- The key never leaves the server; the client bundle contains no provider SDK.
- Every request is validated ([`chatRequestSchema`](./chat-request-schema.md)) and cross-site browser requests are
  refused (403).
- That is not abuse protection: a public deployment needs a `guard` ([`createChatHandler`](./create-chat-handler.md)).

## See also

- [`@webmcp-agents/local-agent`](../local-agent/README.md)
- [Tool error codes](../core/tool-error.md)
- [Deploy](../../more/deploy.md)
