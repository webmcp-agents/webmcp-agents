# Proposal

Plan: the chat's UI on shadcn (React Aria) components, state tokens, theme presets and the DGA theme

Target release: a minor on the fixed group · Baseline: **v0.7.1** (`fd2a664`)

Dec 13, 2026 · @Mustafa Elsayed

## Why

The chat draws itself from plain elements and a 1,755-line hand-written stylesheet. Its controls (the adapter
switcher, the model select, collapsible rows, the generated forms) are hand-rolled, the model's thoughts are not
shown unless the app writes a component for them, and hover, pressed and disabled looks are literals a theme
cannot reach. Logic and markup share the same files, which makes a replaced part lose the behaviour it replaced.

shadcn/ui now ships a React Aria base with the components a conversation needs (Message, Bubble, Message Scroller,
Trace, Code Block, Spinner) and the AI Elements patterns built on them. Moving onto them gives the chat tested
keyboard and screen-reader behaviour, one shape for thoughts, tool calls and sub-agent runs, and a token set a
design system such as the Saudi DGA "Platforms Code" can be mapped onto.

## What Changes

In scope:

- **Primitives inside the package.** The chat's elements are built from shadcn components on React Aria, kept in
  the package and bundled with it. An app installs nothing new: no React Aria, no Tailwind, no icon set.
- **One stylesheet, compiled.** The components' utility classes are compiled at build time into the same
  `@webmcp-agents/chat/chat.css`. It stays unlayered, and every value still resolves to a `--wa-chat-*` variable.
- **UI in components, logic in hooks.** Every chat component becomes markup that consumes a hook; state, effects,
  DOM work and session calls live in the hook. A replaced part gets the same state and handlers the built-in one uses.
- **Thoughts, tool calls and sub-agents as one trace.** The model's thoughts are shown by default as a collapsed
  row ("Thinking…", then "Thought for 5s"). Tool calls and sub-agent runs use the same row shape with running,
  failed and waiting states; a parked confirmation stays open with Confirm and Decline.
- **UX fixes** found by a live review of the chat, voice, thoughts and tool calls in the four example apps:
  touch targets, hover on touch devices, focus order, pressed and busy states, announcements, high-contrast modes.
- **Generated UI on the same primitives.** The eight catalog components (`ask_*`, `show_*`) use the same fields,
  radio and checkbox groups, table and alert. An app can still replace any of them or add its own.
- **State tokens.** New theme keys for hover, pressed, selected and disabled per button variant, for input
  borders (hover, focus, error, read-only, the focus underline), for links and for control sizes. Their defaults
  reproduce today's look.
- **Forced color scheme everywhere.** `colorScheme="light" | "dark"` wins over the OS and over any ancestor, for a
  single theme, a light/dark pair and a preset, and native controls inside the chat follow it.
- **Theme presets.** `extendChatTheme` builds a theme on top of another. The first preset is DGA:
  `import { dga } from "@webmcp-agents/chat/themes/dga"`, then `theme={dga()}`. It carries DGA's colours, spacing,
  radius, shadows, control sizes, type scale and every interactive state, in light and dark. It is its own entry,
  so an app that does not import it does not ship it.
- **More parts replaceable.** The adapter switcher, the working indicator, the jump-to-latest button, the resize
  handle, the quote list and a tool's result join the `components` map.
- **Docs.** The theming page (state tokens, forcing a scheme, presets, writing your own), a DGA page, the reference
  pages for the new API, and the regenerated token table.

Nothing is breaking. Every prop, type, entry point, `data-wa-part` name, role, accessible name, message key and
`--wa-chat-*` variable keeps working. What changes without a prop: thoughts appear as a collapsed row, and the
nesting and order of elements inside a tool card, the composer and a message.

### Out of scope

| Not in this change | Why |
| --- | --- |
| The registry blocks (`registry/default/**`) and `examples/ui` | They are the copy-in path and stay on Base UI. Only the package's own UI moves. |
| Exporting the new hooks or primitives | They are internal in this release, so the public API does not move. Exporting them is a later, separate decision. |
| Bundling the IBM Plex Sans Arabic font files | A package should not ship fonts an app may already load. The DGA page says how to load them. |
| Markdown rendering of the assistant's text | A separate feature with its own security review (text is never HTML today). |
| The devtools panel's UI | Its own package and its own stylesheet. |
| A release | The change ends in a pull request with a changeset; `pnpm release` is run by the maintainer. |

## Capabilities

### New Capabilities

- `chat-ui-primitives`: what an app can rely on about how the chat's UI is delivered: nothing extra to install,
  one stylesheet that needs no build step on the app's side and loses to no cascade layer, controls with native
  semantics, and a replaced part that receives the built-in part's state and handlers.
- `chat-theme-presets`: ready-made themes shipped as their own entries and built on one another, starting with the
  DGA theme: what a preset sets, how it is extended, and how it behaves in light, dark and a forced scheme.

### Modified Capabilities

- `chat-customization`: R-CHAT-3 gains state values (hover, pressed, selected, disabled, focus, error) as
  documented variables; R-CHAT-5 gains the newly replaceable parts; R-CHAT-7 says part names hold while the
  structure inside a part may change; a forced color scheme wins for every kind of theme; the model's thoughts
  are shown by default.
- `chat-ui-catalog`: R-UI-11 extends keyboard and announcement behaviour to the rebuilt controls (grouped choices
  as one tab stop, errors linked to their fields).

## Baseline and release

Baseline is `main` at `fd2a664` (v0.7.1). The work lands on `feat/chat-ui-shadcn-aria` as one pull request with a
minor changeset for `@webmcp-agents/chat` (the fixed group moves together). No package is published by this change.

## Impact

- `packages/chat`: every file in `src/components/` and `src/ui/components/`; new `src/primitives/`, `src/hooks/`,
  `src/styles/`, `src/themes/`; `src/customize/{types,tokens,theme,parts,context}`; `tsdown.config.ts`,
  `package.json` (`exports`, build script, devDependencies), `scripts/check-build.mjs`; `src/chat.css` is replaced
  by the compiled file.
- Build-time dependencies of `packages/chat` only: `react-aria-components`, `tailwindcss`, `@tailwindcss/node`,
  `class-variance-authority`. None is a runtime dependency or a peer of the published package.
- `packages/chat/test`: tests that select by `wa-chat__*` class or by element order (about 99 class references,
  `v060-compat` part order) are updated; the part-name set does not change.
- `packages/testing`: no API change; `renderChat().part()` keeps working because part names hold.
- `apps/docs/scripts/generate-partials.mjs` reads the token source file; `docs/more/chat-theming.mdx`, a new DGA
  page, `docs/reference/chat/*`.
- `examples/*/e2e`: selectors that depend on the old nesting are updated; role and label queries are unchanged.
- `knip.json`, `konsistent.json`, `biome.json`: the new entry, the component/hook pairing rule, the hooks-only rule.
- Bundle size of `@webmcp-agents/chat` grows by the inlined primitives; a budget is set at the measured size.
