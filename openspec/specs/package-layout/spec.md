# package-layout Specification

## Purpose
How the library is packaged: three packages named for where the code runs, one home for each export, names that say
where code runs and never name a vendor, and the order in which the change is delivered.

## Requirements

### Requirement: R-PKG-1 Three packages, named for where the code runs

The library SHALL publish `@webmcp-agents/core`, `@webmcp-agents/client` and `@webmcp-agents/server` (A1, P24), with
the entries of R-PKG-13 to R-PKG-16. `@webmcp-agents/react`, `chat`, `voice`, `local-agent`, `telemetry`, `devtools`,
`tools`, `testing` and `polyfill` SHALL no longer be published, and `vercel-api` SHALL be deleted (A4, A5).

#### Scenario: One question picks the package

- **WHEN** a developer asks whether code runs in the browser or on the server
- **THEN** the answer names `client` or `server`, and shared definitions are in `core`

#### Scenario: Every old entry has one new home

- **WHEN** the old entries are listed (`react` → `client/react`; `chat` → `client/chat` with its headless parts in `client`; `chat/agent` → `core/agent`; `chat/server` → `server`; `chat/ui` → `client/ui`; `chat/vite` → `server/vite`; `tools` → `client/tools`; `voice` → `client/voice`; `local-agent` → `client/local`; `telemetry` → `client/telemetry` and the server's `telemetry` option; `devtools` → `client/devtools`; `testing` → `core/testing`, `client/testing`, `server/testing`; `polyfill` → `core/polyfill`)
- **THEN** each maps to exactly one entry, and no entry re-exports another package's export except as R-PKG-7 allows

### Requirement: R-PKG-13 The `core` entries

`core` SHALL export `defineWebTool`, `registerWebTool`, `createWebAgents`, `executeTool`, `WebToolError`,
`toolError`, `onAgentEvent`, `waitingForUser`, `locate`. `core/agent` SHALL export `defineWebAgent` and the model id
types; `core/redact` `createRedactor`, `configureRedaction`, `mask`; `core/polyfill` and `core/polyfill/auto`
`installWebMCPPolyfill`; `core/testing` `test`, `fakeUser`, `mockTool`, `callTool`, `fixture` and the matchers.

#### Scenario: The polyfill

- **WHEN** a page without a provider imports `@webmcp-agents/core/polyfill/auto`
- **THEN** `document.modelContext` exists, with no other package installed

### Requirement: R-PKG-14 The `client` UI entries

The `client` root, `client/react`, `client/chat` and `client/ui` SHALL export exactly the Main APIs listed in the scenario below, beside their Reference building blocks.

#### Scenario: The list

- **WHEN** the entries' exports are listed
- **THEN** `client` exports `onAgentRun`. `client/react` exports `WebAgentsProvider`, `useWebAgents`, `useWebTool`, `useAgentEvents`, `usePathname`. `client/chat` exports `AgentChat`, `useAgentChat`, `useWebAgent`, `defineChatTheme`, `extendChatTheme`, `defineChatMessages`, `en` and every locale, `MicButton`, `ReadAloud`, `VoiceControl`, `QuoteButton`, `QuoteChips`, and the custom-chat hooks `useDictation`, `useReadAloud`, `useVoiceMode`, `useTextSelection`. `client/ui` exports `catalog`, `createChatCatalog`, `defineChatComponent`, `askChoice`, `askConfirmation`, `askForm`, `showCard`, `showDetails`, `showList`, `showNotice`, `showTable`.

#### Scenario: A React app's chat

- **WHEN** an app renders a chat with a catalog
- **THEN** it imports from `client/react`, `client/chat` and `client/ui` only

### Requirement: R-PKG-15 The other `client` entries

`client/tools`, `client/voice`, `client/voice/local`, `client/local`, `client/telemetry`, `client/telemetry/semconv`, `client/devtools` and `client/testing` SHALL export exactly the APIs listed in the scenario below, beside their Reference building blocks.

#### Scenario: The list

- **WHEN** the entries' exports are listed
- **THEN** `client/tools` exports `getTime`, `getLocation`, `getPage`, `goTo`, `goBack`, `scrollTo`, `setTheme`. `client/voice` exports `createCascadeVoice`, `createBrowserTranscriber`, `createServerTranscriber`, `createServerSpeaker`; `client/voice/local` `createLocalTranscriber`, `createLocalSpeaker`; `client/local` `createLocalLLM`, `detectLocalProviders`; `client/telemetry` `ObserveAgents`, `observeAgents`, `withAgentSpan`, `recordAgentEvent`, `consoleExporter`; `client/telemetry/semconv` the constants; `client/devtools` `installWebAgentsDevtools`, `webAgentsDevtoolsPlugin`; `client/testing` `renderChat`, `recordRuns`, `mockVoice`, `mockSpeaker`.

#### Scenario: On-device voice

- **WHEN** an app builds a cascade on the device
- **THEN** it imports `createCascadeVoice` from `client/voice` and the local engines from `client/voice/local`

### Requirement: R-PKG-16 The `server` entries

`server` SHALL export `createWebMCPAgentServer`, `defineServerTool`, `toNodeHandler`, `skillsFrom`, `defineSkill`,
`remoteSkills`, `listModels` and the `LimitStore` type. `server/vite` SHALL export `webMCPAgents`, and
`server/testing` `mockModel` and its script steps. There SHALL be no `server/guards` entry.

#### Scenario: A server file

- **WHEN** a server registers agents, server tools, skills and a limit store and is mounted in Express
- **THEN** every import comes from `@webmcp-agents/server`

### Requirement: R-PKG-2 `client` and `server` never depend on each other

`client` and `server` SHALL each depend on `core` and SHALL NOT import each other. Code both sides use (agent
definitions, model id types, shared schemas) SHALL live in `core` (A2, A3). The lint step SHALL fail on an import
across the two.

#### Scenario: An import slips in

- **WHEN** a `client` source file imports from `@webmcp-agents/server`
- **THEN** the lint step fails and names the file

### Requirement: R-PKG-3 No vendor, platform or "cloud" names in the API

No package, entry path, export or option key SHALL name a vendor, a hosting platform or "cloud" (A7). Vendors SHALL
appear only in what the developer writes: their own imports and model id strings. Vendor integrations SHALL be app
code against the generic interfaces (`LimitStore`, the two-part `challenge`, the voice-engine interface).

#### Scenario: The exports

- **WHEN** every export and option key of the three packages is listed
- **THEN** none contains `vercel`, `upstash`, `turnstile`, `elevenlabs` or `cloud`, in any case

#### Scenario: ElevenLabs

- **WHEN** the Next.js example uses ElevenLabs Agents
- **THEN** it does so through its own code against the voice-engine interface, and `createElevenLabsVoice`, `createElevenLabsHandler` and `setupElevenLabsAgent` are in no package (Q7)

### Requirement: R-PKG-4 Names say where code runs

Engines and adapters SHALL be named `Browser` (the browser's own API), `Local` (a model downloaded to the device) or
`Server` (the app's own server) (A10): `createCloudTranscriber` becomes `createServerTranscriber`,
`createCloudSpeaker` becomes `createServerSpeaker`, `createLocalAdapter` becomes `createLocalLLM`, and every `Cloud*`
type becomes `Server*`.

#### Scenario: The voice entry

- **WHEN** a developer imports from `client/voice`
- **THEN** each engine's name says whether it runs in the browser, on the device or on the app's server

### Requirement: R-PKG-5 Every export has a tier

Each export SHALL be Main (the documented path), Reference (exported and documented only as a building block a
custom UI or integration composes) or Hidden (not exported). An API that exists only because a newer one replaced
it SHALL be Hidden. R-PKG-17 to R-PKG-21 list the tiers below Main.

#### Scenario: A Hidden export

- **WHEN** an app imports `sessionReducer` from `@webmcp-agents/client/chat`
- **THEN** it is a type error and a build error

#### Scenario: The voice entry

- **WHEN** the exports of `client/voice` and `client/voice/local` are listed
- **THEN** they are the Main engines and the Reference building blocks, and no other name

### Requirement: R-PKG-17 Reference holds the building blocks

Reference SHALL hold exactly the building blocks listed in the scenario below.

#### Scenario: The list

- **WHEN** the entries' exports are listed
- **THEN** Reference is: `micButtonProps`, `readAloudProps`, `voiceControlProps`, `selectedModel`, `prefersReducedMotion`, `QuoteChip`, `quoteExcerpt`, `placeQuoteButton`, `libraryUIRects`, `QUOTE_HIGHLIGHT`, `callModelContextTool`, `listToolDescriptors`, `redactToolCall`, `adapterLabel`, `createTranslator`, `themeToCssVars`, `directionOf`, `safeUrl`, `FORM_FIELD_TYPES`, `formFieldDefault`, `calendarAt`, `weekOf`, `openMicrophone`, `createVoiceDetector`, `createPlayback`, `speakSentences`, `splitSentences`, the `semconv` constants, `createDevtoolsStore`, `SchemaForm`.

#### Scenario: Documented

- **WHEN** the reference docs are built
- **THEN** each Reference export has a page that says it is a building block

### Requirement: R-PKG-18 What a newer API replaced is Hidden

Every API listed in the scenario below exists only because a newer API replaced it, and SHALL be Hidden.

#### Scenario: The list

- **WHEN** the entries' exports are listed
- **THEN** no entry exports any of: `createChatHandler`, `createTranscriptionHandler`, `createSpeechHandler`, `createRealtimeHandler`, `webAgentsChatDev`, `originGuard`, `rateLimitGuard`, `sessionGuard`, `budgetGuard`, `composeGuards`, `memoryStore`, `defineObservability`, `modelAvailability`, `voiceModelAvailability`, `checkModel`, `providersFor`, `createCloudAdapter`, `createServerAdapter`, `createRealtimeVoice`, `useOptionalWebAgents`, `useEnabledTools`, `useEnableTools`, `EnableTools`, `useAnswerGrace`, `useAgentSession`.

#### Scenario: A replaced handler

- **WHEN** an app imports `createChatHandler` after phase 3
- **THEN** no entry exports it, and the migration table names `createWebMCPAgentServer`

### Requirement: R-PKG-19 Merged hooks and components are Hidden

Hidden SHALL include: `useVoiceLanguage`, `useVoiceModels`, `useVoicePrepare`, `useVoiceStatus`, `useLevelMeter`,
`DictationDownload`, `ReadAloudDownload`, `VoiceModeDownload`, `SentQuotes`, `WebAgentsDevtools`,
`installAgentConsole`.

#### Scenario: A download card

- **WHEN** an app looks for `DictationDownload`
- **THEN** no entry exports it, and `MicButton` shows the card itself

### Requirement: R-PKG-20 Internals are Hidden

The agent, session, model and chat internals listed in the scenario below SHALL be Hidden.

#### Scenario: The list

- **WHEN** the entries' exports are listed
- **THEN** no entry exports any of: `PROVIDERS`, `parseModelId`, `parseVoiceModelId`, `providerOptionsFor`, `DEFAULT_MODEL` (server and local) and `DEFAULT_*_MODEL` (documented as values), `delegateTool`, `delegateToolName`, `isDelegateTool`, `flattenWebAgents`, `selectTools`, `AGENT_ID`, `DELEGATE_PREFIX`, `sessionReducer`, `canRestoreTo`, `resumable`, `snapshotsStorageKey`, `CANCELLED`, `isCancelled`, `NAVIGATED`, `TOOL_TIMEOUT_MS`, `displayName`, `THEME_TOKENS`, `CHAT_PARTS`, `CHAT_ERROR_CODES`, `chatErrorCode`, `deepMerge`.

#### Scenario: A default model

- **WHEN** a developer needs the default model id
- **THEN** the docs state the value, and no entry exports `DEFAULT_MODEL`

### Requirement: R-PKG-21 Voice, quote, tool and devtools internals are Hidden

The voice, quote, tool and devtools internals listed in the scenario below SHALL be Hidden.

#### Scenario: The list

- **WHEN** the entries' exports are listed
- **THEN** no entry exports any of: `canReadAloud`, `createDictationDraft`, `languageName`, `primaryLanguage`, `spokenText`, `supportsLanguage`, `voiceErrorCode`, `READY`, `LEVEL_PROPERTY`, `DEFAULT_QUOTE_SHORTCUT`, `NO_QUOTE_ATTR`, `DEFAULT_WEEK`, `useDevtoolsStore`, `bridgeStoreToEventClient`, `webAgentsEventClient`, `parseSchema`, `defaultValueFor`, `toAgentInvokeCode`, `toAgentRunCode`, `toExecuteToolCode`, `DEFAULT_SETTINGS`, and the 67 audio helpers and constants the voice entries export today through `export *`.

#### Scenario: An audio helper

- **WHEN** an app imports `encodeWav`, `createFramer`, `SUPERTONIC_VOICES` or `createVoxtralStream` from `@webmcp-agents/client/voice`
- **THEN** it is a type error and a build error

### Requirement: R-PKG-22 Vendor-bound and replaced APIs are removed

These SHALL be removed with no replacement export: `turnstileHeaders`, `turnstileVerify`, `session.turnstile`,
`TURNSTILE_HEADER`, `TURNSTILE_VERIFY_URL`, `createLimiter`, `createMemoryLimiter`, `redisCredentials`, the six
`createVercel*Route`, `createElevenLabsHandler`, `createElevenLabsVoice`, `setupElevenLabsAgent`.

#### Scenario: Turnstile

- **WHEN** an app needs a bot challenge
- **THEN** it writes `session.challenge` and the provider's `challenge` against its own provider, as the docs show

### Requirement: R-PKG-6 Heavy or vendor-specific code is an optional peer

`client` SHALL list React, Transformers.js, `onnxruntime-web` and the realtime provider packages (R1) as optional
peers, loaded only by the entry or engine that needs them. The devtools' event client stays a regular dependency: it
is small and the provider loads the devtools in development by default. A missing optional peer SHALL be
reported in one sentence naming the package to install.

#### Scenario: A server-model chat

- **WHEN** an app uses `client/react` and `client/chat` with a server model only
- **THEN** it installs no Transformers.js, `onnxruntime-web` or provider package, and its bundle contains none

#### Scenario: A missing peer

- **WHEN** an app calls `createLocalLLM` without Transformers.js installed
- **THEN** the error names the package to install

### Requirement: R-PKG-7 The roots and shared exports

The `client` root SHALL be the headless runtime, with React only behind `client/react` and `client/chat` (O2).
`client/ui` SHALL be the generative-UI catalog the model calls (O3). `client/react` SHALL re-export `defineWebTool`
and `WebToolError` from `core` (C2); no other entry SHALL re-export another package's export.

#### Scenario: The headless root

- **WHEN** a non-React page imports `onAgentRun` from `@webmcp-agents/client`
- **THEN** no React code is loaded

#### Scenario: One import for a React app's tools

- **WHEN** a React component imports `defineWebTool` from `@webmcp-agents/client/react`
- **THEN** it is the same function `core` exports

### Requirement: R-PKG-8 The change ships in three phases, each green on its own

The change SHALL be delivered in three phases on one branch (A16, P25), and each phase SHALL leave `pnpm check` green
using only what it and the earlier phases added. Phase 3 is the one breaking release; its version (0.9.0 or 1.0.0)
is open (V1).

#### Scenario: Each phase stands alone

- **WHEN** the branch is checked out at the end of phase 1 or of phase 2
- **THEN** `pnpm check` passes without any later phase's code

### Requirement: R-PKG-10 Phase 1 adds the server and breaks nothing

Phase 1 SHALL add `createWebMCPAgentServer`, the manifest, default sessions, `defineServerTool` with the labelled
`page` / `server` display and `runsOn`, and `toNodeHandler`, beside the old handlers, and SHALL break no existing API.

#### Scenario: After phase 1

- **WHEN** phase 1 is complete and an app still uses `createChatHandler` and `createCloudAdapter`
- **THEN** it works unchanged, and an app on `createWebMCPAgentServer` works beside it

#### Scenario: Server tools ship with their label

- **WHEN** phase 1's server runs a server tool for a phase 1 chat
- **THEN** the chat shows it labelled `server`, and its run event has `runsOn: "server"`

### Requirement: R-PKG-11 Phase 2 adds the chat props and old props warn

Phase 2 SHALL add `model`, `llm`, voice from the manifest and the other client changes, with every replaced prop,
hook and component still working and warning once in development.

#### Scenario: After phase 2

- **WHEN** an app passes `adapters` to `AgentChat` in development
- **THEN** it works and the console warns once naming `model` and `llm`

### Requirement: R-PKG-12 Phase 3 renames, merges and removes

Phase 3 SHALL move the code into the three packages, apply the renames, and remove what phases 1 and 2 replaced.

#### Scenario: After phase 3

- **WHEN** an app still imports `@webmcp-agents/chat`
- **THEN** the package is not published for this version, and the migration table names the new entry

### Requirement: R-PKG-9 Phase 3 ships a codemod and a migration table

Phase 3 SHALL ship a codemod that rewrites every moved import path and renamed export, and a migration table that
maps every old path and name to its new home or says it was removed and what replaces it (O6).

#### Scenario: Running the codemod

- **WHEN** the codemod runs on the four example apps as they were before phase 3
- **THEN** every import resolves against the three packages, and what it cannot rewrite it lists with the table's row
