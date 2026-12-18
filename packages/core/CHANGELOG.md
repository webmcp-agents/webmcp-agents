# @webmcp-agents/core

## 0.9.2

### Patch Changes

- [#28](https://github.com/webmcp-agents/webmcp-agents/pull/28) [`ad2f4d2`](https://github.com/webmcp-agents/webmcp-agents/commit/ad2f4d2232c07c4ce9dff629ab9c9742dfb2de44) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Voice is stable: every turn is handled, or fails with a message the person sees.
  
  - Voice mode (hosted realtime): the session's tool list follows the page after a navigation; a call with a parameter the tool does not have is refused with its real parameters; a spoken answer to an `ask_*` question no longer triggers a second reply; only words spoken after a question appeared answer it, and noise never does; questions still waiting when the session ends are cancelled; provider errors (rate limits, quota, a refused key) and untranscribed turns are shown; the server's transcription settings are no longer replaced by the page; a voice turn clears an earlier error, and Retry is hidden while voice mode runs; starting voice mode stops a typed reply still streaming; a failed first start ends with a message and can be retried; the agent can no longer hang up on its own after finishing a task (only after the person says goodbye); two replies in one turn (a confirm line, then the words after the click) are separate paragraphs instead of running together; a call waiting for the person (a confirmation, a chat question) no longer holds back the replies to other tools, so the agent answers a change of mind while an order waits for its click; an OpenAI account out of credit ends with `provider_limit` instead of a generic failure; why a session ended goes away at the next click or Escape instead of staying until voice mode starts again. Sub-agents' work is now reachable by voice: a hosted session cannot hand a task to a sub-agent, so it gets their tools and instructions itself (an orders sub-agent's list_orders, open_order).
  - Dictation: each phrase request times out (`timeoutMs`, 20 s) and is retried once on a network or server error; a failed phrase no longer drops the phrases already sent; Send while dictating waits for the last words; a dictation that heard nothing says so (`voice_not_heard`); a thinking pause no longer splits a sentence; a microphone that stops or an audio context the browser keeps paused is an error, not silence; dictation stops read-aloud.
  - Read-aloud: each sentence's request times out after 15 s, and a reused player resumes a suspended audio context.
  - Chat: with the chat docked on the left, opening a Radix / shadcn / vaul dialog no longer moves the page twice as far right (the scroll lock copied the dock's margin into the body's padding).
  - Server: transcription retries a failed provider call once.
  - `localStorage["web-agents:voice-debug"] = "1"` records every voice event in `globalThis.__webAgentsVoiceLog` for bug reports.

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

## 0.8.0

No changes in this release.

## 0.7.1

No changes in this release.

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

## 0.6.0

No changes in this release.

## 0.5.0

### Minor Changes

