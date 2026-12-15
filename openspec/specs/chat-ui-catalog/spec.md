# chat-ui-catalog Specification

## Purpose

Lets the model show typed components in the conversation and ask the person through them (a confirmation, a choice, a form, a list, a card, a table, details, a notice), with each interaction returned to the model as the result of the tool call that showed it.

## Requirements

### Requirement: R-UI-1 The catalog is opt-in and costs nothing unused

The chat SHALL offer catalog components to the model only when the app passes a catalog. A page that passes none SHALL send no catalog tool, and SHALL load no catalog component code.

#### Scenario: No catalog

- **WHEN** `<AgentChat>` renders without `ui`
- **THEN** the tool list sent to the model holds only the page's tools and the agent's delegate tools, and the page's bundle contains no catalog component

#### Scenario: The built-in catalog

- **WHEN** the app passes the built-in catalog
- **THEN** each of its components is offered to the model as a tool with a description and an input schema, next to the page's tools

#### Scenario: A subset

- **WHEN** the app passes only the choice and card components
- **THEN** only those two are offered and only their code is in the bundle

### Requirement: R-UI-2 The built-in set covers asking and showing

The built-in catalog SHALL provide three components that ask the person (`ask_confirmation`, `ask_choice`, `ask_form`) and five that show something (`show_list`, `show_card`, `show_table`, `show_details`, `show_notice`). A showing component with no actions SHALL answer the model at once.

#### Scenario: A display component

- **WHEN** the model calls `show_table` with columns and rows
- **THEN** the table renders in the conversation and the call's result says it was shown, without waiting for the person

#### Scenario: A card with actions

- **WHEN** the model calls `show_card` with two actions
- **THEN** the card renders with two buttons and the call waits for the person

#### Scenario: A list the person picks from

- **WHEN** the model calls `show_list` with selectable items
- **THEN** the person can pick one and the call waits for them

### Requirement: R-UI-3 What the person does is the tool's result

An asking component SHALL answer its tool call with one of three outcomes: `accept` with the person's values, `decline`, or `cancel`. The result SHALL be readable text plus the same data in structured form.

#### Scenario: A single choice

- **WHEN** the model calls `ask_choice` with options `standard` and `express` and the person picks Express
- **THEN** the result's outcome is `accept` and its value is `express`

#### Scenario: Several choices

- **WHEN** `ask_choice` allows several and the person picks two and submits
- **THEN** the result's outcome is `accept` and its value lists both ids in the order shown

#### Scenario: A form

- **WHEN** the person fills an `ask_form` with a name and a date and submits
- **THEN** the result's outcome is `accept` and its values are keyed by field name

#### Scenario: A confirmation declined

- **WHEN** the person clicks the decline button of an `ask_confirmation`
- **THEN** the result's outcome is `decline`

#### Scenario: An action on a card

- **WHEN** the person clicks the second action of a `show_card`
- **THEN** the result's outcome is `accept` and its value is that action's id

### Requirement: R-UI-4 A pending question never locks the chat

While a component waits for the person, the composer SHALL stay usable. Sending a message, or pressing Stop, SHALL answer every waiting component with `cancel`.

#### Scenario: The person types instead

- **WHEN** an `ask_choice` is waiting and the person sends "actually, cancel the order"
- **THEN** the choice's call is answered `cancel`, the component shows as dismissed, and the message goes to the model after it

#### Scenario: Stop

- **WHEN** a component is waiting and the person presses Stop
- **THEN** its call is answered `cancel` and the run ends

#### Scenario: No timeout

- **WHEN** a component waits for ten minutes
- **THEN** it is still waiting: a question in the chat has no time limit

### Requirement: R-UI-5 Invalid input from the model is an error, not a broken component

A catalog call whose input does not match the component's schema SHALL render nothing and answer `Error [invalid_input]:` naming what is wrong.

#### Scenario: A choice with no options

- **WHEN** the model calls `ask_choice` with an empty `options` list
- **THEN** no component renders and the result starts with `Error [invalid_input]:`

#### Scenario: An unknown component

- **WHEN** the model calls a catalog tool the app did not pass
- **THEN** the result is `Error [unavailable]:`

### Requirement: R-UI-6 Answers stay in the conversation

An answered component SHALL keep showing the person's answer and SHALL NOT be answerable again. A component still waiting when the conversation is reloaded SHALL be shown as dismissed.

#### Scenario: After the answer

- **WHEN** the person has picked Express in an `ask_choice`
- **THEN** the component shows Express as chosen and its controls are disabled

