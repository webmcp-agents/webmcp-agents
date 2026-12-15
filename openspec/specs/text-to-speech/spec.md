# text-to-speech Specification

## Purpose

Lets the person hear the agent's replies, read aloud by a model on their device or a hosted voice behind the app's server, in the chat's language, starting only when they ask for it.

## Requirements

### Requirement: R-TTS-1 Read-aloud is offered only when a speaker is available

Each finished assistant message SHALL carry a read-aloud control only when the app passes a speaker, or when the manifest says the server speaks (`speech.enabled`), in which case the chat SHALL use the server's speaker with no browser code. A speaker the app passes SHALL win over the server's. Without either, the messages SHALL be as in v0.6.0 and the page SHALL load no speech code.

#### Scenario: No speaker

- **WHEN** `<AgentChat>` renders without `speaker` and the manifest has `speech.enabled: false`
- **THEN** no message has a read-aloud control and no speech module is in the page's bundle

#### Scenario: A speaker

- **WHEN** the app passes one and an assistant message has finished
- **THEN** the message shows a read-aloud button with an accessible name

#### Scenario: The server speaks

- **WHEN** no `speaker` is passed, the manifest has `speech.enabled: true`, and an assistant message has finished
- **THEN** the message shows a read-aloud button and playing it posts to the server's `/speech`

#### Scenario: A message still streaming

- **WHEN** the reply is still arriving
- **THEN** its read-aloud control is not shown yet

### Requirement: R-TTS-2 One message plays at a time and the person can stop it

Activating read-aloud SHALL play that message's text. Activating it again, or activating another message's control, SHALL stop the one playing. Closing the chat or starting a new conversation SHALL stop playback.

#### Scenario: Play and stop

- **WHEN** the person presses read-aloud on a message and presses it again mid-sentence
- **THEN** audio starts on the first press and stops at once on the second

#### Scenario: Another message

- **WHEN** one message is playing and the person presses read-aloud on another
- **THEN** the first stops and the second starts

#### Scenario: Sending a message

- **WHEN** audio is playing and the person sends a new message
- **THEN** playback stops

### Requirement: R-TTS-3 Only the reply's words are spoken

Read-aloud SHALL speak a message's text and nothing else: not tool cards, reasoning, catalog components, quotes or error details.

#### Scenario: A reply with a tool call

- **WHEN** a message holds a tool card followed by "Your order is placed."
- **THEN** the audio says "Your order is placed." only

#### Scenario: A message with no text

- **WHEN** an assistant message holds only tool calls
- **THEN** it has no read-aloud control

### Requirement: R-TTS-4 Speech starts before the whole reply is synthesised

A speaker SHALL begin playback once the first sentence is ready and continue sentence by sentence, without gaps that cut words.

#### Scenario: A long reply

- **WHEN** the person presses read-aloud on a five-sentence reply
- **THEN** audio of the first sentence starts while later sentences are still being synthesised

#### Scenario: Stopping mid-synthesis

- **WHEN** the person stops playback while later sentences are being synthesised
- **THEN** synthesis is abandoned and no further audio plays

### Requirement: R-TTS-5 The on-device voice is chosen by language

The on-device speaker SHALL use Supertonic 3 for English, Spanish, Arabic and the other languages Supertonic 3 supports, by the chat's locale unless the app names a language or a model. A language the model does not support SHALL make the speaker unavailable with the reason. (Kokoro was dropped by the spike in `notes/kokoro-spike.md`: its only browser phonemizer bundles GPL-3.0 eSpeak NG and speaks English only.)

#### Scenario: English

- **WHEN** the chat's locale is `en`
- **THEN** read-aloud uses Supertonic 3 with its English voice

#### Scenario: Spanish

- **WHEN** the chat's locale is `es`
- **THEN** read-aloud uses Supertonic 3

#### Scenario: Arabic

- **WHEN** the chat's locale is `ar`
- **THEN** read-aloud uses Supertonic 3

#### Scenario: An unsupported language

- **WHEN** the chat's locale is a language Supertonic 3 does not support
- **THEN** the read-aloud control explains that no voice is available for it

#### Scenario: The app names a model

- **WHEN** the app names the model or a voice (`model: "supertonic-3"`, `voice: "M2"`) on an English page
- **THEN** that model and voice are used

### Requirement: R-TTS-6 An on-device voice is downloaded only after the person agrees

Before an on-device voice's first use, the chat SHALL say what will be downloaded and how large it is, and SHALL download only after the person confirms, with progress and a way to cancel. A voice already on the device SHALL load without asking.

#### Scenario: First use

- **WHEN** the person presses read-aloud and the voice is not on the device
- **THEN** the chat shows the voice's name and size with a download button, and fetches nothing yet

#### Scenario: Already downloaded

- **WHEN** the voice is in the browser's cache
- **THEN** read-aloud loads it and plays, with wording for loading, not downloading

### Requirement: R-TTS-7 On-device speech sends no text anywhere

With an on-device speaker, the text being spoken SHALL NOT leave the device.

#### Scenario: An on-device voice

- **WHEN** the person plays a message with an on-device speaker
- **THEN** no network request carries the message's text

### Requirement: R-TTS-8 Hosted speech goes through the app's own endpoint

With a hosted speaker, the text SHALL be sent only to the app's speech endpoint. The provider's key SHALL stay on the server, and the endpoint SHALL refuse text over its length limit and requests its guards reject.

#### Scenario: A hosted voice

- **WHEN** the person plays a message with a hosted speaker
- **THEN** the text goes to the app's endpoint, audio comes back, and no request from the browser carries a provider key

#### Scenario: Too long

- **WHEN** the text passes the endpoint's length limit
- **THEN** the endpoint refuses it before calling a provider, and the chat says the message is too long to read aloud

#### Scenario: Not configured

- **WHEN** the endpoint has no key for its model
- **THEN** it names the missing key in the server log, and the chat says read-aloud is not set up

### Requirement: R-TTS-9 Audio never starts on its own

Playback SHALL start only from the person's own action: pressing read-aloud, or starting voice mode. A reply SHALL NOT be spoken because it arrived.

#### Scenario: A new reply

- **WHEN** an assistant message finishes and the person has not pressed anything
- **THEN** no audio plays

#### Scenario: A background tab

- **WHEN** the person switches tabs while a message plays
- **THEN** playback continues until it ends or they stop it

### Requirement: R-TTS-10 Playing state is visible and announced

The read-aloud control SHALL show whether it is idle, preparing or playing, and SHALL be operable by keyboard.

#### Scenario: Playing

- **WHEN** a message is playing
- **THEN** its control shows the playing state and its accessible name says it stops playback
