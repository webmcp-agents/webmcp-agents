# Spec Delta

## ADDED Requirements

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
