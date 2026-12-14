# @webmcp-agents/voice

## 0.8.0

### Patch Changes

- Updated dependencies [[`74da2ac`](https://github.com/webmcp-agents/webmcp-agents/commit/74da2ac90cd049689ed4fe3171a9c71beebe0717)]:
  - @webmcp-agents/chat@0.8.0

## 0.7.1

### Patch Changes

- [#19](https://github.com/webmcp-agents/webmcp-agents/pull/19) [`465db9b`](https://github.com/webmcp-agents/webmcp-agents/commit/465db9bcfaeb163defe99491cd901366cdbd9d09) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Realtime voice keeps going after a tool call: when a stray reply (noise, a cough) held the response slot, the follow-up is retried once it closes, and tool calls no longer wait for the person's transcript. Replies stay in the person's language, the transcription prompt keeps one script and ignores noise.
  
  The chat's voice row is a call: an orb whose wave follows the microphone while listening and the agent's voice while speaking (`outputLevel`), a mute control and an End button; the text box and dictation hide while a session runs. The composer shows the voice button when empty and Send once there is text. Model-written text in bubbles and the `ui` catalog takes its own direction per paragraph, so Arabic reads right to left on an English page.
  
  On a phone, the open chat sheet sets `--wa-chat-inset-bottom` on `<html>` (the composer's height from the bottom), and the devtools launcher keeps above it instead of covering the composer's main button.
- Updated dependencies [[`465db9b`](https://github.com/webmcp-agents/webmcp-agents/commit/465db9bcfaeb163defe99491cd901366cdbd9d09)]:
  - @webmcp-agents/chat@0.7.1

## 0.7.0

### Minor Changes

- [#15](https://github.com/webmcp-agents/webmcp-agents/pull/15) [`ce39630`](https://github.com/webmcp-agents/webmcp-agents/commit/ce396309cd407250373ebe584fd9758ff65b7ef8) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - **One visible change for existing pages:** a tool that waits for confirmation now shows **Confirm** and **Decline** on its card in the chat. A page that uses none of the new props otherwise renders the same chat, with the same parts in the same order. The person still confirms; the agent never can. A trusted click on the page control or on the chat's Confirm releases the call, and a spoken "yes", a scripted click or a marker outside the library's UI does not.
  
  **Deploy the page and its endpoint together.** A page on this version can send a quoted passage (a `quote` part) and a call waiting for an answer (the `awaiting-answer` state), which a 0.6 server refuses with a 400. Ship the page and `/api/chat` in the same deploy. If a rollback leaves such a conversation in `sessionStorage`, New chat (or closing the tab) clears it.
  
  New in this release:
  
  - **Human in the loop.** Confirm or decline a parked tool from the chat. `@webmcp-agents/core` exports `CONFIRM_ATTR` and `DECLINE_ATTR` (`data-web-agents-confirm`, `data-web-agents-decline`): a trusted click on one inside `[data-web-agents-ui]` that names the waiting tool answers the gate. While the chat shows its Confirm, the gate waits up to 120 seconds instead of 10. The gate's `park` event carries `confirm: true`. `useAgentChat().toolPhase(part)` and the `ToolCard` slot get `confirmProps` and `declineProps` for a custom chat. Testing: `user.confirmInChat(tool)`, `user.declineInChat(tool)`.
  - **UI components in the chat.** A new entry, `@webmcp-agents/chat/ui`, holds a catalog of components the agent can show or ask with: `ask_confirmation`, `ask_choice`, `ask_form`, `show_list`, `show_card`, `show_table`, `show_details`, `show_notice`. Pass `<AgentChat ui={catalog} />` (or a subset), or define your own with `defineChatComponent`. A page that does not import the entry downloads none of it. Testing: `user.answer(component, value)`.
  - **Text selection.** `<AgentChat textSelection />` offers "Quote in chat" for text the person selects on the page (and `Alt+Shift+Q`). Quotes go with the next message and reach the model as escaped `<quote page="…">` blocks; up to 8 per message, 2,000 characters each. Mark text the chat must not quote with `data-agent-no-quote`. Testing: `user.select(text)`, `toHaveQuote`.
  - **Agent skills.** `createChatHandler({ skills })` gives the agent `SKILL.md` folders (`skillsFrom`), inline skills (`defineSkill`) and skills from other sites (`remoteSkill`, `remoteSkills`, pinned by SHA-256). The model lists them and loads one with the server tool `load_skill` when a task needs it; skills add knowledge only, never tools or confirmations. `defineWebAgent({ skills })` picks an agent's subset. Testing: `mockChatServer({ skills })`, `loadSkill`, `readSkillFile`, `mockSkillOrigin`.
  - **Voice.** A new package, `@webmcp-agents/voice`, behind three new chat props:
    - `transcriber`: dictation into the message box, on device (`createLocalTranscriber` from `/local`: Whisper, Moonshine, Voxtral), with the browser's own recognition (`createBrowserTranscriber`) or through your endpoint (`createCloudTranscriber` + `createTranscriptionHandler`).
    - `speaker`: read-aloud of replies, on device (`createLocalSpeaker`: Supertonic 3) or through your endpoint (`createCloudSpeaker` + `createSpeechHandler`).
    - `voice`: hands-free voice mode with three engines: `createCascadeVoice` (a transcriber, the chat's own agent, a speaker), `createRealtimeVoice` from `/realtime` (OpenAI or Google realtime models, via `createRealtimeHandler`), and `createElevenLabsVoice` from `/elevenlabs` (ElevenLabs Agents, via `createElevenLabsHandler` and `setupElevenLabsAgent`). The page's tools run under the cursor as in the typed chat, and gated tools still wait for a click.
    - Models download only after the person agrees, with the size shown. Model weights, workers and the optional peers (`@huggingface/transformers`, `onnxruntime-web`, `@elevenlabs/client`) load only in the factory that needs them, so a page without voice downloads none of it.
    - Hosted speech keys stay on the server: `ELEVENLABS_API_KEY`, `DEEPGRAM_API_KEY` (new optional peers `@ai-sdk/elevenlabs`, `@ai-sdk/deepgram`), and the existing OpenAI, Google, Mistral, Groq and xAI keys. `xai/` realtime models are reported as not enabled for now.
    - Testing: `mockTranscriber`, `mockSpeaker`, `mockVoice` (`@webmcp-agents/testing/chat`) and `mockSpeechServer`; no test needs a microphone, a model or a key.
  - **Telemetry.** Voice requests get their own spans; quoted text is recorded only when content recording is on, and then through the redactor.
  
  The chat's strings for all five features ship in English, Arabic and Spanish. Every new part has a `data-wa-part` name and every new color a `--wa-chat-*` variable. The shadcn registry gains `agent-ui` and seven voice blocks ported from ElevenLabs UI (`agent-voice-button`, `agent-live-waveform`, `agent-waveform`, `agent-bar-visualizer`, `agent-mic-selector`, `agent-speech-input`, `agent-conversation-bar`).

### Patch Changes

- Updated dependencies [[`ce39630`](https://github.com/webmcp-agents/webmcp-agents/commit/ce396309cd407250373ebe584fd9758ff65b7ef8)]:
  - @webmcp-agents/chat@0.7.0
