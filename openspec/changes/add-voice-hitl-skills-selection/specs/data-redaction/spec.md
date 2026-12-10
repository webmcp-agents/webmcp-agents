# Spec Delta

## ADDED Requirements

### Requirement: R-RED-7 Sensitive controls cannot be quoted

Text selected inside a control the redactor treats as sensitive (a password or card field, a one-time-code field, or anything marked `data-agent-sensitive`) SHALL never become a quote, by the button or by the shortcut.

#### Scenario: A marked region

- **WHEN** the person selects text inside an element marked `data-agent-sensitive`
- **THEN** no quote button appears and the shortcut adds nothing

#### Scenario: The same test as the cursor

- **WHEN** a control is one whose typed value the cursor masks
- **THEN** a selection inside it is not quotable

### Requirement: R-RED-8 Quotes and transcripts are content, so telemetry leaves them out

A quote's text, a dictated transcript and a voice turn's transcript SHALL be treated as message content by every sink: traces and run events SHALL carry them only where message content is already allowed, and with the redactor applied.

#### Scenario: Default telemetry

- **WHEN** a message with a quote is sent with telemetry on and content recording off
- **THEN** no span or event holds the quote's text

#### Scenario: Content recording on

- **WHEN** content recording is on and a quote contains a card number
- **THEN** the recorded quote has the number masked by the redactor

#### Scenario: What the model receives

- **WHEN** a quote or a transcript is sent to the model
- **THEN** it is sent as the person gave it: redaction of what the model receives stays opt-in per tool, as before

### Requirement: R-RED-9 Audio is never logged or recorded

No sink SHALL receive the person's audio or the agent's synthesised audio: not telemetry, not run events, not the server log.

#### Scenario: A hosted transcription

- **WHEN** the transcription endpoint handles a request with telemetry on
- **THEN** its span records duration, model and size, and no audio bytes

#### Scenario: A failed request

- **WHEN** a speech request fails
- **THEN** the server log holds the error and the provider's request id, and no audio or text
