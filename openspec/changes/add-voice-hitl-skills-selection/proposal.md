# Proposal

Plan: voice, human in the loop, a UI catalog, agent skills and text selection for the chat

Target release: a minor on the fixed group, plus a new package `@webmcp-agents/voice` · Baseline: **v0.6.0** (`1de0481`)

Dec 10, 2026 · @Mustafa Elsayed

## Why

The chat is text-only end to end: a message is text, reasoning or a tool call, the composer holds a string, and a
tool that needs the person's confirmation can only be confirmed by a click on the page control, which the open chat
panel often covers. A person cannot speak to the agent, hear it, answer a question it asks with a click, point it at
text on the page, or give it site knowledge that is too long for the instructions.

This change adds those five things in one release because they share groundwork: new message part kinds, a
composer that carries more than text, and tool calls that the chat itself answers.

## What Changes

In scope:

- **Human in the loop.** A parked confirmation can be confirmed or declined in the chat as well as on the page
  control. Both need the person's real click; a script can confirm in neither place. The page-only wording in the
  docs is replaced.
- **UI catalog.** The model can show components in the conversation and ask the person through them: a
  confirmation, a choice, a form, a list, a card, a table, details and a notice. Each is a tool the chat answers;
  what the person clicks, picks or submits is the tool's result. Apps can add their own components. Off unless the
  app passes a catalog.
- **Text selection.** With the chat open and `textSelection` on, selected page text can be sent to the chat as a
  quote: a button at the selection, a keyboard shortcut, removable chips in the composer, several quotes per
  message. The model receives each quote as quoted data, apart from the person's words.
- **Agent skills.** `SKILL.md` skills (the Agent Skills format) from a folder, inline, or a URL fetched by the
  server at runtime. The model sees each skill's name and description and loads the body when it needs it. Skills
  are instructions and reference files only: nothing in a skill is executed.
- **Speech to text.** A microphone button in the composer. One `Transcriber` contract with on-device models
  (Whisper base and small, Moonshine English and Arabic, Voxtral Realtime as an opt-in), hosted transcription
  through the chat server, and the browser's own on-device recognition.
- **Text to speech.** Read-aloud on assistant messages and the voice for voice mode. One `Speaker` contract with
  an on-device model (Supertonic 3 for every language it supports, English, Spanish and Arabic included) and hosted
  voices through the chat server.
- **Realtime voice.** A voice mode with three engines behind one `VoiceEngine` contract: a cascade (voice
  detection, transcription, the existing chat run, speech) that works with any adapter and can run offline; the AI
  SDK's realtime sessions (OpenAI and Google; xAI stays off until its token can carry the session's instructions);
  and ElevenLabs Agents.
- **Registry blocks.** Voice blocks ported from ElevenLabs UI (MIT) onto the registry's Base UI primitives, a block
  that renders the UI catalog, and confirm / decline controls in `agent-tool`.
- **Docs.** A page per feature, a reference page per new public API, the security pages for remote skills and
  limits, and the examples updated to match. Each task group lands its own docs.

Nothing is breaking. A page that passes none of the new props renders and behaves as in v0.6.0, except that a
parked tool's card now carries Confirm and Decline buttons.

### Out of scope

| Not in this change | Why |
| --- | --- |
| A command-line tool to download and pin skills | No package ships a CLI today. Remote skills are fetched at runtime; a pin (`integrity`) covers the supply-chain risk. A CLI can add vendoring later without changing the skill contract. |
| Running a skill's `scripts/` | The chat has no sandbox. Scripts are never read or run. |
| Skills for the on-device adapter | Skills live on the chat server. `createLocalAdapter` runs in the browser with small models and gets none in this release. |
| Model-composed layouts (json-render, A2UI) | The catalog is a fixed set of typed components. A layout language is a separate decision with its own dependency. |
| The AI SDK's server-side tool approval (`toolApproval`) | Page tools have no server `execute`; the gate is in the page, where the person is. |
| A self-hosted voice pipeline (Pipecat, LiveKit Agents) | Needs WebRTC and GPU infrastructure the packages do not run. |
| The 3D `orb` from ElevenLabs UI | It needs three.js. The bar visualizer and waveform cover the same states. |
| Voice cloning, custom voices, speaker identification | Not needed to talk to a page. |
| Quoting from images, PDFs or other frames | Selection is text in the page's own document. |

## Capabilities

### New Capabilities

- `human-in-the-loop`: how a person answers the agent from the chat: confirming or declining a parked tool, and
  what the model is told for each outcome.
- `chat-ui-catalog`: components the model can show in the conversation, the built-in set, custom components, and
  how an interaction becomes a tool result.
- `text-selection`: sending selected page text to the chat as quotes, what is never quotable, and how quotes reach
  the model.
- `agent-skills`: skills on the chat server: sources, per-agent subsets, on-demand loading, remote fetching and
  its safeguards.
- `speech-to-text`: dictating into the composer: the transcriber contract, its three kinds, model download and
  microphone permission.
