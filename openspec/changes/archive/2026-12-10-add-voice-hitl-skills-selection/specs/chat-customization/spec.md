# Spec Delta

## ADDED Requirements

### Requirement: R-CHAT-8 The new surfaces are customizable like the rest of the chat

Every surface this release adds (confirm and decline, catalog components, quote chips and the quote button, the microphone, read-aloud and voice-mode controls, download offers) SHALL take its text from the message catalog in English, Arabic and Spanish, SHALL be a named part that can be targeted, and SHALL be replaceable by the app's own component.

#### Scenario: The sentinel catalog

- **WHEN** the chat renders every new surface with a catalog whose every entry is a sentinel string
- **THEN** no English text appears: each visible string and accessible name is a sentinel

#### Scenario: Arabic and Spanish

- **WHEN** the chat runs with the Arabic or the Spanish locale
- **THEN** every new string is translated and the Arabic layout reads right to left

#### Scenario: Targeting a part

- **WHEN** the app passes a class for the quote chip part
- **THEN** each chip carries that class and its `data-wa-part` name

#### Scenario: Replacing a component

- **WHEN** the app passes its own microphone button component
- **THEN** it is rendered with the state and handlers the built-in one uses, and dictation works unchanged

#### Scenario: Unstyled

- **WHEN** the chat runs unstyled
- **THEN** the new surfaces render with their roles, names and key bindings and no library classes

### Requirement: R-CHAT-9 The new visual values are documented variables

Every colour, size and duration the new surfaces use SHALL be a `--wa-chat-*` variable listed in the generated token table.

#### Scenario: The token table

- **WHEN** the token table is generated after this release
- **THEN** it lists each variable the new surfaces read, and the docs check fails if one is missing

### Requirement: R-CHAT-10 A page that uses none of the new props is unchanged

A chat rendered without `textSelection`, `ui`, `transcriber`, `speaker` or `voice` SHALL look and behave as in v0.6.0, apart from the Confirm and Decline controls on a parked tool's card.

#### Scenario: An existing page

- **WHEN** a v0.6.0 page upgrades without changing its code
- **THEN** its chat renders the same parts in the same order, and the only new controls are Confirm and Decline on a tool that waits for confirmation
