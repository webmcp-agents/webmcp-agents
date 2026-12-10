# Spec Delta

## ADDED Requirements

### Requirement: R-TEST-8 Voice is testable without a microphone, a speaker or a model

The kit SHALL provide a transcriber, a speaker and a voice engine that are scripted by the test, so a test can drive dictation, read-aloud and voice mode with no audio device, no model download and no network.

#### Scenario: Dictation

- **WHEN** a test mounts the chat with the kit's transcriber scripted to say "add two mugs" and presses the microphone
- **THEN** the message box holds "add two mugs", and no microphone permission was requested

#### Scenario: Read-aloud

- **WHEN** a test mounts the chat with the kit's speaker and presses read-aloud
- **THEN** the speaker records the text it was asked to speak and the test can assert on it

#### Scenario: A voice turn

- **WHEN** a test scripts the kit's voice engine with one spoken turn that calls a page tool
- **THEN** the tool runs on the page and the conversation shows both transcripts

#### Scenario: Status

- **WHEN** a test sets the kit's transcriber to need a download
- **THEN** the chat shows the download offer

### Requirement: R-TEST-9 A test can answer the agent the way a person does

The kit's `user` SHALL be able to confirm and decline a parked tool in the chat, answer a catalog component, and select page text, each with trusted input.

#### Scenario: Confirm in the chat

- **WHEN** a test calls the user's confirm-in-chat helper while a tool is parked
- **THEN** the tool continues, because the click was trusted

#### Scenario: Selecting text

- **WHEN** a test selects a passage with the user's select helper and activates the quote button
- **THEN** the composer holds a chip with that passage

#### Scenario: A matcher that explains itself

- **WHEN** a test expects a message to carry a quote and it does not
- **THEN** the failure says which quotes the message did carry

### Requirement: R-TEST-10 Skills and speech endpoints are testable without a key

The kit SHALL let a test serve the chat endpoint with skills, and the transcription, speech and realtime endpoints, against scripted models with no provider key and no network.

#### Scenario: A skill load

- **WHEN** a test scripts the model to load a skill and then answer
- **THEN** the test can read both steps from one response and assert the skill's text reached the model and not the browser

#### Scenario: A remote skill

- **WHEN** a test serves a skill from a stubbed origin
- **THEN** it can assert the fetch count, the integrity check and the fallback to the earlier copy
