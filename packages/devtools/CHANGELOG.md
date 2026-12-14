# @webmcp-agents/devtools

## 0.8.0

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

### Patch Changes

- Updated dependencies [[`ce39630`](https://github.com/webmcp-agents/webmcp-agents/commit/ce396309cd407250373ebe584fd9758ff65b7ef8)]:
  - @webmcp-agents/core@0.7.0

## 0.6.0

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

### Patch Changes

- Updated dependencies [[`98fb1ba`](https://github.com/webmcp-agents/webmcp-agents/commit/98fb1bae060a8330149ab9836bf1f09d2e70b6b5)]:
  - @webmcp-agents/core@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [[`2c75ea5`](https://github.com/webmcp-agents/webmcp-agents/commit/2c75ea5f62e2a18e1e74f0dce7fb39a21786df82), [`7d491df`](https://github.com/webmcp-agents/webmcp-agents/commit/7d491df776898c48bf0a80203aa6ca99e539aa68)]:
  - @webmcp-agents/core@0.3.0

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

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`27088fe`](https://github.com/webmcp-agents/webmcp-agents/commit/27088feef01c455889e391f689c8f2be9eeecbcb) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - Initial release: the agent cursor and visual layer (core), a document.modelContext polyfill, React bindings,
  devtools, a chat widget with a cloud agent, and an on-device agent.

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The provider installs the devtools in development. `<WebAgentsProvider devtools>` takes `boolean | ProviderDevtoolsOptions`, default `true`: when `process.env.NODE_ENV === "development"` (`vite dev`, `next dev`, `astro dev`, webpack's development mode) it loads `@webmcp-agents/devtools` with a dynamic `import()` and installs the floating panel (Alt+Shift+A, `window.agent`) wired to its own cursor, so the Settings switches work. The check sits literally around the `import()`, so bundlers drop it from production builds: no devtools chunk is emitted. Tests (`NODE_ENV=test`) get no panel either. `devtools={false}` turns it off; an object passes panel options (`initialOpen`, `hotkey`, `initialSettings`, `eventClient`). One panel per page however many providers mount; StrictMode's remount keeps it.
  
  - `@webmcp-agents/react`: the `devtools` prop and the `ProviderDevtoolsOptions` type. `@webmcp-agents/devtools` is now a dependency and `react-dom` a peer. To move on, delete your own development-only `installWebAgentsDevtools()` effect or lazy `<WebAgentsDevtools />` and uninstall `@webmcp-agents/devtools` (an app that keeps its own install gets a warning pointing at `devtools={false}`).
  - `@webmcp-agents/devtools`: no longer depends on `@webmcp-agents/react` (not even as an optional peer); `<WebAgentsDevtools />`, the TanStack plugin and `installWebAgentsDevtools()` default `visuals` to the started provider's or `createWebAgents`' cursor through core's `currentAgentVisuals()`. They stay for pages without the provider and for placing the panel by hand (with `devtools={false}`).
  - `@webmcp-agents/core`: new `currentAgentVisuals()`. `agents.visuals.setSpotlight` / `setYieldToUser` called before the cursor installs (the polyfill still loading) now become its starting options instead of being dropped. `createWebAgents` does not install the devtools (they are built on core): a page without React calls `installWebAgentsDevtools()` after it.

### Patch Changes

- [#1](https://github.com/webmcp-agents/webmcp-agents/pull/1) [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624) Thanks [@mustafaskyer](https://github.com/mustafaskyer)! - The provider loads the WebMCP polyfill itself. `createWebAgents({ polyfill })` and `<WebAgentsProvider polyfill>` take `"auto" | false`, default `"auto"`: where the browser has no `document.modelContext`, they load the polyfill with a dynamic `import()` (a chunk of its own that browsers with WebMCP never download) and install it, in production too, so visitors in Firefox and Safari get the tools, the cursor and the chat. `polyfill: false` never loads it, for a site that wants native WebMCP only.
  
  Registrations wait instead of being dropped: a tool registered through `createWebAgents`, the provider or `useWebTool` (any `registerWebTool`) while the polyfill loads registers once it is there, in order, and unregistering before then cancels it. The cursor installs first. So the "render nothing until the polyfill has loaded" gate goes away: pages render inside the provider on first paint, Server Components included. A tool registered with no polyfill coming still warns once.
  
  - `@webmcp-agents/core`: the polyfill moves in, as `@webmcp-agents/core/polyfill` (`installWebMCPPolyfill`, `PolyfillModelContext`) and the side-effect `@webmcp-agents/core/polyfill/auto`. New `loadWebMCPPolyfill()` (load it only where needed, once per page) and `whenModelContext(listener)` (run once the page has `document.modelContext`), and the `PolyfillOption` type.
  - `@webmcp-agents/react`: `<WebAgentsProvider polyfill>`; `useWebTool`'s `registered` and `supported` turn true once the polyfill is there.
  - `@webmcp-agents/polyfill`: **deprecated**. It re-exports `@webmcp-agents/core/polyfill` and `/polyfill/auto`, so existing imports keep working. To move on, uninstall it and delete the `import("@webmcp-agents/polyfill/auto")` and the "ready" state that waited for it.
  - `@webmcp-agents/devtools` and `@webmcp-agents/chat`: the panel and the chat bind to `document.modelContext` once it exists (`whenModelContext`), so they work when they start before the polyfill.
- Updated dependencies [[`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624), [`d5126c6`](https://github.com/webmcp-agents/webmcp-agents/commit/d5126c67cab8360b488dd5ba71250dab529facf1), [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624), [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb), [`da60d2d`](https://github.com/webmcp-agents/webmcp-agents/commit/da60d2d7db94abfc7b07773597f9d7f93aeb46fd), [`0a20fa6`](https://github.com/webmcp-agents/webmcp-agents/commit/0a20fa6c9194b3faacafc10a91d5b91c371fdc2a), [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624), [`27088fe`](https://github.com/webmcp-agents/webmcp-agents/commit/27088feef01c455889e391f689c8f2be9eeecbcb), [`2c38778`](https://github.com/webmcp-agents/webmcp-agents/commit/2c38778dbc9d053ce1f3ec7506246cd70946c7fb), [`e02b657`](https://github.com/webmcp-agents/webmcp-agents/commit/e02b657b080039e109da16431b55374af4952624)]:
  - @webmcp-agents/core@0.2.0
