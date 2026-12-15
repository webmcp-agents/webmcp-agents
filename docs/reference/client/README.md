---
slug: reference/client
description: "@webmcp-agents/client is everything that runs in the browser: the React provider, the chat, voice, ready-made tools, an on-device model, telemetry and the devtools."
---

# `@webmcp-agents/client`

`@webmcp-agents/client` is everything that runs in the browser: the React provider that puts your tools on the page,
the chat widget, voice, ready-made tools, an on-device model, the page's telemetry and the devtools panel. It depends on
`@webmcp-agents/core` and never imports `@webmcp-agents/server`. Each entry below is its own import path, so a bundle
holds only what it imports. Pages marked "Reference tier" are building blocks for code that builds its own layer on
the library.

```sh
pnpm add @webmcp-agents/core @webmcp-agents/client
```

## `client`

The agent adapter contract, the voice contracts and the run events, shared by the chat and the voice engines.

| API | Description |
|---|---|
| [Adapter types](./adapter-types.md) | The contract between the chat widget and the agent that drives it. |
| [`callModelContextTool`](./call-model-context-tool.md) | Runs one page tool for an agent through core's executeTool, so the agent cursor plays and Chrome and polyfill differences are absorbed. Reference tier. |
| [`listToolDescriptors`](./list-tool-descriptors.md) | Lists the WebMCP tools registered on this page right now, as a model reads them. Reference tier. |
| [`onAgentRun`](./on-agent-run.md) | Subscribes to every agent run on the page: run, step and tool-call events, in order, with the ids the server's spans carry. |
| [`redactToolCall`](./redact-tool-call.md) | A tool call as a UI shows it to the person: input, output and error through the page's redaction rules, with the tool's sensitive fields masked. Reference tier. |
| [Voice types](./voice-types.md) | The contracts between the chat and a voice engine: Transcriber, Speaker and VoiceEngine, and what a voice session is given. |

## `client/react`

| API | Description |
|---|---|
| [JSX attributes](./react/jsx-attributes.md) | Types the declarative WebMCP attributes, so JSX accepts toolname, tooldescription, toolautosubmit and toolparamdescription on any element. |
| [`useAgentEvents`](./react/use-agent-events.md) | Calls a listener for every agent event while the component is mounted: the React form of onAgentEvent. |
| [`usePathname`](./react/use-pathname.md) | Returns the browser's current location.pathname, kept fresh without a router: use it to show something that depends on the page (a current-page marker in a navigation). |
| [`useToolAnswer`](./react/use-tool-answer.md) | Only for declarative forms under Chrome's native WebMCP, which registers the form itself, when the form's own action hides it: it answers the agent's submit and keeps the form in place until the agent has its answer. Reference tier. |
| [`useWebAgents`](./react/use-web-agents.md) | Reads the nearest <WebAgentsProvider>: its tool registry, runtime cursor controls, pathname, the tools enabled right now and the agent server's manifest. |
| [`useWebTool`](./react/use-web-tool.md) | Registers a tool that lives in a component and closes over its state, while the component is mounted. |
| [`WebAgentsProvider`](./react/web-agents-provider.md) | Puts your app's tools on the page and installs the agent cursor (and, in development, the devtools): tools is everything the app has, availableTools what an agent may use right now, and each tool's own match says on which pages it is on. |

## `client/chat`

The chat widget, its hooks, themes and messages (`ar`, `es` and `en` are exported here), the voice and quote
controls, and `client/themes/dga`, a ready theme. Its stylesheet is `@webmcp-agents/client/chat.css`.

