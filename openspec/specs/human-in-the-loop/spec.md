# human-in-the-loop Specification

## Purpose

Lets the person answer a tool that waits for their confirmation from the chat as well as on the page control, with the same guarantee in both places: only a real click by the person confirms, and the model is told plainly what they chose.

## Requirements

### Requirement: R-HITL-1 A parked confirmation can be answered in the chat

While a tool that requires confirmation waits for the person, its card in the chat SHALL show a Confirm and a Decline control beside the prompt and "Show me". Confirming there SHALL continue the tool exactly as a click on the page control does.

#### Scenario: Confirm in the chat

- **WHEN** `place_order` is parked and the person clicks Confirm on its card
- **THEN** the tool's `execute` continues once, the card shows the tool as done with its result, and the page control's own click handler does not run

#### Scenario: Confirm on the page still works

- **WHEN** the same tool is parked and the person clicks the page control instead
- **THEN** the tool continues as in v0.6.0 and the card's Confirm and Decline controls go away

#### Scenario: A wait that is not a confirmation

- **WHEN** a tool waits on something only the person can do elsewhere (a browser permission prompt, a declarative form paused on its submit button)
- **THEN** the card shows the prompt without Confirm or Decline

#### Scenario: The confirmed call is committed

- **WHEN** a tool confirmed in the chat finishes
- **THEN** the chat treats it as committed, the same as one confirmed on the page: the conversation cannot be restored to before it

### Requirement: R-HITL-2 Only the person's own click confirms

A confirmation SHALL be accepted only from a trusted click, on the page control or on a confirm control inside library UI that names the waiting tool. No exported function, synthetic event or agent call SHALL confirm a waiting tool.

#### Scenario: A scripted click on the chat's Confirm button

- **WHEN** a script calls `click()` on the Confirm control, or dispatches a synthetic click on it
- **THEN** the tool keeps waiting

#### Scenario: A confirm control outside library UI

- **WHEN** the person clicks an element in the page's own markup that carries the confirm marker for the waiting tool
- **THEN** the tool keeps waiting: the marker counts only inside library UI

#### Scenario: A confirm control for another tool

- **WHEN** `place_order` is waiting and the person clicks a confirm control that names `clear_cart`
- **THEN** `place_order` keeps waiting

#### Scenario: Keyboard activation

- **WHEN** the person focuses Confirm and presses Enter or Space
- **THEN** the tool continues: keyboard activation of a button is the person's own click

#### Scenario: The agent cannot confirm its own call

- **WHEN** the model calls any tool, or answers in text or by voice, while a confirmation waits
- **THEN** the confirmation is neither confirmed nor declined by it

### Requirement: R-HITL-3 Declining tells the model the person said no

Declining in the chat SHALL end the waiting call without running it and answer the model with a `cancelled` error result that says the person declined and that the tool must not be called again unless they ask.

#### Scenario: Decline

- **WHEN** the person clicks Decline on the card of a parked `place_order`
- **THEN** `execute` does not continue, the result starts with `Error [cancelled]:` and names the tool, the card shows it as cancelled, and the agent cursor leaves the control

#### Scenario: The same rule as Confirm

- **WHEN** a script clicks the Decline control
- **THEN** the tool keeps waiting

### Requirement: R-HITL-4 A confirmation the chat is showing waits for the person

While the open chat shows a parked tool's card, the confirmation SHALL wait at least 120 seconds before it gives up with `needs_user`. Without library UI showing it, the wait SHALL stay 10 seconds as in v0.6.0.

#### Scenario: The person reads before answering

- **WHEN** the chat is open, a tool parks, and the person clicks Confirm 40 seconds later
- **THEN** the tool continues

#### Scenario: No one answers

- **WHEN** the chat is open, a tool parks, and 120 seconds pass with no answer
- **THEN** the call answers `Error [needs_user]:` and the card shows the failure

#### Scenario: The chat is closed

- **WHEN** a tool parks while the chat panel is closed, or on a page with no chat
- **THEN** the call gives up after 10 seconds, as in v0.6.0

#### Scenario: Working in the chat is not walking away

- **WHEN** a tool is parked and the person types in the composer, scrolls the conversation or clicks elsewhere inside the chat
- **THEN** the confirmation keeps waiting

#### Scenario: Walking away on the page still cancels

- **WHEN** a tool is parked and the person clicks elsewhere on the page or scrolls it
- **THEN** the call answers `cancelled`, as in v0.6.0

### Requirement: R-HITL-5 The controls are reachable and announced

Confirm and Decline SHALL be buttons with accessible names that include what is being confirmed, reachable by keyboard in reading order, and the wait SHALL be announced to assistive technology once.

#### Scenario: Screen reader

- **WHEN** a tool parks while the chat is open
- **THEN** a polite live region announces that the tool is waiting for the person, and each button's name says the action and the tool's prompt

#### Scenario: Right to left

- **WHEN** the chat runs in Arabic
- **THEN** the buttons read in Arabic and follow the reading direction

### Requirement: R-HITL-6 Custom and headless chats get the same controls

An app that renders its own tool card, or builds its chat on the headless hook or the registry blocks, SHALL be able to render working Confirm and Decline controls without calling any function that confirms.

#### Scenario: A custom tool card

- **WHEN** an app's `ToolCard` component spreads the confirm and decline props it is given on two of its own buttons
- **THEN** a trusted click on each behaves as the built-in controls do

#### Scenario: The registry block

- **WHEN** the registry's tool block renders a parked call
- **THEN** it shows Confirm and Decline, and they behave as the built-in controls do

### Requirement: R-HITL-7 A server tool waits for the person's own click

A server tool with `confirm: true` SHALL stop on the server, be asked in the chat, and run on the next request only
after the person's own trusted click on Confirm. A scripted click, a spoken "yes" or a marker outside library UI SHALL
NOT confirm it.

#### Scenario: Confirm

- **WHEN** the model calls `refund_order` and the person clicks Confirm on its card
- **THEN** the next request runs the tool once and the card shows it done with its `display`

#### Scenario: A scripted click

- **WHEN** a page script calls `.click()` on the card's Confirm
- **THEN** no approval is sent and the tool does not run

#### Scenario: Voice

- **WHEN** voice mode is on and the person says "yes"
- **THEN** the call keeps waiting for a click
