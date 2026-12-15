# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: R-STT-1 Dictation is offered only when the app provides a transcriber`
- TO: `### Requirement: R-STT-1 Dictation is offered only when a transcriber is available`

## MODIFIED Requirements

### Requirement: R-STT-1 Dictation is offered only when a transcriber is available

The composer SHALL show a microphone button only when the app passes a transcriber, or when the manifest says the server transcribes (`transcription.enabled`), in which case the chat SHALL use the server's transcriber with no browser code. A transcriber the app passes SHALL win over the server's. Without either, the composer SHALL be as in v0.6.0 and the page SHALL load no speech code.

#### Scenario: No transcriber

- **WHEN** `<AgentChat>` renders without `transcriber` and the manifest has `transcription.enabled: false`
- **THEN** there is no microphone button and no speech module in the page's bundle

#### Scenario: A transcriber

- **WHEN** the app passes one
- **THEN** the composer shows a microphone button with an accessible name

#### Scenario: The server transcribes

- **WHEN** `<AgentChat agent={shopper} />` renders, with no `transcriber`, and the manifest has `transcription.enabled: true`
- **THEN** the composer shows the microphone button and dictation posts to the server's `/transcribe`

#### Scenario: The app's own engine wins

- **WHEN** the manifest enables transcription and the app passes `transcriber={createLocalTranscriber()}`
- **THEN** dictation runs on the device and nothing is posted to `/transcribe`
