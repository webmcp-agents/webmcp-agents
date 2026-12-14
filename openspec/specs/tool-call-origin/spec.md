# tool-call-origin Specification

## Purpose
With server tools, part of an agent's work happens where the person cannot see it. The chat, code, devtools and
telemetry show every tool call with where it ran.

## Requirements

### Requirement: R-ORIGIN-1 Every call is shown with where it ran

Every tool call SHALL be streamed to the browser and shown in the chat with where it ran: `page` or `server`. The
cursor SHALL move only for page tools. A server call's line SHALL show its `display` (R-STOOL-5).

#### Scenario: Both sides in one turn

- **WHEN** the person asks "Is the ocean tee in stock? Add a large one." and the model calls `check_stock`, `open_product`, `add_to_cart`
- **THEN** the chat lists `check_stock · server ✓ 12 in stock`, then `open_product · page` and `add_to_cart · page` with the cursor moving to each control

#### Scenario: A server call

- **WHEN** a server tool runs
- **THEN** the cursor does not move or appear for it

### Requirement: R-ORIGIN-2 Run events say where a tool ran

Every `tool` run event SHALL carry `runsOn: "page" | "server"`, delivered through `onAgentRun` like every other run
event.

#### Scenario: Code following a turn

- **WHEN** an app's `onAgentRun` logs `event.tool` and `event.runsOn` for `tool` events
- **THEN** it logs `check_stock server`, then `open_product page`

### Requirement: R-ORIGIN-3 Devtools and telemetry show both sides

The devtools call log and telemetry SHALL receive the same events: a server call SHALL be listed in the devtools with
`server` and its `display` (never its sealed result), and its `execute_tool` span SHALL be in the same trace as the
turn's browser spans.

#### Scenario: Devtools

- **WHEN** a turn calls one server tool and one page tool
- **THEN** the devtools log lists both, labelled `server` and `page`

#### Scenario: One trace

- **WHEN** browser and server telemetry are on
- **THEN** one trace holds the server tool's `execute_tool` span and the page tool's, under the same `invoke_agent` span
