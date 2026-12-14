# chat-ui-primitives Specification

## Purpose
What an app can rely on about how the chat's user interface is delivered: it arrives complete in the package and
its one stylesheet, its controls behave like native ones, and a part the app replaces loses none of the behaviour
of the part it replaced.

## Requirements

### Requirement: R-PRIM-1 The chat's UI needs nothing installed beside the package

The chat SHALL render and behave fully in an app that has installed only the chat package and React. It SHALL NOT
require the app to install a component library, a styling framework or an icon set, and it SHALL NOT add a required
peer dependency.

#### Scenario: A bare app

- **WHEN** an app with only React and the chat package installed renders the chat and imports its stylesheet
- **THEN** every part is drawn and works, and the package manager reports no missing peer

#### Scenario: An app with its own component library

- **WHEN** the app already uses another version of the same component library the chat is built on
- **THEN** both work, and neither changes the other's behaviour

### Requirement: R-PRIM-2 One stylesheet, usable as shipped

The chat's styles SHALL ship as one stylesheet at the same import path as before. It SHALL need no build step,
plugin or configuration in the app, SHALL style nothing outside the chat, and SHALL NOT sit in a cascade layer.

#### Scenario: No styling framework in the app

- **WHEN** an app with no CSS framework imports the stylesheet
- **THEN** the chat is fully styled

#### Scenario: The page's own elements

- **WHEN** the stylesheet is loaded on a page with its own buttons, inputs and headings
- **THEN** none of them changes

#### Scenario: An app's element rule

- **WHEN** the page has a plain `button { color: inherit }` rule
- **THEN** the chat's buttons keep the chat's colours

#### Scenario: An app that uses the same utility framework

- **WHEN** the app's own styles are built with the utility framework the chat's stylesheet was compiled from
- **THEN** the app's utilities and the chat's do not override each other

### Requirement: R-PRIM-3 Controls behave like native controls

Every control in the chat SHALL be reachable and operable by keyboard, SHALL expose its role, name and state to
assistive technology, SHALL show a visible focus indicator for keyboard focus only, and SHALL work in a
right-to-left layout.

#### Scenario: A group of choices

- **WHEN** the person tabs to the adapter switcher
- **THEN** it is one tab stop, arrow keys move the choice, and the arrows are mirrored in a right-to-left chat

#### Scenario: A row that opens

- **WHEN** the person presses Enter or Space on a thoughts row or a tool row
- **THEN** it opens or closes, and its expanded state is announced

#### Scenario: Pointer and keyboard focus

- **WHEN** a button is clicked with a mouse
- **THEN** no focus ring is drawn; the ring appears when focus arrives by keyboard

#### Scenario: Touch

- **WHEN** the chat is used on a phone
- **THEN** every control's target is at least 44 px in each direction, and no hover style stays after a tap

#### Scenario: High contrast

- **WHEN** the system forces colours or asks for more contrast
- **THEN** every control keeps a visible boundary and a visible focus indicator

### Requirement: R-PRIM-4 Confirming still takes the person's own click

A confirmation shown in the chat SHALL be given or refused only by the person's real click or key press on the
chat's Confirm or Decline control. A scripted click SHALL NOT confirm.

#### Scenario: A real click

- **WHEN** a tool waits for confirmation and the person clicks Confirm in the chat
- **THEN** the tool runs once

#### Scenario: A scripted click

- **WHEN** a script calls `click()` on the chat's Confirm control
- **THEN** the tool keeps waiting

#### Scenario: Keyboard

- **WHEN** the person focuses Confirm and presses Enter
- **THEN** the tool runs once

### Requirement: R-PRIM-5 A replaced part keeps the built-in part's behaviour

A component the app passes for a part SHALL receive the same state and handlers the built-in part uses, so the
behaviour (sending, stopping, opening, scrolling, focus hand-over, announcements) is the same whichever draws it.

#### Scenario: A replaced composer

- **WHEN** the app replaces the composer and wires the value, the send and the stop it is given
- **THEN** Enter sends, Shift+Enter adds a line, nothing is sent while an input method is composing, and Stop ends the run

#### Scenario: A replaced thoughts row

- **WHEN** the app replaces the thoughts part
- **THEN** it receives the text, whether the model is still thinking and how long it thought

### Requirement: R-PRIM-6 Motion respects the person's setting

Every animation in the chat (a running row's shimmer, the spinner, opening and closing) SHALL stop or collapse when
the person prefers reduced motion, and the state SHALL still be readable from text.

#### Scenario: Reduced motion

- **WHEN** reduced motion is preferred and a tool is running
- **THEN** its row does not shimmer, and its title says it is running
