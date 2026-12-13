# chat-theme-presets Specification

## Purpose
Ready-made themes for the chat that an app turns on with one value, each shipped apart from the chat so only the
apps that use it carry it, and a way to build a theme on top of another.

## Requirements

### Requirement: R-THEME-1 A preset is a theme the app passes as is

A preset SHALL be a function that returns a value the chat's `theme` accepts, and passing its result SHALL be all
an app does to use it. A preset SHALL give values for light and for dark.

#### Scenario: Turning a preset on

- **WHEN** the app renders the chat with `theme={dga()}`
- **THEN** the chat uses the preset's colours, spacing, radius, shadows, sizes and type, with no other prop or stylesheet

#### Scenario: Light and dark

- **WHEN** a preset is on and the OS prefers dark
- **THEN** the preset's dark values apply

#### Scenario: A forced scheme

- **WHEN** a preset is on, the OS prefers dark and `colorScheme="light"` is set
- **THEN** the preset's light values apply, also under an ancestor that asks for dark

### Requirement: R-THEME-2 A preset costs nothing when it is not used

Each preset SHALL be its own entry of the package. An app that does not import it SHALL NOT ship its values.

#### Scenario: An app without the preset

- **WHEN** an app that never imports the DGA preset is built
- **THEN** the build output holds none of the preset's values

### Requirement: R-THEME-3 A theme can be built on another

The package SHALL provide a way to combine a base theme with overrides into a new theme. The result SHALL keep the
base's light and dark values wherever the overrides are silent, and an override given once SHALL apply to both
schemes unless it is given per scheme.

#### Scenario: Overriding one value

- **WHEN** a theme is built from the DGA preset with a different accent colour
- **THEN** the accent changes in light and in dark, and every other value is the preset's

#### Scenario: Overriding one scheme

- **WHEN** the override gives a value for dark only
- **THEN** light keeps the base's value

#### Scenario: A theme of the app's own

- **WHEN** an app builds a full theme with the same keys a preset uses and passes it to the chat
- **THEN** it is applied exactly as a preset is

### Requirement: R-THEME-4 The DGA preset follows the DGA design system

The DGA preset SHALL take its values from the DGA "Platforms Code" design system: the SA green primary and its
hover, pressed and selected steps; the neutral scale for text, surfaces and borders; the error, warning, success and
info colours; the spacing, radius and shadow scales; the control heights; the type scale and font stack; and the
states of buttons, inputs and links, including the focus indicator and the input's focus underline.

#### Scenario: A DGA value that fails contrast

- **WHEN** a DGA value would fail R-THEME-5 (the link green on white, the warning yellow as text)
- **THEN** the preset uses the nearest step of the same DGA scale that passes, and the docs name the value DGA draws

#### Scenario: The primary button

- **WHEN** the DGA preset is on in light
- **THEN** the send button is `#1b8354`, `#166a45` while hovered, `#104631` while pressed, and `#e5e7eb` with `#9da4ae` text while disabled

#### Scenario: Focus

- **WHEN** a control takes keyboard focus under the DGA preset
- **THEN** it shows a 2 px `#161616` ring in light and a white one in dark

#### Scenario: The input

- **WHEN** the composer's field is hovered, then focused
- **THEN** its border is `#384250` on hover, and on focus it gains the 2 px `#0c111b` bottom line

#### Scenario: Shape and type

- **WHEN** the DGA preset is on
- **THEN** controls have a 4 px radius, buttons are 32 px tall (40 px for the large size), and text uses the IBM Plex Sans Arabic stack at 14 px on a 20 px line

#### Scenario: Dark

- **WHEN** the DGA preset is on in dark
- **THEN** surfaces, text and borders use DGA's dark values and the primary stays `#1b8354`

#### Scenario: Keeping the page's font

- **WHEN** the preset is created with its font option off
- **THEN** the chat keeps the font it would have had without the preset

### Requirement: R-THEME-5 A preset is readable

Every text and control colour pair a preset sets SHALL meet WCAG AA contrast in both schemes, and its focus
indicator SHALL meet 3:1 against the surfaces it is drawn on.

#### Scenario: The contrast pairs

- **WHEN** the documented text-on-surface and control pairs of the DGA preset are measured in light and in dark
- **THEN** each text pair is at least 4.5:1 and the focus indicator at least 3:1
