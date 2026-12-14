# Spec Delta

## MODIFIED Requirements

### Requirement: R-SEL-4 Quotes are chips the person controls

The composer SHALL show each pending quote as a chip with a remove button, rendered by `QuoteChips quoting={…}` from the controls `useTextSelection` returns; sent quotes SHALL render with the same `QuoteChips` and `sent`, without remove buttons (`SentQuotes` merges into it). A message SHALL carry at most 8 quotes of at most 2,000 characters each; longer text SHALL be cut at the limit and marked as shortened.

#### Scenario: Several quotes

- **WHEN** the person quotes three passages before sending
- **THEN** three chips show in the order they were added

#### Scenario: Remove one

- **WHEN** the person activates a chip's remove button, or presses Backspace at the start of an empty message box
- **THEN** that chip (for Backspace, the last one) is removed

#### Scenario: A long selection

- **WHEN** the person quotes 5,000 characters
- **THEN** the chip holds the first 2,000 and says it was shortened, and the model is told so too

#### Scenario: The ninth quote

- **WHEN** eight quotes are pending and the person adds another
- **THEN** it is not added and the chat says the limit is reached

#### Scenario: The same text twice

- **WHEN** the person quotes text that is already a pending chip
- **THEN** no second chip is added

#### Scenario: Sent quotes

- **WHEN** a sent message with two quotes renders `<QuoteChips quotes={message.quotes} sent />`
- **THEN** both quotes show, with no remove button