- [#9](https://github.com/webmcp-agents/webmcp-agents/pull/9) [`9c79b78`](https://github.com/webmcp-agents/webmcp-agents/commit/9c79b78b7d20ae70527dfce61d2e9ab2d335969a) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - **Behavior change:** sensitive fields are now masked where the library shows or logs a tool call. Password-like controls, fields with `autocomplete` of a card or one-time code, anything marked `data-agent-sensitive`, and a tool's `sensitive` parameters appear as masked values in the cursor's `fill` events, the devtools log and the chat's tool card. The URLs sent with chat requests have their query values redacted. The model still receives tool inputs and results as before, unless a tool sets `hideFromModel`.
  
  New in this release:
  
  - **Redaction.** `@webmcp-agents/core/redact` is one redactor per page and per server, on by default. Mark data with `defineWebTool({ sensitive })`, a schema's `x-sensitive` or `format: "password"`, or a control's `data-agent-sensitive`; add rules with `<WebAgentsProvider redact>`, `configureRedaction` or `createChatHandler({ redact })`.
  - **Testing kit.** The new `@webmcp-agents/testing` package gives Vitest fixtures, matchers and mocks for tools, agents, the chat, the chat endpoint, telemetry and end-to-end runs, with a Playwright entry that drives a page's tools.
  - **Chat customization.** `<AgentChat>` takes a `theme` (light and dark, or one), `messages`, `locale`, `classNames`, `styles`, replaceable `components` and `unstyled`. Arabic and Spanish ship as `@webmcp-agents/chat/locales/ar` and `/es`, and Arabic lays the chat out right to left. Every visual value is a `--wa-chat-*` variable and every part has a `data-wa-part`.
  - **Run telemetry in the chat.** Chat requests carry run, step and tool ids and a `traceparent`, `onAgentRun` reports each run in the browser, and the chat handler accepts `telemetry` and `observability` options.
  - **OpenTelemetry export.** The new `@webmcp-agents/telemetry` package sends a run's spans to any OpenTelemetry backend: `defineObservability()` on the server (the standard `OTEL_*` variables decide where, and nothing is sent when they are not set), `observeAgents()` or `<ObserveAgents>` in the browser through a relay route, and a Collector recipe plus sixteen backend recipes in the docs.

## 0.4.0

### Minor Changes

- [#7](https://github.com/webmcp-agents/webmcp-agents/pull/7) [`98fb1ba`](https://github.com/webmcp-agents/webmcp-agents/commit/98fb1bae060a8330149ab9836bf1f09d2e70b6b5) Thanks [@MhamedEl-shahawy](https://github.com/MhamedEl-shahawy)! - Add Cursor-like chat restore: optional `defineWebTool({ revert })`, persisted URL/app snapshots (`getSnapshot` / `applySnapshot`), and `session.restore` with a clear Restore confirm UI that truncates the thread and reverses fills plus tool side effects.

## 0.3.0

### Minor Changes

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`2c75ea5`](https://github.com/webmcp-agents/webmcp-agents/commit/2c75ea5f62e2a18e1e74f0dce7fb39a21786df82) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - A tool's `target` function may return a promise: open the UI its control lives in (a ⌘K palette, a drawer), wait for it, return it. The call waits for it (up to `OPEN_TARGET_MS`, 3 s) before the cursor moves, so the values are typed into the opened UI.

- [#5](https://github.com/webmcp-agents/webmcp-agents/pull/5) [`7d491df`](https://github.com/webmcp-agents/webmcp-agents/commit/7d491df776898c48bf0a80203aa6ca99e539aa68) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The cursor stays in step. Calls that overlap share one hand: the later call takes it and the earlier one finishes without a press, instead of both pressing mid-flight. A press lands on the frame that draws it, waits under way end when the person takes over, and the ring of a control pressed while the person was busy follows the page. A password is never read out (`fill` carries `"••••"`), and status is announced by the tool's title. `cursor.css`: `--agent` alone recolours the agent (the other colours derive from it), a new `--agent-edge` keeps the ring visible on dark pages, the ring no longer depends on the page's `box-sizing`, and the spotlight follows `--agent-z`. `locate` reads a name without `aria-hidden` and `hidden` parts and with an image's `alt`; a parameter's field by `name` is always a native field.

## 0.2.0

### Minor Changes

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Call an agent from code, and see in the devtools what the cursor will do.
  
  - chat: every agent from `defineWebAgent` has `agent.invoke(text, { adapter?, signal?, onStep? })`, which runs it on the page with no chat and resolves to `{ text, steps, messages }`. The agent stays plain data a server imports: `invoke` loads the browser loop on its first call and rejects on the server.
  - chat: `useWebAgent(agent, { adapter? })` → `{ invoke, stop, status, steps, text, error }`, with `status` "idle", "running", "waiting" (a tool parked on the person's click) or "error". `invoke` never rejects.
  - chat: `defineWebAgent({ tools })` also takes tool objects (`[tools.getCart, "list_orders"]`).
  - chat: the adapter defaults to one shared `createCloudAdapter()`: `<AgentChat agent={shopper} />` needs no `adapter` prop.
  - chat: `useAgentSession`, `useAgentChat`, `<AgentChat>`, `useWebAgent` and `agent.invoke` run one shared loop; the page's tool list is now also refreshed while the model thinks.
  - devtools: each tool shows its resolved control ("button · Add to cart", "none: runs unseen", "3 matches", "depends on the call"), the field each parameter would be typed into, its `match` and whether the current path fits, and its flags as badges. Catalog tools whose `match` does not fit are listed as "off here". Locate goes to the control the cursor would use, with no `toolname` needed. The list follows the page (URL changes and rendered controls), not only tool changes.
  - devtools: `window.agent.invoke(name, args)` is the console helper (`agent.run` stays, the same function); "Copy as" writes `agent.invoke(…)` (`toAgentInvokeCode`; `toAgentRunCode` is a deprecated alias).
  - core: `inspectTools()` lists every WebTool on the page (registered, and the catalog tools of each started `createWebAgents`) with the controls and fields the cursor would use and whether its `match` fits.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - `cursor.css` no longer contains Chrome's native WebMCP pseudo-classes (`:tool-form-active`, `:tool-submit-active`), so every bundler can import it, Next.js with Turbopack included: `import "@webmcp-agents/core/cursor.css"` in any framework, no copy to `public/`. The native rules move to a new optional stylesheet, `@webmcp-agents/core/cursor-native.css`, for a page that runs Chrome's native WebMCP without `installAgentVisuals()`. Nothing changes for pages with the visuals or the polyfill: `cursor.css` still styles `[data-agent-active]`, `[data-tool-form-active]` and `[data-tool-submit-active]`.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - One way to write a tool: `execute`, plus an optional `target`. Nothing is added to the markup for the cursor.
  
  - core: a tool's control is found by role and name, like a person would: its `target` (now a locator `{ role, name, within }`, a CSS selector, or a function of the input returning either or the element), else an element marked `toolname="<id>"`, else the button, link, tab, menu item or switch named like the tool's `title` (or its id read as words). `locate` and `ToolLocator` are exported.
  - core: a tool with an `inputSchema` shows its call on the page: the cursor types each value into the control whose `name` is the parameter or whose label matches it (closest to the tool's control), before it clicks or parks. `fields` points a parameter elsewhere or turns it off; `fill(values)` runs after the typing for what cannot be typed (a custom select). Text is typed a character at a time; a number, date, range or native select is written once; a checkbox or radio is toggled by a click; a custom widget is visited, never written. Without the visuals, under reduced motion or with a yielded cursor, the values are still written, in one step. `fill` events are emitted for tools too.
  - core: the input is validated before anything moves; invalid input never reaches the page.
  - core: a `requireConfirmation` tool found by name needs exactly one matching control; with none or several the call fails with a hint instead of running unconfirmed.
  - core: flags in plain words, `readOnly`, `destructive`, `repeatable`, `external`, `safeResponse`, become the WebMCP annotations at registration (merged with `annotations`).
  - core: `tool.invoke(input)` calls a tool the way an agent would (cursor, typing, confirmation) and resolves to what `execute` returned.
  - core: `match` on a tool (a path pattern, several, or a RegExp) says where it is on. `createWebAgents({ tools, availableTools, visuals })` registers an object (or array) catalog, follows the browser's URL itself (the Navigation API, else `history`, plus back/forward and hash changes; `watchPathname` is exported) and returns `setAvailableTools`, `setTools`, `destroy`. Two tools with one id throw, naming both keys.
  - core: `registerWebTool` also takes a function returning the tool, for a definition that changes while it stays registered.
  - core: a tool that is not `readOnly` and finds no control says so once in the development console.
  - core: declarative forms: a number, date or range field is now written in one step instead of a character at a time.
  - react: `<WebAgentsProvider tools availableTools visuals>` is a thin wrapper over `createWebAgents`: `tools` is an object, `availableTools` lists tools by reference or by key, and `match` tools follow the URL with nothing wired to a router. The array catalog, `global`, `routes`, `pathname` and `context` keep working as before.
  - react: `useWebTool({ … })` takes the definition itself (or a defined tool) and returns `{ invoke, registered, supported }`. Calls read the latest render's `execute`, `target`, `fields` and `fill`.
  - react: `usePathname` follows `history.pushState` / `replaceState` in browsers without the Navigation API as well.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`27088fe`](https://github.com/webmcp-agents/webmcp-agents/commit/27088feef01c455889e391f689c8f2be9eeecbcb) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Initial release: the agent cursor and visual layer (core), a document.modelContext polyfill, React bindings,
  devtools, a chat widget with a cloud agent, and an on-device agent.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The provider installs the devtools in development. `<WebAgentsProvider devtools>` takes `boolean | ProviderDevtoolsOptions`, default `true`: when `process.env.NODE_ENV === "development"` (`vite dev`, `next dev`, `astro dev`, webpack's development mode) it loads `@webmcp-agents/devtools` with a dynamic `import()` and installs the floating panel (Alt+Shift+A, `window.agent`) wired to its own cursor, so the Settings switches work. The check sits literally around the `import()`, so bundlers drop it from production builds: no devtools chunk is emitted. Tests (`NODE_ENV=test`) get no panel either. `devtools={false}` turns it off; an object passes panel options (`initialOpen`, `hotkey`, `initialSettings`, `eventClient`). One panel per page however many providers mount; StrictMode's remount keeps it.
  
  - `@webmcp-agents/react`: the `devtools` prop and the `ProviderDevtoolsOptions` type. `@webmcp-agents/devtools` is now a dependency and `react-dom` a peer. To move on, delete your own development-only `installWebAgentsDevtools()` effect or lazy `<WebAgentsDevtools />` and uninstall `@webmcp-agents/devtools` (an app that keeps its own install gets a warning pointing at `devtools={false}`).
  - `@webmcp-agents/devtools`: no longer depends on `@webmcp-agents/react` (not even as an optional peer); `<WebAgentsDevtools />`, the TanStack plugin and `installWebAgentsDevtools()` default `visuals` to the started provider's or `createWebAgents`' cursor through core's `currentAgentVisuals()`. They stay for pages without the provider and for placing the panel by hand (with `devtools={false}`).
  - `@webmcp-agents/core`: new `currentAgentVisuals()`. `agents.visuals.setSpotlight` / `setYieldToUser` called before the cursor installs (the polyfill still loading) now become its starting options instead of being dropped. `createWebAgents` does not install the devtools (they are built on core): a page without React calls `installWebAgentsDevtools()` after it.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The provider loads the WebMCP polyfill itself. `createWebAgents({ polyfill })` and `<WebAgentsProvider polyfill>` take `"auto" | false`, default `"auto"`: where the browser has no `document.modelContext`, they load the polyfill with a dynamic `import()` (a chunk of its own that browsers with WebMCP never download) and install it, in production too, so visitors in Firefox and Safari get the tools, the cursor and the chat. `polyfill: false` never loads it, for a site that wants native WebMCP only.
  
  Registrations wait instead of being dropped: a tool registered through `createWebAgents`, the provider or `useWebTool` (any `registerWebTool`) while the polyfill loads registers once it is there, in order, and unregistering before then cancels it. The cursor installs first. So the "render nothing until the polyfill has loaded" gate goes away: pages render inside the provider on first paint, Server Components included. A tool registered with no polyfill coming still warns once.
  
  - `@webmcp-agents/core`: the polyfill moves in, as `@webmcp-agents/core/polyfill` (`installWebMCPPolyfill`, `PolyfillModelContext`) and the side-effect `@webmcp-agents/core/polyfill/auto`. New `loadWebMCPPolyfill()` (load it only where needed, once per page) and `whenModelContext(listener)` (run once the page has `document.modelContext`), and the `PolyfillOption` type.
  - `@webmcp-agents/react`: `<WebAgentsProvider polyfill>`; `useWebTool`'s `registered` and `supported` turn true once the polyfill is there.
  - `@webmcp-agents/polyfill`: **deprecated**. It re-exports `@webmcp-agents/core/polyfill` and `/polyfill/auto`, so existing imports keep working. To move on, uninstall it and delete the `import("@webmcp-agents/polyfill/auto")` and the "ready" state that waited for it.
  - `@webmcp-agents/devtools` and `@webmcp-agents/chat`: the panel and the chat bind to `document.modelContext` once it exists (`whenModelContext`), so they work when they start before the polyfill.

### Patch Changes

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`d5126c6`](https://github.com/webmcp-agents/webmcp-agents/commit/d5126c67cab8360b488dd5ba71250dab529facf1) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - - core: a `requireConfirmation` tool on a React Aria `Button` or `Link` no longer runs the element's own action after the confirming click. React Aria's `usePress` calls `el.click()` itself when the real click never reached its element; for 300 ms after the confirming click the gate now swallows that scripted click as well, on the tool's element and on one around or inside it.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - - core: the cursor never presses out of sight. A control outside the viewport is scrolled to the middle and the press waits until it is there, the cursor waiting at the viewport's edge meanwhile (it used to click mid-scroll, before the control was visible; a tool that navigates left the page with nothing seen).
  - core: a control in a sticky or fixed box (a header, a drawer) that is already in view no longer scrolls the page.
  - core: after a click the cursor fades out as soon as the control it pressed is no longer under it (a drawer opened over it, the list shifted, it was removed or hidden), instead of resting on the wrong spot for `linger` ms. A control hidden mid-move no longer sends the cursor to the page's corner.
  - core: a `requireConfirmation` call always shows where to confirm. The cursor returns to the parked control once the person goes quiet (scrolling to one they were never shown), waits at the viewport's edge with the prompt when the control is out of view, and moves to the control the tool's `target` resolves to when that changes while it waits. The call fails with `unavailable`, instead of waiting for ever, when CSS hides its only control.
  - core: a `requireConfirmation` call no longer waits for ever. After 10 s without the person's click it fails with `needs_user`. A call the person starts themself (one that begins within a second of their click elsewhere: a button or chip that runs a tool, the devtools) cancels a waiting confirmation, which answers `cancelled`.
  - core: an agent's own call made while a `requireConfirmation` call waits no longer takes the "click to confirm" prompt along to its own control, and the cursor returns to the waiting control (prompt and ring) when that call is done. It used to stay where the other call left it, with nothing pointing at the confirmation.
  - core: a control pressed while the cursor had yielded gets the ring for a moment.
  - core: calls never wait on frames that are not drawn: a background tab runs them at once, and a move no frame finished lands by timer.
  - core: a press no longer releases the cursor from a newer call's move that began within its 70 ms, and the cursor's nodes are put back when a router swaps the whole `<body>`.
  - core: moving the pointer no longer makes the cursor yield; a click, a scroll, a touch or a key still does. Someone who started a call and moved the mouse off the button used to see no cursor at all. `yieldToUser: { moveThreshold: 6 }` brings the old behaviour back.
  
  Bundle budgets raised to 10 KB (visuals) and 17.5 KB (whole package).

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`da60d2d`](https://github.com/webmcp-agents/webmcp-agents/commit/da60d2d7db94abfc7b07773597f9d7f93aeb46fd) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - `executeTool()` recognises Chrome 150's "Failed to parse input arguments" as the wrong args shape and retries with a
  JSON string, so the devtools' `window.agent.run` and the chat no longer fail every call on those builds.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`0a20fa6`](https://github.com/webmcp-agents/webmcp-agents/commit/0a20fa6c9194b3faacafc10a91d5b91c371fdc2a) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - - core: a string `target` that matches nothing now falls back to the `[toolname]` element, for the cursor and the confirmation click. `target` is documented as rarely needed.
  - chat: `webAgentsChatDev` refuses to start when a `VITE_*` variable is named like a secret (`secretGuard`); `AdapterStatus.loading` carries `progress`; adapters can offer `models()` / `selectModel()` and the widget shows a model picker.
  - local-agent: a model already on the device loads with the status `loading`, never `downloading`; the cache check asks transformers.js (`ModelRegistry.is_pipeline_cached`) instead of a localStorage hint; `createLocalAdapter({ models, dtype })` offers several models to pick from; `MODELS` entries gain `label` and `brief`; `DEFAULT_MODEL` replaces the `DEFAULT_GPU_MODEL` / `DEFAULT_CPU_MODEL` aliases (kept, deprecated).
