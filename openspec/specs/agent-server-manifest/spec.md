# agent-server-manifest Specification

## Purpose
How the browser learns what the server offers: one manifest, read once, at one base path that every client piece
derives its URLs from.

## Requirements

### Requirement: R-MAN-1 One manifest describes the server

`GET` at the server's base path SHALL return a JSON manifest with `version` (1), `agents` (registered agent ids),
`chat` (`enabled`, `models`, `default`), `transcription` (`enabled`, `maxDurationMs`), `speech` (`enabled`),
`realtime` (`enabled`, `provider`) and `session` (`required`, and `challenge` with the challenge's public part when
one is configured). It SHALL replace the per-feature `GET` probes of the chat, transcription, speech and realtime
handlers.

#### Scenario: A full server

- **WHEN** the server has `agents: [shopper]` (with sub-agent `checkout`), `models: { fast, smart }`, transcription, speech, realtime on provider `openai`, and a challenge with a site key
- **THEN** the manifest is `{ "version": 1, "agents": ["shopper", "checkout"], "chat": { "enabled": true, "models": ["fast", "smart"], "default": "fast" }, "transcription": { "enabled": true, "maxDurationMs": 60000 }, "speech": { "enabled": true }, "realtime": { "enabled": true, "provider": "openai" }, "session": { "required": true, "challenge": { "siteKey": "…" } } }`

#### Scenario: Features off

- **WHEN** the server has no `voice` option
- **THEN** `transcription`, `speech` and `realtime` each have `enabled: false`

#### Scenario: No per-feature probe

- **WHEN** the server is the only backend
- **THEN** no client piece sends `GET` to `/chat`, `/transcribe`, `/speech` or `/realtime`

### Requirement: R-MAN-2 The browser reads it once

The provider SHALL fetch the manifest once per mount and share it with the chat, the voice engines and the relay.
`useWebAgents()` SHALL return it as `manifest`: `undefined` while it loads, and the parsed manifest after.

#### Scenario: Two chats on one page

- **WHEN** a page renders two `<AgentChat>` inside one provider
- **THEN** the network shows one `GET /api/agents`

#### Scenario: Reading it in a component

- **WHEN** a component calls `useWebAgents()` and the manifest says transcription is on
- **THEN** `manifest.transcription.enabled` is `true`

#### Scenario: The server is unreachable

- **WHEN** the manifest request fails
- **THEN** server features are off in the chat, an on-device `llm` still works, and the console says the manifest could not be read

### Requirement: R-MAN-3 The manifest is public and holds no secret

The manifest SHALL be readable without a session. It SHALL list only the model names the app chose, never a
provider's model id, a key, a key's name, or a server tool's code. An option SHALL leave the model names out; the
chat then shows no model switcher (Q5).

#### Scenario: Names, not ids

- **WHEN** `models.smart` is `{ provider: "anthropic", model: "claude-sonnet-5-5" }`
- **THEN** the manifest lists `"smart"` and contains neither `anthropic` nor `claude-sonnet-5-5`

#### Scenario: Names left out

- **WHEN** the server sets the option that hides model names
- **THEN** `chat.models` is absent, the chat uses the server's default, and no switcher is shown

### Requirement: R-MAN-4 One base path for every client piece

The provider's `endpoint` (default `/api/agents`) SHALL be the one place the browser learns where the server is. The
chat, the transcriber, the speaker, realtime voice and the telemetry relay SHALL derive their URLs from it.

#### Scenario: The default

- **WHEN** no `endpoint` is set
- **THEN** the chat posts to `/api/agents/chat`, dictation to `/api/agents/transcribe`, read-aloud to `/api/agents/speech`, voice mode to `/api/agents/realtime`, and spans to `/api/agents/telemetry`

#### Scenario: Another path

- **WHEN** `<WebAgentsProvider endpoint="/api/assistant">` is set
- **THEN** every one of those URLs starts with `/api/assistant`, and no engine is given a URL of its own
