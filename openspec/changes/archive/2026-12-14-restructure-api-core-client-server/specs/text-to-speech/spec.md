# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: R-TTS-1 Read-aloud is offered only when the app provides a speaker`
- TO: `### Requirement: R-TTS-1 Read-aloud is offered only when a speaker is available`

## MODIFIED Requirements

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
