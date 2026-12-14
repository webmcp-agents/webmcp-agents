# realtime-voice Specification

## Purpose

Lets the person talk with the agent hands-free while it works the page: a voice mode that listens, replies in speech and runs the page's tools under the cursor, on an offline cascade, a hosted speech-to-speech model or ElevenLabs Agents, with confirmations still made by a click.

## Requirements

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

### Requirement: R-VOICE-2 The person always knows what voice mode is doing

Voice mode SHALL show one of four states (connecting, listening, thinking, speaking), SHALL show the input level while listening, and SHALL announce a state change to assistive technology no more than once per change.

#### Scenario: A turn

- **WHEN** the person speaks, the agent works and then replies
- **THEN** the state reads listening, then thinking, then speaking, then listening again

#### Scenario: Mute

- **WHEN** the person mutes the microphone during voice mode
- **THEN** nothing they say is heard, the state shows muted, and the session stays open

### Requirement: R-VOICE-3 A voice conversation is the same conversation

What the person said and what the agent replied SHALL appear in the chat as messages, and tool calls as cards, in order. Ending voice mode SHALL leave the conversation in place to continue by typing.

#### Scenario: Transcripts

- **WHEN** the person says "what's in my cart?" and the agent answers aloud
- **THEN** the chat shows a user message with those words and an assistant message with the reply's words

#### Scenario: Continue by typing

- **WHEN** the person ends voice mode and types a follow-up
- **THEN** the model receives the voice turns as earlier messages

#### Scenario: Reload

- **WHEN** the page reloads after a voice conversation
- **THEN** the chat restores its messages; voice mode is off

### Requirement: R-VOICE-4 Tools run in the page under the cursor in every engine

A tool the agent calls during voice mode SHALL run on the page as it does in a typed conversation: the cursor moves, fields are typed, the result goes back to the agent. The agent SHALL be able to call the tools the page has now, including after it navigated.

#### Scenario: A tool call by voice

- **WHEN** the person says "add the blue mug to my cart"
- **THEN** the page's add-to-cart tool runs under the cursor and its card shows in the chat

#### Scenario: After a navigation

- **WHEN** a tool moved the page to checkout during the session
- **THEN** the agent can call the checkout page's tools in the same session

#### Scenario: A tool that is gone

- **WHEN** the agent calls a tool the page no longer has
- **THEN** the result is `Error [unavailable]:` and the session continues

#### Scenario: The agent's tool selection

- **WHEN** the page's agent lists the tools it may use
- **THEN** voice mode offers and runs only those

### Requirement: R-VOICE-5 Speech never confirms

A tool that requires confirmation SHALL wait for the person's click, on the page or in the chat, during voice mode too. Nothing the person says SHALL confirm it, and the agent SHALL tell them a click is needed.

#### Scenario: Saying yes

- **WHEN** `place_order` is parked and the person says "yes, confirm"
- **THEN** the tool keeps waiting until they click Confirm

#### Scenario: The prompt is spoken

- **WHEN** a tool parks during voice mode
- **THEN** the agent says what needs confirming and that it needs a click, and the card shows Confirm and Decline

### Requirement: R-VOICE-6 The person can interrupt

When the person starts speaking while the agent is speaking, playback SHALL stop at once and the agent SHALL listen. A tool already running SHALL finish; the interrupted reply's unspoken part SHALL NOT play later.

#### Scenario: Barge-in

- **WHEN** the agent is mid-sentence and the person starts talking
- **THEN** audio stops within a moment and the state reads listening

#### Scenario: What the conversation keeps

- **WHEN** a reply was interrupted
- **THEN** the chat shows the reply's text up to what was generated, and the model knows the turn was cut short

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

### Requirement: R-VOICE-9 A hosted session is bounded

A hosted voice session SHALL end after a maximum length and after a stretch of silence, both with defaults the app can change, and SHALL tell the person why it ended. The docs SHALL state that these bounds run in the page, and that the endpoint's rate limit and daily budget are what bound a client that ignores them.

#### Scenario: The person walks away

- **WHEN** nobody speaks for the idle limit
- **THEN** the session ends, the microphone is released, and the chat says voice mode ended after a pause

#### Scenario: The maximum length

- **WHEN** a session reaches the maximum length
- **THEN** it ends after the current reply, with a message saying so

### Requirement: R-VOICE-11 A failed session ends cleanly

When a session cannot start or loses its connection, voice mode SHALL end, release the microphone, keep the conversation, and show the failure in the chat's language with a way to try again.

#### Scenario: The connection drops

- **WHEN** the network drops mid-session
- **THEN** voice mode ends, the messages so far stay, and the chat offers to start again

#### Scenario: A tool was running

- **WHEN** the connection drops while a page tool is running
- **THEN** the tool finishes on the page and its card shows its result

### Requirement: R-VOICE-12 Voice mode needs the same consents as its parts

Voice mode SHALL ask for the microphone on the person's first press, and SHALL ask before downloading any on-device model it uses, with the same wording and controls as dictation and read-aloud.

#### Scenario: A cascade with models not yet downloaded

- **WHEN** the person starts voice mode and the on-device transcriber and voice are not on the device
- **THEN** the chat lists both with their sizes and downloads them only after the person agrees
