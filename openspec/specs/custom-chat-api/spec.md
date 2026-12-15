# custom-chat-api Specification

## Purpose
What a custom chat, or a component that adds an agent feature, builds on: hooks that take the chat, controls that
carry their own state, one hook to read the provider, one way to give a component a tool, and devtools options on
the provider.

## Requirements

### Requirement: R-CUSTOM-1 Voice hooks take the chat

`useDictation`, `useVoiceMode` and `useReadAloud` SHALL take `chat` (the value `useAgentChat` returns) and read the
engines and the language from it and from the manifest. Every engine and the language SHALL stay overridable.

#### Scenario: A custom chat

- **WHEN** a custom chat calls `useAgentChat({ agent: shopper, model: "fast" })`, `useDictation({ chat, value, setValue, inputRef })` and `useVoiceMode({ chat })`
- **THEN** dictation and voice mode work with the server's engines and the chat's language, with no engine, language or translator passed

#### Scenario: Another engine

- **WHEN** `useDictation({ chat, transcriber: createLocalTranscriber(), … })`
- **THEN** that transcriber is used

### Requirement: R-CUSTOM-2 Voice state comes with the hook

What `useVoiceLanguage`, `useVoiceModels`, `useVoicePrepare`, `useVoiceStatus` and `useLevelMeter` return today SHALL
be part of what `useDictation`, `useVoiceMode` and `useReadAloud` return. Those five hooks SHALL NOT be exported.

#### Scenario: A level meter

- **WHEN** a custom mic button needs the input level
- **THEN** it reads it from the value `useDictation` returns

### Requirement: R-CUSTOM-3 Voice controls carry their own download card

`MicButton`, `ReadAloud` and `VoiceControl` SHALL show their own model download card, and read the language and the
model's name from the controls they are given. `DictationDownload`, `ReadAloudDownload` and `VoiceModeDownload` SHALL
NOT be exported. `micButtonProps`, `readAloudProps` and `voiceControlProps` SHALL take one options object.

#### Scenario: A mic button

- **WHEN** a custom chat renders `<MicButton dictation={dictation} />` and the on-device model is not downloaded
- **THEN** pressing it offers the download card, in the chat's language, naming the model

#### Scenario: The props helper

- **WHEN** a custom button calls `micButtonProps(dictation, { t })`
- **THEN** it gets the same props `MicButton` uses

### Requirement: R-CUSTOM-4 Quote controls are one object

`useTextSelection({ chat, inputRef })` SHALL return the quoting controls, and `QuoteButton` and `QuoteChips` SHALL take
them as one prop. Sent quotes SHALL render with `QuoteChips` and `sent`; `SentQuotes` SHALL NOT be exported.

#### Scenario: Pending quotes

- **WHEN** a custom composer renders `<QuoteChips quoting={quoting} />`
- **THEN** the chips, their remove buttons, the notice and the announcement work as in the built-in composer

#### Scenario: A sent message

- **WHEN** a message renders `<QuoteChips quotes={message.quotes} sent />`
- **THEN** its quotes show without remove buttons

### Requirement: R-CUSTOM-5 One hook reads the provider

`useWebAgents()` SHALL return `visuals`, `enabledTools` and `manifest`, and SHALL throw outside a provider unless
called as `useWebAgents({ optional: true })`, which SHALL return `null` there. `useOptionalWebAgents` and
`useEnabledTools` SHALL NOT be exported. The provider SHALL take `endpoint` and `challenge`.

#### Scenario: Outside a provider

- **WHEN** a component calls `useWebAgents({ optional: true })` with no provider above it
- **THEN** it gets `null` and does not throw

#### Scenario: Enabled tools

- **WHEN** a component reads `useWebAgents().enabledTools`
- **THEN** it gets the ids of the tools currently enabled

### Requirement: R-CUSTOM-6 A component gets a tool through `useWebTool`

A component SHALL add a tool by calling `useWebTool` with the tool's definition, or with a `defineWebTool` tool and
`enabled`. `useEnableTools` and `EnableTools` SHALL NOT be exported. `useAnswerGrace` and `useAgentSession` SHALL NOT
be exported (C1, C3). Under the polyfill a declarative form that hides itself after its own action SHALL stay
registered until its call has answered, without app code; Chrome's native WebMCP registers the form itself, so
`useToolAnswer` SHALL stay exported as Reference for native Chrome (D21).

#### Scenario: A tool in a component

- **WHEN** `PromoRow` calls `useWebTool({ id: "remove_promo", description: "Remove the promo code from the cart.", execute })`
- **THEN** `remove_promo` is registered while `PromoRow` is mounted, with no catalog entry and no id kept in sync

#### Scenario: A self-hiding declarative form

- **WHEN** a declarative form, under the polyfill, hides itself once its submit applies the code, with no
  `useToolAnswer`
- **THEN** the agent still receives the call's answer

### Requirement: R-CUSTOM-7 Devtools options go on the provider

The provider's `devtools` prop SHALL take the panel's options (for example `{ initialOpen: true, hotkey: "Alt+Shift+D" }`).
`WebAgentsDevtools` SHALL NOT be exported. `installWebAgentsDevtools` SHALL also install the agent console that
`installAgentConsole` installs today, and `installAgentConsole` SHALL NOT be exported.

#### Scenario: Options

- **WHEN** `<WebAgentsProvider tools={tools} devtools={{ initialOpen: true, hotkey: "Alt+Shift+D" }} />` runs in development
- **THEN** the panel opens at load and toggles on Alt+Shift+D, with no devtools component in the app

#### Scenario: A page without a framework

- **WHEN** a plain page calls `installWebAgentsDevtools()`
- **THEN** the panel and `window.agent` are both installed
