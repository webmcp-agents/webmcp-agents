# Spec Delta

## MODIFIED Requirements

### Requirement: R-CHAT-13 Thoughts, tool calls and sub-agent runs read as one list of steps

Inside a reply, thoughts, tool calls (page and server) and sub-agent runs SHALL share one row shape: a title that says in words what happened or is happening, where a tool ran (`page` or `server`), a state (running, failed, waiting for the person, done), and detail the person can open. A call waiting for the person's confirmation SHALL be open with its question and its Confirm and Decline controls.

#### Scenario: A running tool

- **WHEN** a tool is running
- **THEN** its row says so in its title, and the state is also exposed as a data attribute

#### Scenario: A failed tool

- **WHEN** a tool fails
- **THEN** its row says it failed, and opening it shows the error text

#### Scenario: Waiting for confirmation

- **WHEN** a tool waits for the person
- **THEN** its row is open, shows the question, Confirm and Decline, and is announced once

#### Scenario: A sub-agent

- **WHEN** a sub-agent runs
- **THEN** its own steps are listed inside its row

#### Scenario: A server tool

- **WHEN** `check_stock` runs on the server
- **THEN** its row is in the same list as the page tools' rows, labelled `server`, shows its `display` (or "✓ done"), and the cursor does not move for it
