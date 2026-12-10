# Spec Delta

## ADDED Requirements

### Requirement: R-MODEL-18 Speech models use the same id rule as chat models

A transcription or speech model SHALL be named `<provider>/<model>`, with the model part sent to the provider unchanged, and SHALL resolve through that provider's own key. A provider that offers no model of the asked kind SHALL be refused with a message that says so.

#### Scenario: A transcription model

- **WHEN** the transcription endpoint is configured with `elevenlabs/scribe_v2` and `ELEVENLABS_API_KEY` is set
- **THEN** audio is transcribed by ElevenLabs with model `scribe_v2`

#### Scenario: A speech model

- **WHEN** the speech endpoint is configured with `openai/gpt-4o-mini-tts` and `OPENAI_API_KEY` is set
- **THEN** text is spoken by OpenAI with that model

#### Scenario: A provider without that kind of model

- **WHEN** the transcription endpoint is configured with `anthropic/claude-sonnet-5-5`
- **THEN** creating the handler throws an error saying Anthropic has no transcription model and listing the providers that do

#### Scenario: A mistyped provider

- **WHEN** the id is `elevnlabs/scribe_v2`
- **THEN** the error names the closest provider, as for chat models

### Requirement: R-MODEL-19 A missing speech key or package is named

When a speech or realtime endpoint's provider key or package is missing, the server SHALL name the variable or the package to install in its log, and the browser SHALL receive only a not-configured code.

#### Scenario: A missing key

- **WHEN** the transcription endpoint uses `deepgram/nova-3` and `DEEPGRAM_API_KEY` is not set
- **THEN** the server log names `DEEPGRAM_API_KEY`, and the response carries the not-configured code without the variable's name

#### Scenario: A missing package

- **WHEN** the key is set and the provider's package is not installed
- **THEN** the server log names the package to install

### Requirement: R-MODEL-20 A realtime session never puts a provider key in the browser

The realtime endpoint SHALL give the browser only a short-lived credential, and SHALL refuse a model whose provider cannot mint one. It SHALL report a provider whose credential cannot carry the session's instructions as not enabled, with the reason in the server log.

#### Scenario: Minting

- **WHEN** the realtime endpoint is asked for a session on `openai/gpt-realtime`
- **THEN** the response carries a credential that expires, and no response body or header holds `OPENAI_API_KEY`

#### Scenario: A provider that cannot mint

- **WHEN** the endpoint is configured with a provider that has no realtime session credential
- **THEN** creating the handler throws an error naming the providers that do

#### Scenario: A provider whose credential cannot carry the session

- **WHEN** the endpoint is configured with an `xai/` realtime model, whose client secret takes no session settings
- **THEN** the endpoint reports voice mode as not enabled, a request for a credential answers `voice_not_configured`, and the server log names the reason once

#### Scenario: Keys in error text

- **WHEN** a provider's error message echoes the server's key
- **THEN** the key is masked in the log and the response, as for chat models

### Requirement: R-MODEL-21 Chat model resolution is unchanged

Adding speech and realtime models SHALL NOT change how a chat model id resolves, which options it is sent, or what its failures say.

#### Scenario: Existing ids

- **WHEN** the v0.6.0 model tests run against this release
- **THEN** they pass unchanged
