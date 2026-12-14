# Spec Delta

## ADDED Requirements

### Requirement: R-CHAT-11 A forced color scheme wins for every theme

`colorScheme="light"` or `"dark"` SHALL decide the chat's scheme whatever the OS prefers and whatever an ancestor
asks for, for a single theme, a light and dark pair, and a preset. Native controls and scrollbars inside the chat
SHALL follow the same scheme.

#### Scenario: Light forced on a dark system

- **WHEN** the OS prefers dark and the chat has `colorScheme="light"`
- **THEN** the chat renders light, including its scrollbars and native controls

#### Scenario: Light forced under a dark page

- **WHEN** an ancestor has `data-theme="dark"`, the chat has `colorScheme="light"` and a theme with `light` and `dark`
- **THEN** the theme's light values apply

#### Scenario: Auto

- **WHEN** `colorScheme` is not set
- **THEN** the scheme is decided as before: an ancestor's dark attribute, else the OS

### Requirement: R-CHAT-12 The model's thoughts are shown and can be replaced

When the model's thoughts arrive, the chat SHALL show them as a row that is closed by default, says that the model
is thinking while it does and how long it thought once it has, and opens to the text. Its strings SHALL come from
the message catalog, it SHALL be a named part, and the app's own component SHALL replace it.

#### Scenario: While thinking

- **WHEN** thoughts are streaming
- **THEN** the row reads as thinking, and the person can open it to follow the text

#### Scenario: After thinking

- **WHEN** the thoughts are complete
- **THEN** the row is closed and states the duration; opening it shows the full text

#### Scenario: No thoughts

- **WHEN** a reply carries no thoughts
- **THEN** no row is shown

#### Scenario: The app's component

- **WHEN** the app passes its own thoughts component
- **THEN** it is rendered instead, as before

### Requirement: R-CHAT-13 Thoughts, tool calls and sub-agent runs read as one list of steps

Inside a reply, thoughts, tool calls and sub-agent runs SHALL share one row shape: a title that says in words what
happened or is happening, a state (running, failed, waiting for the person, done), and detail the person can open.
A call waiting for the person's confirmation SHALL be open with its question and its Confirm and Decline controls.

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

## MODIFIED Requirements

### Requirement: R-CHAT-3 Every visual value is a documented variable
Every color, size, radius, shadow, duration, font value and z-index of the chat SHALL be a documented `--wa-chat-*`
variable, and `theme` SHALL map one to one onto them. A theme SHALL be a single object, or one per color scheme.
The colours and borders of every interactive state (hovered, pressed, selected, disabled, focused, invalid,
read-only) SHALL be documented variables too, with defaults that derive from the base colours so a theme that sets
none of them looks as it did before.

#### Scenario: A theme value becomes a variable
- **WHEN** the chat is rendered with `theme={{ color: { accent: "red" } }}`
- **THEN** the computed `--wa-chat-color-accent` on the chat's root is `red`

#### Scenario: No raw value in the stylesheet
- **WHEN** the stylesheet's sources are scanned outside their token declarations
- **THEN** they hold no literal color, pixel size, physical `left` / `right`, or `margin` / `padding` side

#### Scenario: Light and dark
- **WHEN** a theme gives `light` and `dark` and the OS prefers dark
- **THEN** the dark values apply; `colorScheme="light"` forces the light ones

#### Scenario: Without React
- **WHEN** a theme object is converted to CSS variables and assigned to an element's style
- **THEN** the chat inside it uses those values with no flash on first paint

#### Scenario: An app's own element rule
- **WHEN** the page has a plain `button { color: inherit }` rule and the chat's stylesheet is loaded
- **THEN** the chat's buttons keep the chat's colors, because the library CSS is not in a cascade layer

#### Scenario: An unknown theme key
- **WHEN** a theme object from JSON holds a key that is not a token
- **THEN** it is ignored and no invalid property is written

#### Scenario: A state value
- **WHEN** a theme sets the primary button's hovered and pressed colours
- **THEN** the send button uses them while hovered and while pressed

#### Scenario: A state value left unset
- **WHEN** a theme sets only the accent colour
- **THEN** the hovered, pressed and disabled looks derive from it, as before this change

#### Scenario: Every variable the stylesheet reads can be set by a theme
- **WHEN** the list of theme keys is compared with the variables the stylesheet reads
- **THEN** each public variable has a theme key, and each is in the documented table

### Requirement: R-CHAT-5 Parts are replaceable and the styles are optional
Every part in the components map SHALL be replaceable by an app's own component, which receives the part's props,
the catalog and the translate function. The map SHALL also cover the adapter switcher, the working indicator, the
jump-to-latest button, the resize handle, the list of quotes and a tool's result. `unstyled` SHALL render the chat
with no library CSS, keeping the `data-wa-part` hooks and accessibility attributes.

#### Scenario: A replaced tool card
- **WHEN** `components={{ ToolCard }}` is given and a tool runs
- **THEN** the app's component renders in its place with the call, and spreading `partProps` keeps the hook attributes

#### Scenario: Unstyled
- **WHEN** `unstyled` is set and the stylesheet is not imported
- **THEN** no library class or variable styles the output, and roles, labels and keyboard behavior are unchanged

#### Scenario: A replacement that throws
- **WHEN** an app's replacement component throws while rendering
- **THEN** the error surfaces to the app's own error boundary and the page's tools keep working

#### Scenario: A newly replaceable part
- **WHEN** the app passes its own working indicator
- **THEN** it is rendered while the agent works, with the status text the built-in one announces

### Requirement: R-CHAT-7 Version 0.4.0 pages keep working
The 0.4.0 variable names (all 18), props, `data-theme` behavior and restore UI SHALL keep working unchanged. Every
part name SHALL keep identifying the same thing; the nesting and order of elements inside a part MAY change between
releases, and no part name is removed.

#### Scenario: An old variable
- **WHEN** a page sets only `--wa-chat-accent: red`
- **THEN** the launcher and send button are red, as in 0.4.0

#### Scenario: An ancestor theme attribute
- **WHEN** an ancestor of the chat has `data-theme="dark"` and `colorScheme` is not set
- **THEN** the chat renders dark, whatever the OS prefers

#### Scenario: Light on the chat itself
- **WHEN** the chat's own root has `data-theme="light"` and the OS prefers dark
- **THEN** the chat renders light, as in 0.4.0

#### Scenario: No new prop
- **WHEN** a page renders `<AgentChat>` exactly as it did on 0.4.0
- **THEN** every prop behaves as it did, and every part it could target by name is still there

#### Scenario: Restore
- **WHEN** the person restores the conversation to before a message
- **THEN** it behaves as in 0.4.0, and its button, confirmation and cancel text come from the catalog

#### Scenario: A class on a part
- **WHEN** a page styles a part through `classNames`, `styles` or its `data-wa-part` selector
- **THEN** the style still lands on that part
