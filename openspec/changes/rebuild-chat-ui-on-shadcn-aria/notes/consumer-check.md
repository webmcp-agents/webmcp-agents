# Consumer check (task 8.5)

Result: passes after one fix. The first run failed, and the fix is in this change.

## How it was run

- Packed `@webmcp-agents/chat` and `@webmcp-agents/core` from the workspace with `pnpm pack`. Both are 0.7.1 at
  this point; the changeset raises chat's version at release.
- Made a scratch app outside the repo with npm, not the workspace. Its only dependencies are `react` and `react-dom`
  19.3.1, the chat tarball, and `vite` 8.3.6.
- An npm `overrides` entry points `@webmcp-agents/core` at the packed tarball, so the chat runs against the core of
  this branch.
- `main.jsx` imports `AgentChat` and `@webmcp-agents/chat/chat.css`, and renders the chat with an inline echo
  adapter. There is no Tailwind, no PostCSS config and no plugin.
- Built it with `vite build`, served `dist/` from a local static server, and drove it in Playwright's Chromium: type
  "Hi", press Enter, wait for the reply in the conversation log, take a screenshot.

## Findings

- After `npm install`, `node_modules` holds no `tailwindcss`, `react-aria*`, `react-stately`, `class-variance-authority`,
  `clsx` or `tailwind-merge`. The primitives' libraries are inlined into `dist` (R-PRIM-1). No peer warning.
- First run: the build succeeded, but the page threw on load and rendered nothing. The error was
  `Calling require for "react" in an environment that doesn't expose the require function`. Cause: React Aria's
  `landmark/useLandmark` imports `use-sync-external-store/shim/index.js`, a CommonJS module that calls
  `require("react")`. Inlined into ESM with React external, Rolldown wraps that call in a `__require` that throws when
  the bundler supplies no `require`. Vite does not supply one; webpack does, which is why the Next.js example never
  showed it, and the other examples run from source.
- Fix: `tsdown.config.ts` resolves `use-sync-external-store/shim` to a virtual module,
  `export { useSyncExternalStore } from "react"`. React 18 and later are the only versions the peer range allows, and
  they export it.
- Guard: `scripts/check-build.mjs` (run by `check-exports`) now fails when any chunk a browser entry loads calls
  `__require(`. The browser entries are index, ui, agent, the locales and the themes.
- Second run: no page errors and no console errors. The reply renders in the log. The panel is styled from
  `chat.css` alone: fixed, docked right, tokens applied. Screenshot: `verification/after/consumer-check.png`.
- The scratch app's bundle is 652 KB, 206 KB gzipped. That covers React, `ai`, `zod`, core and the chat. Its CSS is
  80 KB, 11.5 KB gzipped (R-PRIM-2: one stylesheet, no build step).