#### Scenario: A reload mid-question

- **WHEN** the page reloads while an `ask_form` is waiting and the chat restores the conversation
- **THEN** the form is shown as dismissed and the model is told the call was interrupted

#### Scenario: Restoring to before the question

- **WHEN** the person restores the conversation to a message before the question
- **THEN** the component and its answer are removed with the rest

### Requirement: R-UI-7 Apps can add their own components

An app SHALL be able to define a component with an id, a description for the model, an input schema and a renderer, and pass it with or instead of the built-in ones. A component id that is not a valid tool name, or that repeats within the catalog, SHALL be refused when the catalog is created.

#### Scenario: A custom component

- **WHEN** the app defines `show_seat_map` and passes it
- **THEN** the model is offered `show_seat_map`, and a call renders the app's component with the validated input

#### Scenario: A custom component that asks

- **WHEN** the app's renderer calls the answer function it is given with a value
- **THEN** the call is answered `accept` with that value

#### Scenario: A repeated id

- **WHEN** two components in one catalog share an id
- **THEN** creating the catalog throws an error that names the id

#### Scenario: An id the page already uses

- **WHEN** a page tool and a catalog component have the same name
- **THEN** the page tool is the one offered, and development logs the clash once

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

### Requirement: R-UI-9 Components render text and safe links only

Every value the model supplies SHALL be rendered as text, never as HTML. A link or an image SHALL be used only when its URL is `http`, `https` or a same-origin path; any other scheme SHALL be dropped.

#### Scenario: Markup in a value

- **WHEN** a card's title is `<img src=x onerror=alert(1)>`
- **THEN** the title shows those characters as text

#### Scenario: A script URL

- **WHEN** an action's link is `javascript:alert(1)`
- **THEN** the action renders without a link

#### Scenario: An external link

- **WHEN** an action links to another origin over `https`
- **THEN** it opens in a new tab without giving that page a reference to this one

### Requirement: R-UI-10 A form never asks for a secret

`ask_form` SHALL offer text, number, yes/no, single choice, date and email fields only. It SHALL have no password field, and its values SHALL NOT be masked, so the person sees everything they send.

#### Scenario: A password field

- **WHEN** the model calls `ask_form` with a field of type `password`
- **THEN** the call answers `Error [invalid_input]:` and nothing renders

#### Scenario: Required fields

- **WHEN** the person submits a form with a required field empty
- **THEN** the form shows the error on that field, linked to it, and the call keeps waiting

### Requirement: R-UI-11 Components work by keyboard and are announced

Each component SHALL be operable by keyboard, SHALL group its controls under the question or title as its accessible name, and SHALL announce the person's answer once it is given. A set of choices SHALL be one tab stop moved through with the arrow keys, and a field's error and hint SHALL be linked to the field so they are read with it.

#### Scenario: Choosing by keyboard

- **WHEN** the person tabs to an `ask_choice`, moves with the arrow keys and presses Enter on Submit
- **THEN** the call is answered with the option in focus

#### Scenario: A table

- **WHEN** a `show_table` renders
- **THEN** it is a table with header cells, and a caption when a title is given

#### Scenario: One tab stop for a set of choices

- **WHEN** the person presses Tab on a single-choice question with four options
- **THEN** focus leaves the group after one press, not four

#### Scenario: A field's error

- **WHEN** a required field of an `ask_form` is submitted empty
- **THEN** focus moves to it, it is marked invalid, and its error is read with its label

#### Scenario: Answered

- **WHEN** a component has been answered
- **THEN** its controls are disabled and the answer note takes focus, as before

### Requirement: R-UI-12 Headless chats can render the catalog

A chat built on the headless hook or the registry blocks SHALL receive each catalog call with its validated input, its state and a function to answer it, so it can render the catalog with its own components.

#### Scenario: The registry block

- **WHEN** the registry's catalog block renders an `ask_choice` call
- **THEN** it shows the options with the registry's own primitives, and picking one answers the call as the built-in component does

### Requirement: R-UI-13 The built-in components follow the chat's theme

The built-in components SHALL be drawn from the same controls as the rest of the chat, so a theme, a preset and a forced color scheme apply to them with no extra work.

#### Scenario: A preset

- **WHEN** a preset theme is on and an `ask_form` renders
- **THEN** its fields, buttons and focus indicator use the preset's values and states

#### Scenario: A replaced built-in

- **WHEN** the app's catalog holds a component with a built-in's id
- **THEN** the app's component is rendered for that id, with the validated input and the function that answers the call
