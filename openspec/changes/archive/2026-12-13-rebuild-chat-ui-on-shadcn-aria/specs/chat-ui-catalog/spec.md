# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: R-UI-13 The built-in components follow the chat's theme

The built-in components SHALL be drawn from the same controls as the rest of the chat, so a theme, a preset and a forced color scheme apply to them with no extra work.

#### Scenario: A preset

- **WHEN** a preset theme is on and an `ask_form` renders
- **THEN** its fields, buttons and focus indicator use the preset's values and states

#### Scenario: A replaced built-in

- **WHEN** the app's catalog holds a component with a built-in's id
- **THEN** the app's component is rendered for that id, with the validated input and the function that answers the call