- `text-to-speech`: hearing replies: the speaker contract, read-aloud, language-based model choice.
- `realtime-voice`: voice mode: the engine contract, the cascade, AI SDK realtime sessions, ElevenLabs Agents,
  interruption and tool calls.

### Modified Capabilities

- `chat-customization`: the new surfaces (voice controls, quote chips, catalog components, confirm and decline)
  are named parts, replaceable components and catalog strings in English, Arabic and Spanish.
- `model-providers`: transcription, speech and realtime models resolve from `<provider>/<model>` ids with the same
  missing-key and missing-package messages; a realtime session never gives the browser a provider key.
- `data-redaction`: quotes and transcripts follow the redaction rules; sensitive controls are never quotable.
- `testing-kit`: voice, quotes and chat answers are testable without a microphone, a speaker, a model or a key.

## Baseline and release

- Change name: `add-voice-hitl-skills-selection`
- Baseline: v0.6.0 (`1de0481`)
- Release: a minor changeset on the fixed group; `@webmcp-agents/voice` is published for the first time at that
  version.
- The AI SDK stays at `ai@^7.0.163`: that version already exports `transcribe`, `generateSpeech`,
  `experimental_streamTranscribe`, `experimental_streamSpeech` and the realtime types (checked in
  `node_modules/ai/dist/index.d.ts` and `docs/03-ai-sdk-core/36-realtime.mdx`).

## Impact

**New package.** `@webmcp-agents/voice` (browser): on-device transcribers and speakers in Web Workers, the
browser-recognition transcriber, the clients for the hosted endpoints, and the three voice engines. Depends on
`@webmcp-agents/chat` and `@webmcp-agents/core`; chat never imports it. Needs the package files konsistent requires,
`knip.json` entries and `docs/reference/voice/`.

**`@webmcp-agents/core`.** `confirm.ts`: a parked confirmation is also answered by a trusted click on a control in
library UI that names the tool (`data-web-agents-confirm`, `data-web-agents-decline`), and it waits longer while
library UI shows it. `events.ts`: `park` says whether it can be confirmed. No new exported function confirms a call.
The size budgets hold.

**`@webmcp-agents/chat`.** `types.ts` (a `quote` part, the `Transcriber`, `Speaker` and `VoiceEngine` types),
`session/` (send with quotes, chat-answered tools, voice turns), `adapter/wire.ts` (server-answered tool calls),
`server/validate.ts` and `shared.ts` (the new part and limits), `server/handler.ts`, `server/web-agent.ts`,
`server/system-prompt.ts` (skills, quotes), `server/models.ts` (speech and realtime models), new server handlers
for transcription, speech and realtime sessions, `components/` (composer, tool card, quote chips, voice controls,
catalog components), `customize/` (strings, parts, components), `locales/ar.ts`, `locales/es.ts`, `chat.css`,
`agent.ts` (`skills`), `vite/` (skills and the speech routes in dev). A new entry `@webmcp-agents/chat/ui` holds the
catalog so a page ships only the components it imports.

**Other packages.** `@webmcp-agents/testing` (mocks and helpers), `@webmcp-agents/vercel-api` (the guards around
the new routes), `registry/` (new blocks, `agent-tool`, `agent-chat`), `examples/*` (docs are the source of truth
for them), `examples/nextjs/components/web-agents` (the identical copies).

**Public API (all additive).** `AgentChatProps` gains `textSelection`, `ui`, `transcriber`, `speaker` and `voice`;
`ChatComponents`, `ChatMessages` and `CHAT_PARTS` gain entries; `useAgentChat` exposes quotes, pending asks and
the confirm and decline props; `createChatHandler` gains `skills`; `defineWebAgent` gains `skills`;
`@webmcp-agents/chat/server` gains the speech and realtime handlers and the skill helpers.

**Peer dependencies.** `@webmcp-agents/voice`: `@huggingface/transformers` (Whisper, Moonshine, Voxtral),
`onnxruntime-web` (Supertonic 3) and `@elevenlabs/client` (ElevenLabs Agents), all optional and loaded only by the
factory that needs them. `@webmcp-agents/chat`: `@ai-sdk/elevenlabs` and `@ai-sdk/deepgram` as optional peers for
hosted speech, loaded on the server only.

**Environment variables.** `ELEVENLABS_API_KEY` and `DEEPGRAM_API_KEY`, server-side only, added to
`globalPassThroughEnv`. Both match the Vite dev plugin's `*_API_KEY` pass-through and its `VITE_` secret guard.

**Client bundle.** A page that imports none of the new entries downloads no model code, no worker and no catalog
component. Model weights are fetched only after the person asks for them.

**Docs.** New pages in `docs/more/` and `docs/security/`, reference pages in `docs/reference/chat/`,
`docs/reference/core/` and the new `docs/reference/voice/`, the five pages that state the page-only confirmation
rule, `apps/docs/scripts/check-docs.mjs` (`OPTION_TYPES`), `docs/_examples/`, the generated token partial and
`CLAUDE.md`.
