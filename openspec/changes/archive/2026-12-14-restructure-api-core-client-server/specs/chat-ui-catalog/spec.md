# Spec Delta

## MODIFIED Requirements

### Requirement: R-UI-8 Catalog tools follow the agent's and the server's tool rules

Chat UI components SHALL be allowed by what the app passes to the chat's `ui`, not by the agent's `tools`: every component in `ui` SHALL be allowed for every agent, and an agent MAY narrow them with an optional `ui: [...]` of component ids. The server SHALL take no separate allowlist for them. Catalog tools SHALL count toward the request's tool limit.

#### Scenario: The server allowlist

- **WHEN** `<AgentChat agent={shopper} ui={[askChoice, showCard]} />` and `shopper` has no `ui`
- **THEN** the model is offered `ask_choice` and `show_card` without either being listed in `shopper`'s `tools`, and the server has no allowlist of its own for them

#### Scenario: An agent that lists its tools

- **WHEN** `shopper` has `tools: [tools.openProduct, "add_to_cart"]` and `ui: ["ask_choice"]`, and the chat has `ui={[askChoice, showCard]}`
- **THEN** the model is offered `open_product`, `add_to_cart` and `ask_choice`, and not `show_card`

#### Scenario: A component the chat does not have

- **WHEN** an agent's `ui` names `show_table` and the chat's `ui` does not include it
- **THEN** `show_table` is not offered to the model
