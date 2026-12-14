# Spec Delta

## ADDED Requirements

### Requirement: R-RED-10 Server tool calls are redacted in every sink

A server tool's input and its `display` SHALL pass through the redactor before they reach the chat, run events, the
devtools log, telemetry spans and server logs. Its sealed result SHALL never be decrypted into any sink.

#### Scenario: A sensitive input

- **WHEN** the model calls `refund_order` with `{ cardNumber: "4242 4242 4242 4242" }`
- **THEN** the chat, the devtools log, run events and spans show the masked form

#### Scenario: A display with a secret

- **WHEN** a tool's `display` returns text with a value the redactor matches
- **THEN** every sink shows it masked

#### Scenario: The sealed result

- **WHEN** content export is on for telemetry
- **THEN** a server tool's span carries its redacted `display`, never the sealed result or the opened result
