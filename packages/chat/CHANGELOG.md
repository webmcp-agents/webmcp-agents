# @webmcp-agents/chat

## 0.8.0

### Minor Changes

- [#21](https://github.com/webmcp-agents/webmcp-agents/pull/21) [`74da2ac`](https://github.com/webmcp-agents/webmcp-agents/commit/74da2ac90cd049689ed4fe3171a9c71beebe0717) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The chat is rebuilt on shadcn components over React Aria, kept inside the package and bundled with it. An app installs nothing new: no React Aria, no Tailwind and no icon set. `@webmcp-agents/chat/chat.css` keeps its path, is compiled at build time, stays unlayered, and every value still resolves to a `--wa-chat-*` variable.
  
  The model's thoughts show by default as a collapsed row ("Thinking…", then "Thought for 5s"). The cloud adapter now streams them: `AgentStreamPart` gains two optional parts, `reasoning-start` and `reasoning-delta`, and `reasoning` an optional `id` that ties the finished, signed thought to them. A custom adapter that yields only the finished `reasoning` keeps working, and what is stored and sent back is unchanged. Tool calls and sub-agent runs use the same row shape. A parked confirmation stays open with Confirm and Decline. The eight `ui` catalog components use the same fields, radio and checkbox groups, table and alert.
  
  New theme keys cover hover, pressed, selected and disabled for each button variant, input borders (hover, focus, error, read-only, the focus underline), links and control sizes. Their defaults reproduce the previous look.
  
  `colorScheme` now wins over the OS and over any ancestor. `extendChatTheme` builds a theme on another one. The first preset is DGA: `import { dga } from "@webmcp-agents/chat/themes/dga"`, then `theme={dga()}`. It is its own entry, so an app that does not import it does not ship it.
  
  The adapter switcher, the working indicator, the jump-to-latest button, the resize handle, the quote list and a tool's result can now be replaced through `components`. A new `overlays` part holds popovers and tooltips. The live UX review's fixes are included: touch targets, hover only on hover devices, focus order, pressed and busy states, announcements, high-contrast modes, "Stopped" on a reply cut short with Stop, "New messages" on the jump button, and "Not now" on a voice download offer.
  
  The thread is spaced in three steps: tool and thought rows of one reply sit together, the reply close to them, and a new turn further apart. The restore button sits beside your message instead of over its bottom edge, so the bubble's padding is even (its confirm question opens on a line under the bubble). The read-aloud button is tucked under its reply, a finished tool row drops its "Done" label (the tick says it), and a bubble's padding now follows the theme's `space.padBubble`. A disabled voice or dictation button says why in its tooltip (`hint` on the `VoiceControl` and `MicButton` slots).
  
  Editor suggestions: `createChatHandler`, `createSpeechHandler` and `createTranscriptionHandler` now suggest model ids for `model` (the option is typed `ModelId | LanguageModelInstance` and its speech and transcription twins; a union with the AI SDK's own model types switched the suggestions off). `listModels` suggests `"groq"` and `"humain"`, and `locale` suggests `"en"`, `"ar"` and `"es"` (`ChatLocale`). Every string and every provider model is still accepted.
  
  `catalog` from `/ui` has each built-in component under its name (`catalog.askChoice`) and keeps each one's own type, and `createChatCatalog` keeps the types of the list it is given. `ui` also takes an object of components by name (`ui={{ askChoice, showCard, showSeatMap }}`, `ui={{ ...catalog, showSeatMap }}`; types `ChatCatalogMap`, `ChatCatalogInput`), where the editor suggests the built-in names.
  
  Nothing is breaking: every prop, type, entry point, `data-wa-part` name, role, accessible name, message key and `--wa-chat-*` variable keeps working. The nesting and order of elements inside a tool card, the composer and a message have changed. An app that selects by element order there should select by part name (`[data-wa-part="…"]`) instead.

### Patch Changes

- Updated dependencies []:
  - @webmcp-agents/core@0.8.0

## 0.7.1

### Patch Changes

- [#19](https://github.com/webmcp-agents/webmcp-agents/pull/19) [`465db9b`](https://github.com/webmcp-agents/webmcp-agents/commit/465db9bcfaeb163defe99491cd901366cdbd9d09) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Realtime voice keeps going after a tool call: when a stray reply (noise, a cough) held the response slot, the follow-up is retried once it closes, and tool calls no longer wait for the person's transcript. Replies stay in the person's language, the transcription prompt keeps one script and ignores noise.
  
  The chat's voice row is a call: an orb whose wave follows the microphone while listening and the agent's voice while speaking (`outputLevel`), a mute control and an End button; the text box and dictation hide while a session runs. The composer shows the voice button when empty and Send once there is text. Model-written text in bubbles and the `ui` catalog takes its own direction per paragraph, so Arabic reads right to left on an English page.
  
  On a phone, the open chat sheet sets `--wa-chat-inset-bottom` on `<html>` (the composer's height from the bottom), and the devtools launcher keeps above it instead of covering the composer's main button.
- Updated dependencies []:
  - @webmcp-agents/core@0.7.1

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
  - @webmcp-agents/core@0.7.0

## 0.6.0

### Minor Changes

- [#11](https://github.com/webmcp-agents/webmcp-agents/pull/11) [`661fee5`](https://github.com/webmcp-agents/webmcp-agents/commit/661fee508b68ea040b3b416c23b5cdbf3df0d019) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Two new model providers in `@webmcp-agents/chat/server`:
  
  - **HUMAIN Node.** `WEB_AGENTS_MODEL=humain/<model-id>` with `HUMAIN_NODE_API_KEY`, through the optional peer `@ai-sdk/openai-compatible` (`>=3`). `listModels("humain", env)` shows the ids your key can use.
  - **Groq.** `WEB_AGENTS_MODEL=groq/<model-id>` (for example `groq/openai/gpt-oss-120b`) with `GROQ_API_KEY`, through the optional peer `@ai-sdk/groq` (`>=4`).
  
  Both keys stay on the server, like every other provider's. Nothing is breaking; the client bundle does not change.
  
  Fixes that come with them:
  
  - **Gateway flag.** `ProviderSpec` gains `gateway?: boolean` (default `true`). `openrouter/`, `groq/` and `humain/` ids set it to `false`, so with only an AI Gateway key they report their own missing key instead of rerouting to a gateway that does not know those ids.
  - **Model-aware reasoning.** `ProviderSpec.reasoning(level, model?)` takes the model id. Groq's GPT-OSS models get `reasoningEffort`, Qwen models also get `reasoningFormat: "parsed"`, and other Groq and HUMAIN models get no reasoning option, so the default `"low"` effort can no longer fail every request on a model that rejects it.
  - **Display names.** Hosted and open-weight ids read as names in the chat (`groq/openai/gpt-oss-120b` shows as "GPT-OSS 120B via Groq").
  - **Clearer provider errors.** A usage cap or spending limit and a request that is too large (413) each get their own sentence instead of the generic failure.
  - **Models that cannot stream.** A `groq/` or `humain/` model that does not stream (its catalog entry says so, or the provider answers a streamed request with 400 `non_stream_required`) gets simulated streaming: the turn works, its text arrives in one piece, and tool calls and reasoning arrive as usual. `checkModel` reports it as a note, not a failure.
  - **400 "Unsupported model".** HUMAIN's 400 for an id the key cannot use counts as a model the provider does not offer, like a 404: the same sentence, and in development the same "did you mean".
  - **Error codes in the chat.** A model failure reaches the widget as `Error [<code>]: <sentence>` instead of plain text, so the chat shows the translated text for it instead of "Something went wrong". Four new codes, with English, Arabic and Spanish text: `provider_auth`, `model_unavailable`, `provider_limit`, `request_too_large`. In development a second line (the status, the provider's text and any suggestion) arrives as the error part's new `detail` (`AgentChatError.detail`), shown under the text; production never sends it. A page with a full custom `errors` catalog shows English for the four codes until it adds them.
  - **Request id in the log.** The server log names the provider's request id for a failed call, so a support ticket can quote it; the chat never shows it.
  - **Key masking.** The server's own provider keys are replaced with `[REDACTED]` in the handler's error messages and logs, even when a provider echoes one back.
  
  Model ids are easier to get right:
  
  - **`ModelId`.** `createChatHandler({ model })`, `defineWebAgent({ model })`, `resolveModel` and `modelAvailability` take `ModelId` (from `/server` and `/agent`), so the editor suggests known ids while any string still type-checks.
  - **Prefix hint.** A mistyped or unknown provider prefix (`humian/`, `grok/`, `claude/`) and a bare id that is not Claude's get a "did you mean" in the availability message.
  - **`listModels` / `checkModel`.** Check an id against the provider's own model list (Groq and HUMAIN for now): `vite dev` and the server log warn once with the closest ids, and in development the chat suggests one when the provider answers that it does not offer the model. The check never refuses a request.

### Patch Changes

- Updated dependencies []:
  - @webmcp-agents/core@0.6.0

## 0.5.0

### Minor Changes

- [#9](https://github.com/webmcp-agents/webmcp-agents/pull/9) [`9c79b78`](https://github.com/webmcp-agents/webmcp-agents/commit/9c79b78b7d20ae70527dfce61d2e9ab2d335969a) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - **Behavior change:** sensitive fields are now masked where the library shows or logs a tool call. Password-like controls, fields with `autocomplete` of a card or one-time code, anything marked `data-agent-sensitive`, and a tool's `sensitive` parameters appear as masked values in the cursor's `fill` events, the devtools log and the chat's tool card. The URLs sent with chat requests have their query values redacted. The model still receives tool inputs and results as before, unless a tool sets `hideFromModel`.
  
  New in this release:
  
  - **Redaction.** `@webmcp-agents/core/redact` is one redactor per page and per server, on by default. Mark data with `defineWebTool({ sensitive })`, a schema's `x-sensitive` or `format: "password"`, or a control's `data-agent-sensitive`; add rules with `<WebAgentsProvider redact>`, `configureRedaction` or `createChatHandler({ redact })`.
  - **Testing kit.** The new `@webmcp-agents/testing` package gives Vitest fixtures, matchers and mocks for tools, agents, the chat, the chat endpoint, telemetry and end-to-end runs, with a Playwright entry that drives a page's tools.
  - **Chat customization.** `<AgentChat>` takes a `theme` (light and dark, or one), `messages`, `locale`, `classNames`, `styles`, replaceable `components` and `unstyled`. Arabic and Spanish ship as `@webmcp-agents/chat/locales/ar` and `/es`, and Arabic lays the chat out right to left. Every visual value is a `--wa-chat-*` variable and every part has a `data-wa-part`.
  - **Run telemetry in the chat.** Chat requests carry run, step and tool ids and a `traceparent`, `onAgentRun` reports each run in the browser, and the chat handler accepts `telemetry` and `observability` options.
  - **OpenTelemetry export.** The new `@webmcp-agents/telemetry` package sends a run's spans to any OpenTelemetry backend: `defineObservability()` on the server (the standard `OTEL_*` variables decide where, and nothing is sent when they are not set), `observeAgents()` or `<ObserveAgents>` in the browser through a relay route, and a Collector recipe plus sixteen backend recipes in the docs.

### Patch Changes

- Updated dependencies [[`9c79b78`](https://github.com/webmcp-agents/webmcp-agents/commit/9c79b78b7d20ae70527dfce61d2e9ab2d335969a)]:
  - @webmcp-agents/core@0.5.0

## 0.4.0

### Minor Changes

- [#7](https://github.com/webmcp-agents/webmcp-agents/pull/7) [`98fb1ba`](https://github.com/webmcp-agents/webmcp-agents/commit/98fb1bae060a8330149ab9836bf1f09d2e70b6b5) Thanks [@MhamedEl-shahawy](https://github.com/MhamedEl-shahawy)! - Add Cursor-like chat restore: optional `defineWebTool({ revert })`, persisted URL/app snapshots (`getSnapshot` / `applySnapshot`), and `session.restore` with a clear Restore confirm UI that truncates the thread and reverses fills plus tool side effects.

### Patch Changes

- Updated dependencies [[`98fb1ba`](https://github.com/webmcp-agents/webmcp-agents/commit/98fb1bae060a8330149ab9836bf1f09d2e70b6b5)]:
  - @webmcp-agents/core@0.4.0

## 0.3.0

### Minor Changes

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`2d7f81d`](https://github.com/webmcp-agents/webmcp-agents/commit/2d7f81d846f4b11cd802734fafa4f47ec2605434) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The default system prompt says the page exposes WebMCP tools that a visible cursor performs, and asks the model to show rather than tell: use the tools that put what the user asked for on the page, step by step as a person would, and say only what the tools did. It also says the tool list is read again at every step, so a model that navigated uses the new page's tools instead of concluding from an earlier step that they are missing. The delegation note no longer asks to relay a sub-agent's answer (the chat already shows it); a delegate card no longer prints that answer a second time, and a reply that only repeats it word for word is left out.

### Patch Changes

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`428f45e`](https://github.com/webmcp-agents/webmcp-agents/commit/428f45e5b44d7a278bf8f951d6e27d3451ae4777) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - In dark mode the chat's accent is a light tint of `--agent` with dark text on it, instead of the agent's own colour: the default near-black launcher and send button were all but invisible on the dark panel. A brand colour keeps its hue. An explicit `--wa-chat-accent` for dark now needs the dark condition in its selector.

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`2d7f81d`](https://github.com/webmcp-agents/webmcp-agents/commit/2d7f81d846f4b11cd802734fafa4f47ec2605434) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - `<AgentChat>` keeps whether its panel is open in sessionStorage next to the conversation (`<storageKey>:open`), so a page load (a navigation an agent made without the app's router, a reload) brings the chat back open.

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`b14a728`](https://github.com/webmcp-agents/webmcp-agents/commit/b14a728a7cb9b9167dafdef105c80cc1ecef9306) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The server handler says why a model call failed instead of "had a problem answering": out of credits, API key rejected, unknown model, rate limited or provider down (with the provider's own message in development), and logs one readable line.

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`ca29ebc`](https://github.com/webmcp-agents/webmcp-agents/commit/ca29ebccc3a29059582a0520f135addf0a9c6f35) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The chat notices when the person changes pages themself between turns (a new path, query or hash): the next message reaches the model with a one-line note ("went from /shop to /product/… on their own"), so "add that item" means the page they are on, not the last turn's results. Turns where the page didn't move send exactly what they did before. The on-device agent ranks its tools by what the person wrote, never by that note.

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`868c746`](https://github.com/webmcp-agents/webmcp-agents/commit/868c746dbc50cbefe6a19cc11cdcdf88b4a1ca9f) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - After a tool call, the session also waits while the page is `aria-busy` (a Suspense fallback, a skeleton) before its next request, and counts the quiet time from when the loading ends (capped at 1.5 s as before). A route that streams registers its component tools only once it has rendered: the agent could reach the next step without them (`add_to_cart` on a product page opened by `open_product`).
- Updated dependencies [[`2c75ea5`](https://github.com/webmcp-agents/webmcp-agents/commit/2c75ea5f62e2a18e1e74f0dce7fb39a21786df82), [`7d491df`](https://github.com/webmcp-agents/webmcp-agents/commit/7d491df776898c48bf0a80203aa6ca99e539aa68)]:
  - @webmcp-agents/core@0.3.0

## 0.2.0

### Minor Changes

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`cd314a7`](https://github.com/webmcp-agents/webmcp-agents/commit/cd314a7c53ea6fe601f609dae0a38ac0b628d841) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - - chat: `defineWebAgent` (new `@webmcp-agents/chat/agent` entry): one agent definition (instructions, a tool subset, sub-agents, a model id, maxSteps) shared by the browser and the server. `<AgentChat agent>` / `useAgentSession(adapter, { agent })` filter the page's tools through it and run sub-agents as nested `delegate_to_<id>` runs on the same adapter. `createChatHandler({ agents })` looks agents up by id (the page never sends instructions) and runs each request with an AI SDK `ToolLoopAgent` (`toToolLoopAgent`); `prepareAgent` tunes it.
  - chat: any frontier model from one string: `model: "<provider>/<model>"` resolved by `resolveModel` with the provider's optional `@ai-sdk/*` package (anthropic, openai, google, deepseek, xai, mistral), `@openrouter/ai-sdk-provider` (`openrouter/<vendor>/<model>`), or the AI Gateway; provider-neutral `reasoning` (the Anthropic `effort` option is deprecated); GET reports `provider` and `agents`; 503s name the env var to set; tool-call provider metadata round-trips. The cloud adapter labels itself after the endpoint's model and takes an `id`. `webAgentsChatDev` forwards every `*_API_KEY`, `AI_GATEWAY_*` and `WEB_AGENTS_*` variable and takes `agents`.
  - local-agent: the page's agent (`req.agent`) wins over `createLocalAdapter({ instructions, maxSteps })`; a delegation note is added when it has sub-agents.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Call an agent from code, and see in the devtools what the cursor will do.
  
  - chat: every agent from `defineWebAgent` has `agent.invoke(text, { adapter?, signal?, onStep? })`, which runs it on the page with no chat and resolves to `{ text, steps, messages }`. The agent stays plain data a server imports: `invoke` loads the browser loop on its first call and rejects on the server.
  - chat: `useWebAgent(agent, { adapter? })` → `{ invoke, stop, status, steps, text, error }`, with `status` "idle", "running", "waiting" (a tool parked on the person's click) or "error". `invoke` never rejects.
  - chat: `defineWebAgent({ tools })` also takes tool objects (`[tools.getCart, "list_orders"]`).
  - chat: the adapter defaults to one shared `createCloudAdapter()`: `<AgentChat agent={shopper} />` needs no `adapter` prop.
  - chat: `useAgentSession`, `useAgentChat`, `<AgentChat>`, `useWebAgent` and `agent.invoke` run one shared loop; the page's tool list is now also refreshed while the model thinks.
  - devtools: each tool shows its resolved control ("button · Add to cart", "none: runs unseen", "3 matches", "depends on the call"), the field each parameter would be typed into, its `match` and whether the current path fits, and its flags as badges. Catalog tools whose `match` does not fit are listed as "off here". Locate goes to the control the cursor would use, with no `toolname` needed. The list follows the page (URL changes and rendered controls), not only tool changes.
  - devtools: `window.agent.invoke(name, args)` is the console helper (`agent.run` stays, the same function); "Copy as" writes `agent.invoke(…)` (`toAgentInvokeCode`; `toAgentRunCode` is a deprecated alias).
  - core: `inspectTools()` lists every WebTool on the page (registered, and the catalog tools of each started `createWebAgents`) with the controls and fields the cursor would use and whether its `match` fits.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`aa76c04`](https://github.com/webmcp-agents/webmcp-agents/commit/aa76c04583d369fefb757bbb176dd5be0a150cf5) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Harden `/api/chat` against use outside the page.
  
  - `createChatHandler({ session })`: the page's first `GET` sets a random, HMAC-signed, httpOnly `SameSite=Strict`
    session cookie (`WEB_AGENTS_SESSION_SECRET`); a `POST` without a valid one gets `401 session_required`. `verify` gates
    new sessions behind a bot check. The cloud adapter needs no change: it starts a session and retries once on that 401.
    `webAgentsChatDev` turns sessions on by default.
  - `createChatHandler({ tools })`: a server-side tool allowlist. `defineWebTool` tools are pinned (the model gets the
    server's description and schema, never the request's); tool ids allow inline component tools; anything else is
    dropped. Ids listed by registered agents are allowed too.
  - `createChatHandler({ requireAgent })` refuses requests that name no agent.
  - `beforeModel` gets `{ agent, session }`, for per-session limits.
  - The default system prompt keeps the model to the site: it declines unrelated requests in one sentence.
  - Cloudflare Turnstile for new sessions: `session: { turnstile }` (server, `TURNSTILE_SECRET_KEY`, also
    `turnstileVerify`) and `createCloudAdapter({ sessionHeaders: turnstileHeaders({ siteKey }) })` (page). The widget
    loads only when a session is needed and is invisible unless Cloudflare wants a click.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`0a20fa6`](https://github.com/webmcp-agents/webmcp-agents/commit/0a20fa6c9194b3faacafc10a91d5b91c371fdc2a) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - - core: a string `target` that matches nothing now falls back to the `[toolname]` element, for the cursor and the confirmation click. `target` is documented as rarely needed.
  - chat: `webAgentsChatDev` refuses to start when a `VITE_*` variable is named like a secret (`secretGuard`); `AdapterStatus.loading` carries `progress`; adapters can offer `models()` / `selectModel()` and the widget shows a model picker.
  - local-agent: a model already on the device loads with the status `loading`, never `downloading`; the cache check asks transformers.js (`ModelRegistry.is_pipeline_cached`) instead of a localStorage hint; `createLocalAdapter({ models, dtype })` offers several models to pick from; `MODELS` entries gain `label` and `brief`; `DEFAULT_MODEL` replaces the `DEFAULT_GPU_MODEL` / `DEFAULT_CPU_MODEL` aliases (kept, deprecated).

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`27088fe`](https://github.com/webmcp-agents/webmcp-agents/commit/27088feef01c455889e391f689c8f2be9eeecbcb) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Initial release: the agent cursor and visual layer (core), a document.modelContext polyfill, React bindings,
  devtools, a chat widget with a cloud agent, and an on-device agent.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`d42d8a2`](https://github.com/webmcp-agents/webmcp-agents/commit/d42d8a24d62e676a9a7b3384b6a91724f83ad203) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - - `useAgentChat()`: the chat as a `useChat`-shaped hook with AI SDK `UIMessage`s, `ChatStatus` names, the adapter switcher, local models and `toolPhase(part)` (a call parked on the page, a sub-agent's nested run). `<AgentChat>` is now built on it. `toUIMessages` gains a `forRendering` mode.

### Patch Changes

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The provider loads the WebMCP polyfill itself. `createWebAgents({ polyfill })` and `<WebAgentsProvider polyfill>` take `"auto" | false`, default `"auto"`: where the browser has no `document.modelContext`, they load the polyfill with a dynamic `import()` (a chunk of its own that browsers with WebMCP never download) and install it, in production too, so visitors in Firefox and Safari get the tools, the cursor and the chat. `polyfill: false` never loads it, for a site that wants native WebMCP only.
  
  Registrations wait instead of being dropped: a tool registered through `createWebAgents`, the provider or `useWebTool` (any `registerWebTool`) while the polyfill loads registers once it is there, in order, and unregistering before then cancels it. The cursor installs first. So the "render nothing until the polyfill has loaded" gate goes away: pages render inside the provider on first paint, Server Components included. A tool registered with no polyfill coming still warns once.
  
  - `@webmcp-agents/core`: the polyfill moves in, as `@webmcp-agents/core/polyfill` (`installWebMCPPolyfill`, `PolyfillModelContext`) and the side-effect `@webmcp-agents/core/polyfill/auto`. New `loadWebMCPPolyfill()` (load it only where needed, once per page) and `whenModelContext(listener)` (run once the page has `document.modelContext`), and the `PolyfillOption` type.
  - `@webmcp-agents/react`: `<WebAgentsProvider polyfill>`; `useWebTool`'s `registered` and `supported` turn true once the polyfill is there.
  - `@webmcp-agents/polyfill`: **deprecated**. It re-exports `@webmcp-agents/core/polyfill` and `/polyfill/auto`, so existing imports keep working. To move on, uninstall it and delete the `import("@webmcp-agents/polyfill/auto")` and the "ready" state that waited for it.
  - `@webmcp-agents/devtools` and `@webmcp-agents/chat`: the panel and the chat bind to `document.modelContext` once it exists (`whenModelContext`), so they work when they start before the polyfill.
- Updated dependencies [[`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624), [`d5126c6`](https://github.com/webmcp-agents/webmcp-agents/commit/d5126c67cab8360b488dd5ba71250dab529facf1), [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624), [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb), [`da60d2d`](https://github.com/webmcp-agents/webmcp-agents/commit/da60d2d7db94abfc7b07773597f9d7f93aeb46fd), [`0a20fa6`](https://github.com/webmcp-agents/webmcp-agents/commit/0a20fa6c9194b3faacafc10a91d5b91c371fdc2a), [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624), [`27088fe`](https://github.com/webmcp-agents/webmcp-agents/commit/27088feef01c455889e391f689c8f2be9eeecbcb), [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb), [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624)]:
  - @webmcp-agents/core@0.2.0