| API | Description |
|---|---|
| [`adapterLabel`](./chat/adapter-label.md) | An adapter's name in the page's language: built-in adapters are worded from the catalog, any other shows its own label. Reference tier. |
| [`AgentChat`](./chat/agent-chat.md) | A chat launcher and a non-modal chat panel whose agent works the live page through its tools while the person watches. |
| [`ChatComponents`](./chat/chat-components.md) | Replace any part of the chat with your own component: it gets the part's props, the catalog and the translate function. |
| [Chat error codes](./chat/chat-error-codes.md) | Every failure the chat can explain, as a code: what the person reads comes from the catalog by code, never from a server's English. |
| [`ChatMessages`](./chat/chat-messages.md) | Every string the chat shows, by key: English built in, any part overridable from an object or JSON, with placeholders, plurals and functions. |
| [Chat parts](./chat/chat-parts.md) | Every element the chat renders, by name: data-wa-part hooks, state as data attributes, and a class or style per part. |
| [`ChatTheme`](./chat/chat-theme.md) | The chat's theme: every color, size, radius, shadow, duration and z-index as a --wa-chat-* variable, set from CSS, a plain object or JSON. |
| [`createTranslator`](./chat/create-translator.md) | A translate function over the chat's catalog: placeholders, plurals and functions, with locale-aware number, percent and byte formatting. No dependency. Reference tier. |
| [`defineChatMessages`](./chat/define-chat-messages.md) | A message-catalog override, typed where it is written: the identity function, for autocomplete and a type check. |
| [`defineChatTheme`](./chat/define-chat-theme.md) | A chat theme, typed where it is written: the identity function, for autocomplete and a type check. |
| [`dga`](./chat/dga.md) | The DGA Platforms Code preset: a light and a dark chat theme from @platformscode/core 0.0.53, its own entry of the package. |
| [`extendChatTheme`](./chat/extend-chat-theme.md) | Layers theme overrides over a base theme, group by group and key by key, per color scheme when the base has one. |
| [Locales](./chat/locales.md) | The chat in Arabic and Spanish: complete catalogs exported from the chat entry; a bundler drops the one a page does not import. |
| [`MicButton`](./chat/mic-button.md) | The composer's microphone button with its own download card for the dictation model, and micButtonProps for a button of your own. |
| [`QuoteButton`](./chat/quote-button.md) | The \"Quote in chat\" button at the end of the person's selection: where it goes, how its press keeps the selection, and what a replacement gets. |
| [`QuoteChip`](./chat/quote-chip.md) | Quotes as chips: the composer's pending quotes with their remove buttons and live region, and a sent message's quotes. Reference tier. |
| [`ReadAloud`](./chat/read-aloud.md) | A reply's speaker button with its own download card for the on-device voice, and readAloudProps for a button of your own. |
| [`themeToCssVars`](./chat/theme-to-css-vars.md) | A chat theme as --wa-chat-* CSS variables, for a page without React or server-rendered HTML. Reference tier. |
| [`useAgentChat`](./chat/use-agent-chat.md) | The chat as a useChat-shaped React hook: the conversation as AI SDK UIMessages, the adapter choice and its memory, the adapter's status and models, and the suggestions. |
| [`useDictation`](./chat/use-dictation.md) | Dictation for a message box of your own: the microphone opened in the person's press, text at the caret, Escape to discard, the download offer, and what to announce. |
| [`useReadAloud`](./chat/use-read-aloud.md) | Read-aloud for a chat of your own: one reply at a time, started only by the person's press, its text parts only, and the on-device voice's download offer. |
| [`useTextSelection`](./chat/use-text-selection.md) | Text selection for a chat of your own: the quote button's offer, the shortcut, the pending quotes with their highlight on the page, and what to announce. |
| [`useVoiceMode`](./chat/use-voice-mode.md) | Voice mode for a chat of your own: a VoiceEngine's session started in the person's press, ended by the same control, Escape or closing, the conversation kept. |
| [`useWebAgent`](./chat/use-web-agent.md) | Runs an agent from a component, with live status and no chat on the page. |
| [`useChatPanel`](./chat/use-chat-panel.md) | Opens, closes and toggles the page's chat from any component: a header button, a menu item, a shortcut. |
| [`VoiceControl`](./chat/voice-control.md) | The composer's voice-mode control with its own download card for every model, and voiceControlProps for a control of your own. |
| [Voice helpers](./chat/voice-helpers.md) | The small helpers dictation, read-aloud and voice mode share (the selected model, reduced motion, the download flow's shape), and the five helper hooks their results now carry. Reference tier. |

## `client/ui`

The chat's components for tools: a tool answered in the conversation.

| API | Description |
|---|---|
| [`ask_choice`](./ui/ask-choice.md) | Ask the person to pick one option, or several, from a list in the chat. |
| [`ask_confirmation`](./ui/ask-confirmation.md) | Ask the person a yes-or-no question in the chat, with two buttons. |
| [`ask_form`](./ui/ask-form.md) | Ask the person to fill a few fields in the chat: text, number, yes/no, a choice, a date, an email. |
| [The UI catalog](./ui/chat-ui-catalog.md) | The chat's built-in UI components: three that ask the person (a confirmation, a choice, a form) and five that show (a list, a card, a table, details, a notice). |
| [`defineChatComponent`](./ui/define-chat-component.md) | Define a component the model can show in the chat: a tool name, a description, an input schema and a render function; the person's answer is the call's result. |
| [`show_card`](./ui/show-card.md) | Show one thing in the chat as a card: a title, an image, text, facts, and up to four actions. |
| [`show_details`](./ui/show-details.md) | Show label and value pairs in the chat: an order's status, a booking's summary. |
| [`show_list`](./ui/show-list.md) | Show a list of items in the chat, with links and thumbnails; optionally let the person pick one. |
| [`show_notice`](./ui/show-notice.md) | Show a short notice in the chat: a note, a success, a warning or a problem. |
| [`show_table`](./ui/show-table.md) | Show rows and columns in the chat: a comparison, an order's lines, a schedule. |

## `client/tools`

Common tools, ready-made, each a factory for your catalog.

| API | Description |
|---|---|
| [`calendarAt`, `weekOf`](./tools/calendar.md) | The pure calendar behind getTime: what \"today\", \"tomorrow\", \"this weekend\" and \"next week\" mean for a user, as YYYY-MM-DD dates, for a locale's week. Reference tier. |
| [`getLocation`](./tools/get-location.md) | The get_location tool: where the user is, from the browser's position when the user allows it. |
| [`getPage`](./tools/get-page.md) | The getpage tool: where the user is on the site, read from the page itself: its title, path, query parameters, hash and language, the text the user selected, and its headings (the outline an agent can scrollto). |
| [`getTime`](./tools/get-time.md) | The get_time tool: the user's date, time, time zone and locale, and what relative dates like \"next Friday\" mean for them. |
| [`goBack`](./tools/go-back.md) | The go_back tool: one step back in the browser's history, like the Back button. |
| [`goTo`](./tools/go-to.md) | The go_to tool: open one of the pages your site lists, by name. |
| [`scrollTo`](./tools/scroll-to.md) | The scroll_to tool: bring a heading, or a piece of text, into view and highlight it for a moment, so the agent can show the user where something is (\"where's the refund policy?\"). |
| [`setTheme`](./tools/set-theme.md) | The set_theme tool: light, dark or the system's. |

## `client/voice`

Speech to text and text to speech behind the chat's voice contracts. `client/voice/local` holds the on-device
engines, `client/voice/realtime` the page-tool bridge of voice mode.

| API | Description |
|---|---|
| [Bridge tools](./voice/bridge-tools.md) | page_tools and call_page_tool: the two tools every hosted voice session gets, so it reaches the page's tools that appeared after it started. Reference tier. |
| [`createBrowserTranscriber`](./voice/create-browser-transcriber.md) | Dictation with the browser's own speech recognition, on the device only: no model to ship, and never the browser's cloud recognition. |
| [`createCascadeVoice`](./voice/create-cascade-voice.md) | Voice mode from a transcriber, the chat's own agent and a speaker: the person's phrase becomes their message, the reply is spoken sentence by sentence as it streams, and talking over it stops it at once. |
| [`createLocalSpeaker`](./voice/create-local-speaker.md) | Read-aloud with a voice model on the person's device: Supertonic 3 for 31 languages, downloaded only after they agree, and the text never leaves the device. |
| [`createLocalTranscriber`](./voice/create-local-transcriber.md) | Dictation with a speech model on the person's device: Whisper, Moonshine or Voxtral Realtime in a worker, downloaded only after they agree, and the audio never leaves the device. |
| [`createPlayback`](./voice/create-playback.md) | A gapless playback queue that a barge-in silences at once. Reference tier. |
| [`createServerSpeaker`](./voice/create-server-speaker.md) | Read-aloud with a hosted voice: one sentence per request to your app's speech endpoint, so the provider's key stays on the server. |
| [`createServerTranscriber`](./voice/create-server-transcriber.md) | Dictation with a hosted model: one phrase per request to your app's transcription endpoint, so the first sentence is in the box before the person finishes the second, and the key stays on the server. |
| [`openMicrophone`](./voice/open-microphone.md) | The microphone as 16 kHz mono frames, with a level meter and one stop() that always releases the device. Reference tier. |
| [`speakSentences`](./voice/speak-sentences.md) | The streaming contract every speaker keeps: sentence by sentence, the next one synthesised while the first plays, and a stop that abandons synthesis. Reference tier. |
| [`splitSentences`](./voice/split-sentences.md) | Splits a reply into sentences to speak, whole or as it streams, with Markdown reduced to its words. Reference tier. |
| [`createVoiceDetector`](./voice/voice-detector.md) | Cuts audio into phrases: a model scores each 32 ms frame, and hysteresis, a minimum silence and padding make phrases of the scores. Reference tier. |

## `client/local`

A model that runs in the browser, for the chat's `llm`.

| API | Description |
|---|---|
| [`createLocalLLM`](./local/create-local-llm.md) | A model that runs in the visitor's browser, for the chat's llm: Chrome's built-in model (Prompt API) or a small model run by transformers.js in a Web Worker. |
| [`detectLocalProviders`](./local/detect-local-providers.md) | Reports each on-device provider's availability right now. |
| [Provider types](./local/provider-types.md) | The contract between the on-device agent loop and the engines that run a model. |
| [`@webmcp-agents/client/local/worker`](./local/worker.md) | The transformers.js model worker. |

## `client/telemetry`

`observeAgents`, `<ObserveAgents>` and `consoleExporter` are on [`observeAgents`](../../observability/observe-agents.mdx),
and `withAgentSpan` and `recordAgentEvent` on [Custom events](../../observability/custom-events.mdx).
`client/telemetry/semconv` holds the span names and attributes ([Span names and types](../../observability/spans.mdx)).
Reference tier: building blocks. `@webmcp-agents/client/telemetry/semconv` exports them for queries, dashboards and
tests over the spans; most apps never import them.

## `client/devtools`

| API | Description |
|---|---|
| [`createDevtoolsStore`](./devtools/create-devtools-store.md) | Creates the devtools' state, independent of any UI: the page's tools, every call (run from the panel or by a real agent) and the panel's settings. Reference tier. |
| [`installWebAgentsDevtools`](./devtools/install-web-agents-devtools.md) | Mounts the floating devtools panel (launcher bottom-right, Alt+Shift+A) and the window.agent console helper on a page. |
| [`SchemaForm`](./devtools/schema-form.md) | A controlled React form for a tool's JSON Schema, the one the devtools runner uses. Reference tier. |
| [`webAgentsDevtoolsPlugin`](./devtools/web-agents-devtools-plugin.md) | Puts the devtools panel in a \"Web Agents\" tab of TanStack Devtools. |

## `client/testing`

The chat's test kit, beside `@webmcp-agents/core/testing`: its `test` adds the `runs` and `spans` fixtures.

| API | Description |
|---|---|
| [`mockAdapter`](./testing/mock-adapter.md) | A model-free AgentAdapter that plays a script and remembers what it did. |
| [`renderChat`](./testing/render-chat.md) | Render AgentChat for a test, open, with a mock adapter; with the sentinel catalog, every string the chat owns is a marker. |
| [`runs`](./testing/runs.md) | Every AgentRunEvent of the test, for the run matchers and privacy checks. |
| [`spans`](./testing/spans.md) | Every browser span of the test, kept in memory, with flush() for the buffered ones. |
| [Voice mocks](./testing/voice-mocks.md) | Scripted voice for tests: a transcriber, a speaker and a voice engine with no microphone, model or network, and an in-memory transcription endpoint. |
