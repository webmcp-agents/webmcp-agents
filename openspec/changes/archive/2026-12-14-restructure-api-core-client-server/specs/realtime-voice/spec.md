# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: R-VOICE-1 Voice mode is offered only when the app provides an engine`
- TO: `### Requirement: R-VOICE-1 Voice mode is offered only when an engine is available`

## MODIFIED Requirements

### Requirement: R-VOICE-1 Voice mode is offered only when an engine is available

The chat SHALL show a voice-mode control only when the app passes a voice engine, or when the manifest says the server offers realtime voice (`realtime.enabled`). In that case the chat SHALL connect with the server's realtime configuration and load the provider's package, named by `realtime.provider`, only when voice mode starts; when that package is not installed, the chat SHALL say `[webmcp-agents] realtime voice uses provider "<provider>": install <package>.` and offer no voice mode. An engine the app passes SHALL win over the server's. Voice mode SHALL start only from the person's press and SHALL end from the same control, from Escape, and when the chat closes.

#### Scenario: No engine

- **WHEN** `<AgentChat>` renders without `voice` and the manifest has `realtime.enabled: false`
- **THEN** there is no voice-mode control and no voice module in the page's bundle

#### Scenario: Realtime from the server

- **WHEN** the server has `voice: { realtime: { provider: "openai", model: "gpt-realtime" } }`, the app has `@ai-sdk/openai` installed, and renders `<AgentChat agent={shopper} />`
- **THEN** the voice-mode control appears, and pressing it loads the provider package and connects, with no voice code in the app

#### Scenario: The provider package is missing

- **WHEN** the manifest says realtime runs on `openai` and `@ai-sdk/openai` is not installed
- **THEN** the console says `[webmcp-agents] realtime voice uses provider "openai": install @ai-sdk/openai.` and the chat says voice mode is not available

#### Scenario: The app's own engine

- **WHEN** the app passes `voice={createCascadeVoice({ transcriber: createLocalTranscriber(), speaker: createLocalSpeaker() })}`
- **THEN** voice mode uses that engine, whatever the manifest says

#### Scenario: Start and end

- **WHEN** the person presses the voice-mode control, talks, and presses it again
- **THEN** the session starts on the first press and ends on the second, with the microphone released and playback stopped

#### Scenario: The chat closes

- **WHEN** the person closes the chat panel during voice mode
- **THEN** the session ends

### Requirement: R-VOICE-7 The cascade works with any adapter and can run fully on the device

The cascade engine SHALL run a turn as: detect the end of speech, transcribe, run the chat's model exactly as a typed message would, and speak the reply as it streams. With an on-device transcriber, speaker and `llm`, no audio or text SHALL leave the device.

#### Scenario: Any adapter

- **WHEN** the cascade is paired with a server model
- **THEN** the server receives the transcript as a user message and applies the agent's instructions, tools and skills as for a typed one

#### Scenario: Fully on the device

- **WHEN** the cascade is paired with an on-device transcriber, speaker and `llm`
- **THEN** a whole turn makes no network request

#### Scenario: The reply is spoken as it streams

- **WHEN** the model's reply is three sentences
- **THEN** the first sentence is spoken while the rest is still arriving

#### Scenario: Silence

- **WHEN** the person says nothing
- **THEN** no turn is started and nothing is sent

### Requirement: R-VOICE-8 A hosted realtime session never gives the browser a provider key

A hosted realtime engine SHALL connect with a short-lived credential minted by the server's `/realtime` route, for the one realtime model the server defines in `voice.realtime: { provider, model }` (R2). That route SHALL take the agent's id from the browser, never its instructions, and SHALL give the session only the tools the registered agent lists.

#### Scenario: Starting a session

- **WHEN** voice mode starts on a hosted realtime engine
- **THEN** the browser asks the server for a credential, connects with it, and no request from the browser carries a provider key

#### Scenario: Instructions come from the server

- **WHEN** the browser's request to the route includes instructions of its own
- **THEN** they are ignored and the session gets the registered agent's instructions

#### Scenario: Tools come from the agent

- **WHEN** the page offers `checkout` and the agent does not list it
- **THEN** the realtime session is not given `checkout`

#### Scenario: Not configured

- **WHEN** the server has no key for its realtime model
- **THEN** it names the missing key in the server log, the manifest has `realtime.enabled: false`, and the chat shows no voice-mode control

## REMOVED Requirements

### Requirement: R-VOICE-10 ElevenLabs Agents runs the page's tools and says what it does not use

**Reason**: No package names a vendor (A7, Q7). The ElevenLabs Agents engine, its handler and its setup helper leave the packages.

**Migration**: The Next.js example keeps an ElevenLabs Agents integration as app code written against the voice-engine interface; apps that used `createElevenLabsVoice`, `createElevenLabsHandler` or `setupElevenLabsAgent` copy it from there. The phase 3 migration table points to it.
