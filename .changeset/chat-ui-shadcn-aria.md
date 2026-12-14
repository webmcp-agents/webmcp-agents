---
"@webmcp-agents/chat": minor
---

The chat is rebuilt on shadcn components over React Aria, kept inside the package and bundled with it. An app installs nothing new: no React Aria, no Tailwind and no icon set. `@webmcp-agents/chat/chat.css` keeps its path, is compiled at build time, stays unlayered, and every value still resolves to a `--wa-chat-*` variable.

The model's thoughts show by default as a collapsed row ("Thinking…", then "Thought for 5s"). The cloud adapter now streams them: `AgentStreamPart` gains two optional parts, `reasoning-start` and `reasoning-delta`, and `reasoning` an optional `id` that ties the finished, signed thought to them. A custom adapter that yields only the finished `reasoning` keeps working, and what is stored and sent back is unchanged. Tool calls and sub-agent runs use the same row shape. A parked confirmation stays open with Confirm and Decline. The eight `ui` catalog components use the same fields, radio and checkbox groups, table and alert.

New theme keys cover hover, pressed, selected and disabled for each button variant, input borders (hover, focus, error, read-only, the focus underline), links and control sizes. Their defaults reproduce the previous look.

`colorScheme` now wins over the OS and over any ancestor. `extendChatTheme` builds a theme on another one. The first preset is DGA: `import { dga } from "@webmcp-agents/chat/themes/dga"`, then `theme={dga()}`. It is its own entry, so an app that does not import it does not ship it.

The adapter switcher, the working indicator, the jump-to-latest button, the resize handle, the quote list and a tool's result can now be replaced through `components`. A new `overlays` part holds popovers and tooltips. The live UX review's fixes are included: touch targets, hover only on hover devices, focus order, pressed and busy states, announcements, high-contrast modes, "Stopped" on a reply cut short with Stop, "New messages" on the jump button, and "Not now" on a voice download offer.

The thread is spaced in three steps: tool and thought rows of one reply sit together, the reply close to them, and a new turn further apart. The restore button sits beside your message instead of over its bottom edge, so the bubble's padding is even (its confirm question opens on a line under the bubble). The read-aloud button is tucked under its reply, a finished tool row drops its "Done" label (the tick says it), and a bubble's padding now follows the theme's `space.padBubble`. A disabled voice or dictation button says why in its tooltip (`hint` on the `VoiceControl` and `MicButton` slots).

Editor suggestions: `createChatHandler`, `createSpeechHandler` and `createTranscriptionHandler` now suggest model ids for `model` (the option is typed `ModelId | LanguageModelInstance` and its speech and transcription twins; a union with the AI SDK's own model types switched the suggestions off). `listModels` suggests `"groq"` and `"humain"`, and `locale` suggests `"en"`, `"ar"` and `"es"` (`ChatLocale`). Every string and every provider model is still accepted.

`catalog` from `/ui` has each built-in component under its name (`catalog.askChoice`) and keeps each one's own type, and `createChatCatalog` keeps the types of the list it is given. `ui` also takes an object of components by name (`ui={{ askChoice, showCard, showSeatMap }}`, `ui={{ ...catalog, showSeatMap }}`; types `ChatCatalogMap`, `ChatCatalogInput`), where the editor suggests the built-in names.

Nothing is breaking: every prop, type, entry point, `data-wa-part` name, role, accessible name, message key and `--wa-chat-*` variable keeps working. The nesting and order of elements inside a tool card, the composer and a message have changed. An app that selects by element order there should select by part name (`[data-wa-part="…"]`) instead.
