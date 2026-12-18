# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

`web-agents` is a pnpm + Turborepo monorepo of `@webmcp-agents/*` packages for [WebMCP](https://developer.chrome.com/docs/ai/webmcp)
pages (`document.modelContext`). The core idea: make an agent's tool calls **visible** to the person using the page
(ghost cursor, field replay, a parked "confirm" state) without the tools knowing the visual layer exists, and never
compete with the user (the cursor yields the moment they interact). Roadmap and per-phase implementation plans live in
`.agents/plans/` (`00-web-agents-roadmap.md` is the source of truth for package names, public contracts and versions).

---

## Tech Stack

| Technology | Purpose |
|---|---|
| TypeScript ~6.0 (not 7: tooling) | everything, `strict`, `verbatimModuleSyntax` |
| pnpm 11 workspaces + Turborepo 2 | monorepo, task graph (`build`, `dev`, `typecheck`, `test`) |
| tsdown | library builds (`dist/*.js` + `.d.ts`, ESM only), runs publint |
| Vite 8 + React 19 | apps (`apps/*`); packages declare React as a peer when they need it |
| Vitest 5 (node + browser mode via Playwright/Chromium) | tests |
| Biome 2 | lint + format (Markdown excluded) |
| Blume 2 (Astro) | docs site (`apps/docs`), renders `docs/` |

---

## Commands

```bash
pnpm install
pnpm dev                                   # every app with HMR into package source: playground :5173, ecommerce :5174, flights :5175,
                                           # nextjs :5176, the website (landing + docs) :4321
pnpm check                                 # biome ci + konsistent + knip + typecheck + test + build + size (what CI runs)
pnpm konsistent                            # structural conventions (konsistent.json); `pnpm exec konsistent validate` checks the config
pnpm knip                                  # unused files, exports and dependencies (knip.json)
pnpm --filter @webmcp-agents/core size        # core bundle budget (min+gz): visuals-only ≤ 10.55 KB, whole package ≤ 18.95 KB,
                                           # the /redact entry ≤ 2.9 KB (the polyfill chunk, loaded on demand, is reported, not counted)
pnpm --filter @webmcp-agents/client size      # client budgets: /chat ≤ 153.5 KB, /ui on top of it ≤ 41.5 KB, /telemetry's observeAgents ≤ 3 KB
pnpm typecheck | pnpm test | pnpm build    # via turbo
pnpm lint / pnpm format                    # biome
pnpm turbo run check-exports               # publint + are-the-types-wrong on every package (CI runs it)
pnpm changeset                             # describe a change to a published package
pnpm release [patch|minor|major]           # local release (scripts/release.mjs): bump + gate + npm publish + tags + main via an
                                           # auto-merged release/v<version> PR (main takes PRs only); no CI job publishes.
                                           # --dry-run, release:version / :publish / :push / :snapshot / :status
pnpm e2e                                   # Playwright e2e of examples/ecommerce, examples/flights and examples/nextjs (not part of pnpm check)
pnpm registry:build                        # shadcn build → apps/docs/public/r/*.json (the docs build runs it; pnpm check adds registry:typecheck + registry:test)
pnpm capture                               # docs/media/**: stills + clips of the four apps via Playwright's Chromium + ffmpeg (not in pnpm check)
pnpm --filter @webmcp-agents/core test        # one package
pnpm --filter @webmcp-agents/docs dev         # the website on :4321 (landing at /, docs under /docs; also started by pnpm dev);
                                           # `test` = blume validate (links), `typecheck` = tsc over the landing's components
pnpm --filter @webmcp-agents/core exec vitest run --project core:unit      # node tests only
pnpm --filter @webmcp-agents/core exec vitest run --project core:browser   # Chromium tests only
pnpm --filter @webmcp-agents/client exec vitest run --project client:node  # the client's Node tests (client:browser, :voice, …)
pnpm exec playwright install chromium      # once, for browser-mode tests
```

---

## Project Structure

```
examples/               the example apps, all on shadcn/ui from examples/ui. Each keeps everything agent-side in webmcp-agents/
                        (src/webmcp-agents in Vite apps, webmcp-agents/ in Next.js): agents.ts (defineWebAgent), tools/ (one
                        defineWebTool per file + index.ts, the catalog, whose header maps where every tool lives), components/
                        (components that own a tool's state and call useWebTool inline: forms, search). A defined tool that is
                        on only while a component is open is not in the catalog: the component calls useWebTool(tool, { enabled }).
                        Docs are the source of truth for the examples: change the code to match them.
examples/ui/            @webmcp-agents/examples-ui (private, source only): the shadcn/ui components (base-nova, Base UI, lucide,
                        Tailwind v4) every example imports as @webmcp-agents/examples-ui/components/<name>, and styles.css (an
                        app's CSS imports it + `@source "../"`). Components import each other relatively; `shadcn add` from
                        examples/ui writes `@/` imports that must be made relative.
examples/playground/    demo storefront; every action is a WebMCP tool (useWebTool + React Hook Form, an app-wide catalog with `match`,
                        one declarative form as the alternative); voice mode on device (createCascadeVoice, Whisper + Supertonic);
                        skills/shipping (a skill with no agent defined)
examples/ecommerce/     "Field Store" example (React Router 7): an app-wide catalog, component tools (the cart drawer's exist only
                        while it is open), confirm-gated checkout; data/ (mock JSON + pure queries), store/ (module stores: cart,
                        ui, cart-rules, chat-locale), lib/navigate.ts (the router's navigate for module tools), lib/chat-theme.ts (the themed
                        chat), the footer's Arabic toggle (RTL chat), a `sensitive` card number on checkout, e2e/ (Playwright);
                        checkout confirms in the chat too, the `ui` catalog (`ask_choice` for sizes) and `textSelection`;
                        hosted dictation, read-aloud and realtime voice mode from the server's manifest (`voice` over
                        /api/agents/{transcribe,speech,realtime}, no engine in the page); api/agents/[...path].ts is the one agent server
                        (createWebMCPAgentServer: limits, Turnstile `session.challenge`, server/check-stock.ts, a server tool
                        with `display`), served in dev by `webMCPAgents({ entry })`; skills/returns-policy (`includeFiles` in vercel.json)
examples/flights/       "Skyline" example: search in the URL, results tools with `match` on the results route, forms on React Hook
                        Form (traveler details on TanStack Form), confirm-gated booking; dictation (createBrowserTranscriber)
                        and read-aloud (createLocalSpeaker) in src/webmcp-agents/voice.ts; skills/baggage-allowance
examples/nextjs/        "Field Store on Next.js" (App Router, port 5176): Server Components render pages, client components hold
                        the tools, the chat is the registry's agent-chat block, the server's `onSecret` taints the keys. tsconfig maps
                        `@/components/ui/*` to examples/ui for the registry blocks. Consumes the packages' dist (predev builds
                        them); app/layout.tsx imports @webmcp-agents/core/cursor.css. lib/observability.ts (the server's `telemetry` option, off without OTEL_*)
                        feeds the agent server, app/api/agents/[[...path]]/route.ts (chat, voice, the relay); <ObserveAgents> sits in app/providers.tsx.
                        skills/ (skillsFrom, traced into the function by `outputFileTracingIncludes`); voice in the block chat:
                        dictation and realtime voice from the server's manifest, over /api/agents/{transcribe,realtime}.
apps/docs/              @webmcp-agents/docs (private, port 4321): the one website, a Blume site. The docs are ../../docs, mounted
                        under /docs (`basePath`; edit content in docs/). The home page is the landing: pages/index.astro (its own
                        document, not Blume's PageLayout) hydrates components/landing/landing.tsx as one React island, styled by
                        landing.css (a second Tailwind entry: shadcn tokens). Sections are OpenDesigns blocks
                        (components/opendesigns/**, installed from the user's hub with `shadcn add @opendesigns/<block>`; the hub
                        needs OPENDESIGNS_TOKEN in the env, see components.json) over components/ui (shadcn, React Aria).
                        pages/demos.astro (/demos) hydrates components/landing/demos.tsx the same way: the recorded clips
                        (demos-data.ts) in browser frames; pages/docs/demos.astro redirects the docs header's Demos link.
                        Business and UI apart, like the examples: webmcp-agents/tools/<id>.ts (one defineWebTool from core per
                        file; index.ts: the homeTools/demosTools catalogs + a map of every tool), webmcp-agents/hooks/ (hooks
                        that call tools: use-agent-layer (ready + onReady + use-intro, the first-visit show_tools call),
                        use-tools-ready (invokeWhenReady), use-try-it (the hero's chips), use-linked-demo (/demos#<id> replays
                        it)); hooks/use-*.ts (docs search, copy buttons, FAQ open question, theme toggle, typed word); lib/
                        (React-free: docs-search store + Blume search client, clipboard, faq event, demo-frame lookup/replay,
                        outline, tools-row, when-idle, call-code). components/landing/*.tsx only take props and call hooks
                        (agent-layer.tsx: the provider, which brings the devtools in dev; landing.tsx / demos.tsx pass it
                        the catalog, the one wiring point); *-data.ts there is plain data. Consumes the packages' dist (predev builds them). scripts/record-demo.sh <demo>
                        re-records public/demo (agent-browser); theme.css gives the docs the landing's dark palette;
                        public/r/ is the built shadcn registry (gitignored; `build` runs `registry` first, so every host serves it)
registry/               the @webmcp-agents shadcn registry: registry.json + default/<item>/<item>.tsx (agent-chat, agent-tool,
                        agent-subagent, agent-reasoning, agent-model-selector, agent-ui (the catalog on examples/ui primitives),
                        and the voice blocks ported from ElevenLabs UI (MIT notice + upstream commit in each file): agent-voice-button,
                        agent-live-waveform, agent-waveform, agent-bar-visualizer, agent-mic-selector, agent-speech-input (on
                        useDictation), agent-conversation-bar (on useVoiceMode)); copies live in examples/nextjs/components/web-agents
                        and must stay identical (registry/test checks it). The registry has no browser project: block tests are
                        Node tests (SSR markup + the functions a block exports), with aliases in registry/vitest.config.ts
packages/core/          @webmcp-agents/core (below client and server; imports neither): visuals (cursor.ts, motion.ts, visuals.ts),
                        events.ts, user-yield.ts, webmcp.ts (global WebMCP types), cursor.css (shipped as @webmcp-agents/core/cursor.css;
                        cursor-native.css, optional, holds Chrome's native-pseudo-class rules),
                        web-tool.ts (defineWebTool, tool.invoke, a call's Stage), locate.ts (controls by role + name, a parameter's
                        field), write.ts (writing a native control), web-agents.ts (createWebAgents, URL tracking, `match`,
                        inspectTools and currentAgentVisuals for the devtools; loads the polyfill), registry.ts, confirm.ts, deferred.ts (deferred
                        release + call tracking), model-context.ts (loadWebMCPPolyfill, whenModelContext, the queue a tool
                        registered before document.modelContext waits in), polyfill/ (the document.modelContext polyfill +
                        declarative forms, its own chunk; exported as @webmcp-agents/core/polyfill and /polyfill/auto)
                        redact/ (@webmcp-agents/core/redact, its own entry: createRedactor, getRedactor/configureRedaction
                        on a globalThis slot (slot.ts), mask, isSensitiveControl (the only part visuals imports),
                        toolSensitivity; the main entry never imports the redactor (size budget)), agent-server/ (the browser's
                        side of the agent server: manifest, session, routes).
                        agent/ (/agent: defineWebAgent (instructions, tool subsets, sub-agents; isomorphic), model-ids.ts
                        (type-only ModelId/KnownModelId and the per-feature ids), quote-format.ts (the `<quote>` blocks),
                        language.ts; `agent.invoke` runs the client's loop through a globalThis slot the client fills:
                        client/src/chat/session/agent-runner.ts).
                        internal/ (/internal: what client and server share, not an app API: the chat's wire protocol (types.ts:
                        AgentAdapter and the voice-free protocol types; wire.ts: AI SDK UI message stream; shared.ts; errors.ts:
                        ChatErrorCode), run-types.ts, telemetry/ (semconv, types, util: VERSION read from package.json)).
                        testing/ (the Vitest kit every package's tests use: /testing (test with fixtures in test.ts, callTool,
                        mockTool, page helpers in helpers/, fake-user.ts: the `user` fixture), /testing/matchers (expect.extend
                        + typed `Matchers`; one matcher per file in matchers/), /testing/setup (polyfill, reduced motion, ids,
                        cleanup; guard.ts fails a test that leaves a call running or a tool registered), /testing/vitest
                        (webAgentsProject), /testing/playwright, /testing/telemetry (memoryExporter), /testing/internal (the
                        parts client/testing and server/testing build on: script steps, ids, peers, run records, the guard))
packages/client/        @webmcp-agents/client (browser; depends on core, never imports server): one entry per feature.
                        `.` (src/index.ts, headless: onAgentRun, the session reducer, the protocol and voice types),
                        `/react` (src/react: <WebAgentsProvider> (a wrapper over createWebAgents; installs the devtools in
                        development, `devtools` prop), useWebTool({…}) → { invoke }, useToolAnswer, JSX attr types),
                        `/chat` (src/chat: <AgentChat> (components/: markup only, each consumes a hooks/use-<name>.ts that
                        holds its state, effects and session calls; Biome's noRestrictedImports enforces it), primitives/
                        (shadcn's React Aria components, vendored and edited: `wa:` classes on tokens; react-aria-components,
                        cva, tailwind-merge are devDependencies inlined into dist), styles/ (tokens.css: every --wa-chat-*
                        default; layout.css: the shell; chat.tailwind.css: the `wa` prefix and theme; chat.css generated,
                        gitignored), customize/ (parts, messages, theme types), locales/ (ar, es: exported from /chat),
                        adapter/server.ts (createServerChatAdapter: the model ↔ tool loop), session/ (run-agent.ts: the one
                        model ↔ tool run behind useAgentChat, useWebAgent and agent.invoke; reducer; nested delegate runs;
                        chat-tools.ts (chat-answered tools: a call waits in `awaiting-answer` until the chat answers),
                        chat-ui.ts (the `ui` catalog as chat tools), confirm-controls.ts, voice-bridge.ts), voice-types.ts (the
                        voice contracts: Transcriber, Speaker, VoiceEngine), selection/ (text selection: watcher, capture,
                        place, highlight `::highlight(wa-quote)`, useTextSelection), voice/ (useDictation, read-aloud/
                        useReadAloud, voice-mode/ useVoiceMode, consent and download state)), `/ui` (src/chat/ui:
                        defineChatComponent, createChatCatalog, the eight ask_*/show_* components; never reached from
                        dist/chat.js, scripts/check-build.mjs fails if a catalog id lands there), `/themes/dga`, `/chat.css`
                        (scripts/build-css.mjs: Tailwind compile → dist/chat.css),
                        `/voice` (src/voice: audio/ capture, 16 kHz resampler, worklet, playback, queue; vad/ energy + Silero
                        over an injected kit; browser/ SpeechRecognition transcriber; server/transcriber and server/speaker;
                        cascade/ (createCascadeVoice)), `/voice/local` (local/transcriber Whisper/Moonshine/Voxtral and
                        local/speaker Supertonic 3, each in a `*.worker.ts`), `/voice/realtime` (realtime/ on the AI SDK's
                        experimental realtime session, bridge/ the page-tool bridge),
                        `/local` (src/local: createLocalLLM, loop.ts, tool-call-parser.ts, tools.ts, providers/transformers
                        (local-llm.worker.ts, exported as /local/worker), providers/prompt-api),
                        `/tools` (src/tools: one factory per common tool, each a defineWebTool tool, no framework),
                        `/telemetry` (src/telemetry: observeAgents, <ObserveAgents>, consoleExporter, custom spans; browser/
                        engine, exporters, a bridge chunk to a page's own provider; optional peer `@opentelemetry/api`),
                        `/telemetry/semconv`, `/devtools` (src/devtools: store.ts, schema-form/, ui/ (React panel in a shadow
                        root), vanilla.tsx (installWebAgentsDevtools), react.tsx (useDevtoolsStore, the TanStack plugin),
                        event-client.ts, inspect.ts; window.agent.invoke (run is an alias); the cursor comes from core's
                        currentAgentVisuals()), `/testing` (src/testing: core's `test` plus the `runs` and `spans` fixtures,
                        mockAdapter, renderChat, recordRuns, mockTranscriber, mockSpeaker, mockVoice).
                        Workers are `src/**/<name>.worker.ts` (basenames unique), each built as dist/<name>.worker.js.
                        scripts/size.mjs (chat budgets) and scripts/size-telemetry.mjs (the telemetry entry's budget)
packages/server/        @webmcp-agents/server (Node 22+, Bun, Deno, edge, `vite dev`; depends on core, never imports client):
                        `.` (createWebMCPAgentServer over the internal chat core on an AI SDK ToolLoopAgent: web-agent.ts;
                        models.ts resolves "<provider>/<model>" ids: PROVIDERS, one ProviderSpec per host (anthropic, openai,
                        google, deepseek, xai, mistral, openrouter, humain, groq), maskProviderKeys, listModels and the
                        internal checkModel (the groq and humain model lists); model-error.ts words a provider's failure;
                        skills/ (skillsFrom, defineSkill, remoteSkill(s), the load_skill/read_skill_file server tools),
                        quotes.ts, the voice handlers transcription-handler.ts, speech-handler.ts, realtime-handler.ts (mints a
                        provider credential; the session runs in the browser); observability/ (the layer behind the
                        `telemetry` option, internal: config (OTEL_* env), runtime, pipeline, relay)), `/vite` (webMCPAgents), `/testing`
                        (mockModel, chatRequest, readChatStream, withSession, skills helpers, mockChatServer,
                        mockSpeechServer). The only package that may import a provider SDK (`@ai-sdk/*`, `@openrouter/*`)
capture/                the docs media harness: playwright.config.ts (webServer for the four apps; stills, mobile, clips
                        projects), *.capture.ts, encode.mjs (ffmpeg → docs/media, budgets: clips ≤ 1.5 MB, hero.gif ≤ 3 MB)
brand/                  the brand's source files (README.md: the mark "W A ▸", colours, rules, and which site file is made from
                        which): mark and logo SVGs, icon.svg (favicons), avatar.svg (app icons), og.svg and the GitHub pictures.
                        The site's copies are apps/docs/public/logo.svg, the favicon set, public/metadata/og.png, and the two
                        path constants in apps/docs/components/ui/opendesigns-logo.tsx: change them together
docs/observability/     the telemetry docs and its only API pages: overview, installation/ (one six-step page per backend, like Get
                        started's one per framework; the backend picked there carries to every later page), then the APIs one numbered
                        page each (option tables generated from the telemetry types in packages/client and packages/server), privacy, collector. Each backend fact is
                        read from the vendor's docs with the source linked; code in docs/_examples/observability/, whose
                        `vendors/*.d.ts` are type stand-ins for the vendor packages, mapped in the tsconfig `paths` AND in `knip.json`.
                        docs/observability/apis/ holds only a README linking to these pages (old reference URLs redirect)
docs/testing/           the ten testing pages (snippets are files in docs/_examples/testing/ that run in `pnpm check`)
docs/more/chat-theming.mdx, chat-localization.mdx   theming (the token table is generated from chat.css) and localization
apps/docs/scripts/generate-partials.mjs   writes docs/_partials/chat-tokens.mdx (from packages/client src/chat/styles/tokens.css) and testing-reference.mdx
                        (from docs/reference/core/*.md); run it after changing chat.css; `--check` runs in the docs app's `test`
docs/                   the docs site's content (apps/docs renders it), ordered by framework and by step (docs/README.md
                        "How these docs are written"): (get-started)/ (index.mdx, installation/ with one page per framework),
                        build/ (the eleven-page path), concepts/, server/ (the agent server: overview, framework recipes, existing
                        backend + Vite proxy, access, server tools; code in _examples/server, framework stand-ins in its vendors/),
                        security/ (locking the agent server: sessions, tool allowlist, Turnstile, limits, remote skills),
                        more/ (incl. deploy.md), examples/, reference/<package>/<api>.md
                        (one file per public API, one template); _examples/ holds the code the pages show as real files that
                        type-check (`@webmcp-agents/docs-examples`), pulled in with <include>; framework-specific code sits in
                        <View> blocks titled Vite, Next.js, TanStack Start, Astro. Update reference/ with the API, and the
                        Build/concept page a change affects. Each folder has a meta.ts (sidebar title + page order); reference
                        READMEs set `slug: reference/<pkg>`. apps/docs/scripts/check-docs.mjs enforces the conventions.
.agents/plans/          roadmap + phase plans (execute with /execute <plan>)
tsconfig.base.json      shared compiler options (incl. customConditions)
```

---

## Architecture

- **Tools are pure.** Tools (`examples/*/src/webmcp-agents`) never import visuals. A tool is `execute` plus an optional
  `target`: nothing is added to the JSX for the cursor. The control is found by role and accessible name (the tool's `title`,
  or its id read as words; `locate` in core), or by an explicit `target`; each parameter is typed into the field with that
  `name` or label. `toolname="<id>"` markers still work as a fallback, and declarative forms are made of them.
- **The visual layer is event-driven.** `installAgentVisuals()` (packages/core/src/visuals.ts) listens to `input`
  (capture), `submit` with `agentInvoked` (capture), `toolactivated`/`toolcancel` (on `document.modelContext`, or
  `window` before Chrome 156) and trusted user input. In `sync` mode it holds agent fills/submits and wraps
  `registerTool` so the page reacts at the cursor's click. Native Chrome and the polyfill fire events in different
  orders; runs start on whichever signal arrives first.
- **Lifecycle.** Installs are ref-counted; `destroy()` on the last handle removes all DOM, listeners, timers and restores
  `registerTool`. A detached `GhostCursor` never rebuilds DOM and fast-forwards (behaves like "yielded").
- **Events.** `onAgentEvent` delivers `start | fill | park | result | error | cancel | yield | resume`; the `log` option
  gets the same payloads. Devtools and the chat widget (later phases) build on this, not on internals.
- **Never unregister a tool synchronously from UI code.** Chrome cancels a call whose tool changes; React remounts on
  purpose. Release through `deferRelease` + a `CallTracker` (the registry and `useWebTool` do), so StrictMode and route
  swaps cause no `toolchange` churn and in-flight calls finish first.
- **Only the person confirms.** A `requireConfirmation` call parks until a trusted click on the page control, or on
  the chat's Confirm / Decline: an element with `data-web-agents-confirm` / `data-web-agents-decline` (`CONFIRM_ATTR`,
  `DECLINE_ATTR`) whose value is the waiting tool, inside `[data-web-agents-ui]`. Core listens for that itself; no
  exported function confirms a call, and a scripted click, a spoken "yes" or a marker outside library UI never does.
  The gate's `park` event carries `confirm: true` (the chat offers its buttons only then).
- **Only core (which holds the polyfill), devtools and chat touch `document.modelContext`.** WebMCP is an origin-trial
  API whose shapes move; keep feature detection in those packages. UI that reads the tools and may start before the
  polyfill (devtools, chat) binds through `whenModelContext`, never by reading `document.modelContext` once.
- **The provider loads the polyfill; nothing waits for it but the tools.** `createWebAgents` (so `<WebAgentsProvider>`)
  `polyfill: "auto"` (default) loads `src/polyfill` by literal dynamic `import()` where `document.modelContext` is
  missing, in production too; `false` never loads it. While it loads, `registerWebTool` queues registrations (in order;
  an unregister before then cancels) and createWebAgents installs the cursor before any of them register (the cursor
  binds to `document.modelContext` when it installs). Apps render on first paint: no "ready" gate, no polyfill import.
- **The provider loads the devtools in development.** Inside the client, react → devtools → core (devtools never imports
  react). `<WebAgentsProvider devtools>` (default on) imports the devtools (`src/devtools`) inside
  `if (process.env.NODE_ENV === "development")` and installs it with its own `agents.visuals`; one panel per page,
  ref-counted, released with `deferRelease`. `createWebAgents` cannot (core is below devtools): a no-framework page
  calls `installWebAgentsDevtools()` itself. Apps have no devtools code; `devtools={false}` + TanStack's
  `webAgentsDevtoolsPlugin()` places it by hand (the playground's `?tanstack`).

---

## Code Patterns

### Naming & files
- kebab-case files, camelCase functions, PascalCase types/classes, `XxxOptions` for option bags.
- TSDoc `/** … */` on every export and every option (explain *why*, and defaults).
- Section banners inside long functions: `// ---------- n. title ----------`.
- Short "why" comments; don't narrate what the code does.

### Packages
- `exports` use the custom condition `"@webmcp-agents/source": "./src/….ts"` first, then `types`/`import` → `dist`.
  Apps set `resolve.conditions: ["@webmcp-agents/source", ...defaultClientConditions]`; `tsconfig.base.json` sets
  `customConditions`. So dev and typecheck use source; never import from another package's `src/` by path
  (core's own tests import its polyfill by relative path; other packages' tests import `@webmcp-agents/core/polyfill`).
- Packages that need WebMCP types import them by name from `@webmcp-agents/core` (`import type { ModelContext } …`), which
  also pulls the global declarations into their emitted `.d.ts`.
- No DOM access at import time (SSR-safe); `typeof document === "undefined"` → no-op.
- Library UIs (devtools, chat) put `data-web-agents-ui` (`UI_HOST_ATTR`) on their host so input there never yields the cursor.

### Visuals / motion
- Transforms and opacity only; one rAF loop; springs and minimum-jerk timing live in `motion.ts`.
- Every animation has a reduced-motion path (`reduced()`, `wait()` collapse to 0).
- Write fields like a user: native value setter + `input`/`change` events (React sees them).
- Only `isTrusted` input may count as the user.

### Tool descriptions
- Every tool (imperative `description`, declarative `tooldescription`) says: what it does and answers, when to use
  it, what it needs first (another tool, or the page it lives on), and what comes next. Parameters say where a value
  comes from, with an example. See `packages/client/README.md` "Writing tool descriptions".

### Errors
- A tool's failure is a readable result for the agent and the same text on the page, with an error code:
  `"Error [code]: …"` + `structuredContent.error` (`toolError`, `WebToolError`; codes in packages/core/src/result.ts).
  A tool waiting on the person calls `waitingForUser` so the agent's 30 s tool timeout doesn't fire.
- Event listeners must never break a tool run (`emit` catches and logs).

---

## Testing

- `*.test.ts`: Node environment, pure logic (motion, events, SSR import).
- `*.browser.test.ts`: real Chromium via Vitest browser mode; use `userEvent` from `vitest/browser` for **trusted**
  input (required for yield tests); targets must sit inside the ~414 px-wide test viewport.
- Every package's tests use the testing kit (no private helpers): `@webmcp-agents/core/testing` (`test` with fixtures
  `tools`, `events`, `user`, `mount`, `redactor`), `@webmcp-agents/client/testing` (that `test` plus `runs` and `spans`,
  `mockAdapter`, `renderChat`, voice mocks) and `@webmcp-agents/server/testing` (`mockModel`, `mockChatServer`). A package's
  own tests import its own kit by relative path (`../../src/testing`); the matchers (`toBeToolResult`, `toHaveParked`, `toHaveCalledTools`,
  `toContainSensitive`…), `fixture`, `toolForm`, `echoForm`, `uniqueName`, `recordEvents`, `until`, and
  `mockAdapter` / `mockModel` for agents and the endpoint. Configs list `webAgentsProject("unit" | "browser", …)`.
- The browser setup (`@webmcp-agents/core/testing/setup`) installs the polyfill, reduces motion (core keeps it: `motion:
  "full"`), resets ids, and after each test removes fixtures and React roots, then **fails the test** if a call it
  started is still running or a tool it registered is still registered. Unregister what a test registers (abort its
  signal, `unregisterTool`, or `tools.mock`). Visuals a test installs itself are its own to `destroy()`.
- A test of a page *without* `document.modelContext` (the provider loading the polyfill, `polyfill: false`, a stand-in
  "native" modelContext) runs in its own project whose only setup is `@webmcp-agents/core/testing/matchers`
  (`*:no-webmcp` projects: core's `web-agents.polyfill` / `.native`, the client's `devtools/store.late` and
  `react/provider.polyfill`). Each browser test file gets a fresh page.
- Example apps: `examples/*/e2e/*.spec.ts` (Playwright, desktop + Pixel 7, reduced motion so the cursor snaps) drive
  tools through `window.agent` with `@webmcp-agents/core/testing/playwright` (`openApp`, `runTool`, `listTools`); a confirm
  gate is asserted with `parkedOn` (`.agent-cursor.is-waiting` + `data-agent-active` on the control), then a real click
  on the page control or on the chat's Confirm (`user.confirmInChat(tool)` in Vitest).
  Apps typecheck twice: `tsconfig.json` (src, `vite/client`) and `tsconfig.node.json` (configs + e2e).
- `docs/_examples/testing/` runs (`pnpm --filter @webmcp-agents/docs-examples test`, after `^build`): the testing docs'
  snippets are those files, so a stale one fails `pnpm check`.

---

## Validation

Before finishing any change: `pnpm check`. For visual changes also run the playground and drive a tool
(`agent.invoke("add_to_cart_mug-01", { qty: 3 })` in DevTools, or the agent-browser skill), including scrolling or clicking
mid-run (the cursor must vanish and the tool still complete).

---

## Gotchas

- Releases: never `pnpm publish` / `changeset publish` (pnpm turns npm's 2FA challenge into `E404 Not Found - PUT`, even
  with `--otp`), and never a direct push to `main` ("Protect main" requires a PR; `--tags` doesn't get a branch past it).
  `scripts/release.mjs` packs with pnpm, publishes with npm, and lands `main` through an auto-merged release PR.
- Install with pnpm only. `bun install`/`bun add` ignore `pnpm-workspace.yaml` (overrides, allowBuilds), fill
  `node_modules/.bun` and write a `bun.lock` that then wins lockfile detection (shadcn, ni) over `pnpm-lock.yaml`;
  Vite's dep scan then crawls packages' own tests ("@testing-library/react … could not be resolved"). `bunfig.toml`
  points bun at a registry that does not exist so its installs fail before writing anything; `bun dev` / `bun run` still
  work. If `node_modules/.bun` or a `bun.lock` ever appears: delete them and every `node_modules`, then `pnpm install`.
- Chrome cancels a call whose tool definition changes mid-flight. A `useWebTool` tool is kept registered until its call is
  answered, so a tool that disables itself (`clear_cart` emptying the cart) still answers; only a declarative form that
  hides itself after its own action needs `useToolAnswer` to stay rendered (the playground's `apply_promo`).
- The agent-browser CLI's Chrome draws no frames on this machine (rAF never fires, screenshots time out, `record start`
  hangs), which freezes the cursor and every gated tool. Launch it with software compositing:
  `agent-browser --args "--disable-gpu,--disable-gpu-vsync,--disable-frame-rate-limit,--disable-backgrounding-occluded-windows,--disable-renderer-backgrounding,--disable-background-timer-throttling" open <url>`
  (`apps/docs/scripts/record-demo.sh`), or drive the app with Playwright's Chromium (`node_modules/playwright`).
- `executeTool` arg shapes differ by Chrome version (object vs JSON string); use core's `executeTool()` (`packages/core/src/execute.ts`),
  never `document.modelContext.executeTool` directly from library UI.
- The provider's devtools check must stay literally `process.env.NODE_ENV === "development"` around the `import()`,
  inside the effect (not a helper, not `globalThis.process?.…`): bundlers replace that exact expression and only drop a
  branch, and its chunk, that is dead where the `import()` sits. It is wrapped in try/catch for pages without a bundler.
  `packages/client` builds with tsdown `platform: "neutral"`: `"browser"` replaces `process.env.NODE_ENV` at library build
  time. Under NODE_ENV "test" (Vitest, an app's tests) there is no panel; the client's `react/provider.devtools` test runs in its own Vitest
  project with `define` NODE_ENV "development" (`vitest.config.ts`).
- The devtools hotkey (Alt+Shift+A) is a trusted keydown on the page, so pressing it makes the cursor yield like any
  other key; drive tools ~1 s later in scripted checks (input inside the panel itself never yields).
- Example apps keep the cart / booking in a module store (`src/store/*.ts`, read in React with `useSyncExternalStore`), so
  catalog tools read it directly and back-to-back agent calls see each other; a tool that navigates uses the router's own
  `navigate`, handed over once by `main.tsx` to `src/lib/navigate.ts` (Next.js: `app/providers.tsx`). There is no provider
  `context`. A form tool that navigates does it in `execute`; `useWebTool` keeps the tool registered until it has answered.
- `match` turns a tool on as soon as the URL changes, which can be before the new route has rendered: a tool must not
  assume its page's state is there yet (Skyline's `search_flights` stores the query before it navigates). URL-change
  notices are delivered just after the navigation call returns (a microtask): Next.js changes the URL inside a React
  insertion effect, where telling React (a store listener, a tool registering) is an error.
- Many buttons with the same text need accessible names that say which (`aria-label="Add to cart: <name>"`, starting with the
  visible text), so a tool's `title` finds exactly one; a confirm-gated tool fails closed when its name matches several
  controls. Icon-only buttons need an `aria-label`.
- The chat (`@webmcp-agents/client/chat`) runs one model step per request; tools run in the browser between steps. After each tool call (and
  before a run) the session waits for the page's tools to settle (`toolchange` quiet for ~150 ms), or a navigation's new
  tools miss the next request. Claude Opus 5.5 can't disable thinking: signed reasoning is kept in the history
  (`AgentPart` "reasoning") and sent back; `maxOutputTokens` must leave room for it.
- `docs/media/**` is generated: change a capture spec and run `pnpm capture` (ffmpeg on PATH); never hand-edit. Chat
  stills that need a live model are skipped without a key in `examples/ecommerce/.env.local`. Clips are `<video>` with
  WebM + MP4 sources in `.mdx`; stills are relative PNGs (Blume converts them to WebP).
- Edit the registry blocks in `registry/default/**`, then copy them to `examples/nextjs/components/web-agents/`
  (`cp registry/default/*/agent-*.tsx examples/nextjs/components/web-agents/`): the registry test fails when they differ.
  The blocks import `cn` from the `cn` package and primitives from `@/components/ui/*`, as shadcn's base style does
  (resolved to `examples/ui/src/components` by tsconfig paths in examples/nextjs, registry/ and docs/_examples).
- The landing's blocks (`apps/docs/components/opendesigns`) come from the OpenDesigns registry (`apps/docs/components.json`):
  `OPENDESIGNS_TOKEN=… pnpm dlx shadcn@latest add @opendesigns/<block>` inside `apps/docs`. The token is personal and never
  goes in the repo. The installed copies are ours to edit (reworded labels, slots); Biome ignores
  `components/opendesigns`, `components/ui`, `landing.css` and `pages/` (it cannot see an Astro template's use of its
  frontmatter). Their `@/…` imports resolve through an alias set in `blume.config.ts` (Blume's Astro root is `.blume/`).
- The landing and the docs are two stylesheets on purpose: shadcn and Blume both name tokens `--background`, `--muted`,
  `--accent` with different meanings. What they share comes from Blume: the fonts (`theme.fonts`, `--blume-ff-geist`), the
  favicon, and the theme (`data-theme` on `<html>`, `localStorage["blume-theme"]`; `lib/theme.ts` writes the same key).
- React Aria's press handling re-fires a `click()` when the trusted click was stopped; core's confirm gate swallows that
  scripted click for 300 ms (`REFIRE_MS`), so a `requireConfirmation` tool on a React Aria `Link`/`Button` does not follow
  its link after the person's click. The cursor finds such controls by name like any other (no attribute is needed).
- The cursor never presses out of sight: `moveTo` scrolls a target outside the viewport (or within 64 px of its edge)
  to the middle and resolves only once the target is in view (`REVEAL_MS` cap), the hand waiting at the viewport's
  edge meanwhile. A target in a sticky / fixed box that is already in view never scrolls the page. After a click the
  hand rests on the control (`rest`) and hides as soon as the control is not under it any more (covered, moved,
  removed, hidden). A parked run follows its control (`followParked` in visuals.ts: the tool's `target` is resolved
  again every 400 ms, and on resume the cursor returns to it); the confirm gate fails with `unavailable` once no
  usable control is left, CSS-hidden included (it polls: a container query mutates nothing). The gate also gives up
  after 10 s (`CONFIRM_TIMEOUT_MS`, `needs_user`), or 120 s while visible library UI shows its Confirm for that tool
  (`CONFIRM_SHOWN_TIMEOUT_MS`, rechecked every 300 ms past 10 s); a marker click never counts as moving on. A call
  the person starts themself (one that begins within 1 s
  of a trusted click elsewhere: a chip, the devtools' Run) cancels every waiting confirmation (`supersedeWaiting`,
  `cancelled`); an agent's own next call never does, the cursor just returns to the waiting control afterwards. The
  person moving on cancels it too: a trusted pointerdown off the control (given effect 150 ms after the pointerup, so
  a chip's own call supersedes it by name first), a wheel (a gesture already coasting when the gate started is
  ignored until a 200 ms gap), a touchmove, or a scroll key on the body; input inside `[data-web-agents-ui]` never does.
- The cursor scrolls its target to the middle of the viewport when the target is within 64 px of the fold; `show_demo`
  targets a demo frame element (`demoFrame(id)`, a function `target` returning an Element). On the Demos page a frame is
  header-wide unless the window is too short to show all of it (`landing.css`, `.demo .demo-well`).
- Blume mounts every internal header link under `basePath`: the docs header's Demos action is `/docs/demos`, a
  redirect page (`pages/docs/demos.astro`) to `/demos`.
- `scripts/record-demo.sh` waits for the cursor's own parked state (`.agent-cursor.is-waiting`) before the trusted
  click: native Chrome sets `:tool-submit-active` as soon as a call starts, before the cursor has typed.
- There is one hand. `moveTo` resolves `false` when another call's move took it; visuals.ts moves through `go(run, el)`,
  which marks the run `lost`: it then plays unseen (values written in one step, no ring, no press) and never takes the
  hand back, except a run parked for the person, which gets it back when the other call finishes (`followParked`).
  New cursor steps in visuals.ts go through `go`, never `agentCursor.moveTo` directly (only `followParked` does).
- A press lands on the frame that draws the hand at the bottom of its scale spring (`PRESS_AT`; `update` ends the
  wait), so the ripple and the page's reaction paint together; `wait()`s under way end when the cursor yields.
- A password field is typed like any other, but its value is `"••••"` in the live region and in the `fill` event.
- A backgrounded tab (`document.hidden`) counts as "yielded": calls run at once, nothing animates. A hidden Browser
  pane that reports itself visible but fires no rAF is slower, not stuck: each move lands by timer (`STALLED_MS`
  after it should have). Show the pane before driving the site's tools there if you want to see or time the cursor.
- Nothing gates rendering on the polyfill, so Next.js prerenders every page inside `<Providers>`: a client component that
  calls `useSearchParams()` needs a `<Suspense>` boundary (`examples/nextjs/app/cart/page.tsx`), or `next build` fails.
- Playwright's `page.waitForFunction` does not await an async predicate (a Promise is truthy): wait for `window.agent`,
  then `expect.poll(() => listTools(page))` for the tools (`openApp` in `@webmcp-agents/core/testing/playwright`). The tools register a few ms after
  `window.agent` exists in a browser without WebMCP, once the polyfill the provider loads is there.
- `cursor.css` must stay free of unknown pseudo-classes (Turbopack fails the build on one): Chrome's native `:tool-form-active` / `:tool-submit-active` rules live only in the optional `cursor-native.css`, one rule each.
- Agents: `defineWebAgent` is plain shared data; the browser sends only the agent **id** and the server reads
  instructions from `createWebMCPAgentServer({ agents })` (in dev, `webMCPAgents({ entry })` serves the same file). Sub-agents are client-executed `delegate_to_<id>` tools run by the session on the same
  adapter; never a server-side loop (page tools must run in the browser).
- Model ids are `<provider>/<model>`; a provider's `@ai-sdk/*` package is an optional peer loaded with a literal
  `import()` only when its key is set; `openrouter/<vendor>/<model>` and `groq/<vendor>/<model>` ids split at the first
  slash; bare `claude-…` ids never reroute to the gateway (dash vs dot catalogs), nor do the hosted catalogs'
  prefixes `openrouter/`, `groq/`, `humain/` (`ProviderSpec.gateway: false`: their ids mean nothing to the gateway).
  Reasoning options are model-aware (`reasoning(level, model)`): Groq's GPT-OSS gets `reasoningEffort` only, Qwen
  `reasoningFormat: "parsed"` too (`"none"` for off), any other Groq model and HUMAIN get nothing: the default effort is
  `"low"`, so a value a model rejects would fail every turn.
- One naming rule for model ids: the prefix, then the id exactly as the provider's own list shows it
  (`groq/openai/gpt-oss-120b`); the prefix ignores case, whitespace is trimmed, the model part is never altered. The
  catalog check (internal `checkModel`, D15) explains, it never refuses: a miss is logged once with suggestions and the request
  still goes to the provider; production never awaits it and never shows a suggestion in a response. Tests that use a
  `groq/` or `humain/` id with a key stub `fetch` (the first request checks the model list). `KnownModelId`
  (`packages/core/src/agent/model-ids.ts`) is hand-kept: refresh it when the docs' ids change.
- A `groq/` or `humain/` model that cannot stream is simulated (`simulateStreamingMiddleware`, D16): known from the
  cached catalog (`streaming: false`; `resolveModel` reads the cache, never fetches), else the first 400
  `non_stream_required` reruns that step once through `doGenerate` and the id is remembered for the process. Its text
  arrives in one piece; tool calls and reasoning as usual. HUMAIN's 400 "Unsupported model" counts as a 404 (D17).
- Model errors reach the widget as `Error [<code>]: <sentence>` (the handler's stream `onError`, D18; codes from
  `describeModelError`), parsed by `adapter/wire.ts` into the error part's `code`; in development only a second line,
  the error's `detail` (status, provider text, `Did you mean …?`), follows and the widget shows it under the text. A new
  code goes in `CHAT_ERROR_CODES`, `en`, `ar` and `es`.
- `webMCPAgents` refuses to start `vite dev` when a `VITE_*` variable is named like a secret (`*_API_KEY`,
  `*_SECRET`, `*_TOKEN`): Vite inlines every `VITE_` variable into the client bundle. Keys stay server-side, unprefixed.
- The on-device model's "is it cached?" answer comes from transformers.js in the worker
  (`ModelRegistry.is_pipeline_cached`, per dtype and device), never from localStorage. A cached model loads with
  `AdapterStatus` `loading` (with `progress`), a real download with `downloading`: the chat words them differently.
- `@webmcp-agents/client/local` loads transformers.js only inside its worker (`new Worker(new URL("./local-llm.worker.ts", …))`
  in source; a tsdown plugin rewrites it to `dist/local-llm.worker.js`). Apps need `optimizeDeps.exclude` for the package and
  transformers, and `worker: { format: "es" }`. pnpm denies the install scripts of transformers' Node-only deps
  (`allowBuilds` in pnpm-workspace.yaml). Unit tests never download a model.
- A `vitest.config.ts` imports the testing kit's config helper by relative path to its source
  (`../core/src/testing/vitest.ts`, hence `allowImportingTsExtensions` in tsconfig.base): Vite loads configs with Node's
  resolution, where the `@webmcp-agents/source` condition does not apply, and every package's tests must run with
  nothing built. Test files import another package's kit by name (source condition), their own by relative path.
  `src/testing/vitest.ts` has no relative
  imports, so it loads that way. Turbo's `test` never depends on `build` (docs-examples' does, on purpose).
- Node-environment Vitest tests that import *another* workspace package at runtime need
  `ssr: { resolve: { conditions: ["@webmcp-agents/source", ...defaultServerConditions] } }`, else they load its stale `dist`.
- Vercel's function bundler resolves `api/agents/[...path].ts` imports with default conditions (`dist`, not `src`): a package used
  there must build what its `exports` name (tsdown `platform: "node"` emits `.mjs`; publint in the build catches it).
- Library CSS is unlayered on purpose: an app's plain `button { color: inherit }` beats any `@layer` rule.
- The chat's CSS is built, never hand-written: `scripts/build-css.mjs` (tsdown's `build:prepare` hook) compiles
  `styles/tokens.css` + `styles/layout.css` + the `wa:` utilities the sources use (`chat.tailwind.css`, `prefix(wa)`)
  into `dist/chat.css` and the gitignored `src/chat/styles/chat.css` (tests import it). Utilities are scoped
  `:where(.wa-chat, .wa-chat *)`, so an app's one-class rule wins. The build fails on an `@layer`, or on a selector outside
  `.wa-chat`. Every value is a `--wa-chat-*` variable from tokens.css. A new token goes in tokens.css, `customize/types.ts`
  and the theme mapping, then run `generate-partials.mjs`. `unstyled` drops the `.wa-chat` root class, so every
  utility is off and `data-wa-part` stays.
- Chat primitives (`src/primitives`) are shadcn's React Aria components, copied in and edited. They are internal: never
  exported, and never imported from `@/…`. React Aria, cva, tailwind-merge and clsx are devDependencies inlined into
  `dist` (tsdown `alwaysBundle`), so the app installs none of them. An inlined CommonJS module that calls `require` throws
  in Vite (React Aria's `use-sync-external-store` shim did; tsdown.config.ts maps it to React's own), and
  `check-build.mjs` fails on one. Primitives only the catalog uses (field, checkbox, table, alert) stay out of the main
  entry; `check-build.mjs` finds them by `data-slot`, and finds catalog ids by any quoted `ask_*`/`show_*` string,
  comments included.
- Chat components are markup only (D7): state, effects, DOM work and session calls go in `src/hooks/use-<name>.ts`, and
  a replaced part gets the same hook result. Biome's `noRestrictedImports` keeps React's state hooks out of
  `components/`.
- React Aria overlays (the model picker's popover, tooltips) render through `ChatPortal` into the chat's `overlays`
  part, a full-viewport fixed layer inside `.wa-chat`. They are positioned against the viewport there, and themed
  by the chat's variables. A hover tooltip shows only after pointer modality (click or move first in a test). React
  Aria's `Button` runs on press events, and a scripted `.click()` it re-fires is not trusted. Confirm and Decline are native
  `<button>`s (core's gate needs the person's trusted click), and so is anything else whose click must count as the
  person's.
- Only `packages/server` may import a provider SDK (`@ai-sdk/*`, `@openrouter/*`; Biome `noRestrictedImports` override; the one
  client exception is `src/chat/voice/realtime-provider.ts`). Client and server never import each other, and core imports
  neither (Biome `noRestrictedImports`, by package name and by `client/src` / `server/src` path).
- Example drawers/sheets are non-modal (`role="dialog"` + `inert` page), never `showModal()`: the top layer would hide
  the agent cursor and make the devtools inert.
- Devtools browser tests pre-bundle React in `optimizeDeps.include`; a dependency discovered mid-run reloads Vite and
  leaves two copies of React ("Cannot read properties of null (reading 'useState')").
- The docs site (`apps/docs`, Blume): `blume build` refuses while `blume dev` runs (they share `.blume/`), so stop
  `pnpm dev` before `pnpm check`. Reference pages stay `.md`; in `.mdx` pages a bare `{` or `<` in prose is JSX (keep them in backticks). A new package folder in `docs/`
  needs a README `slug` and a `meta.ts`; a new page goes in its folder's `meta.ts` `pages`. `pnpm-workspace.yaml` overrides `satteri` for `blume` (two copies break every
  page). `blume check` crashes (native type-checker), so the app's `typecheck` is plain `tsc` over the landing's components.
  `apps/docs/turbo.json` makes `docs/**` a build input; Turbo would otherwise replay a stale cached site. Blume's
  `<Steps>` body is `not-prose`, where a code block loses its header (and file name): the installation pages use
  `##` headings in `<div class="install-steps">` instead. A code block's title does not survive inside `<Steps>`;
  `<include>` of a code file does work inside `<View>` and in `.md` pages. Old docs routes redirect
  (`redirects` in `blume.config.ts`, mirrored in `apps/docs/vercel.json`).
- `pnpm konsistent` checks file layout, not style (`konsistent.json`): every `packages/*` has package.json, README.md, tsconfig.json,
  tsdown.config.ts, vitest.config.ts and src/index.ts; every example has `webmcp-agents/tools/index.ts` (the Next.js one also
  `agents.ts`); every registry block has `<block>.tsx`; a `packages/client/src/chat/locales/<locale>.ts` and a
  `packages/core/src/testing/matchers/<name>.ts` must export the camelCase of its file name; a package without
  `docs/reference/<pkg>/README.md` is a warning. Fix a finding by adding the file or export, never by loosening the rule.
  `${x.toCamelCase()}` and a `haveFiles` path with `../` both work. `pnpm knip` fails on an unused file, export or dependency
  (`knip.json` lists each workspace's entries): delete the dead code or dependency, or add a real entry (a file the tool cannot
  see being loaded); never add an ignore for a finding. Deprecated alias exports kept for compatibility are the one `ignoreIssues`
  (`duplicates`) exception. Registry blocks' dependencies live in `registry/registry.json`, so `knip.json` ignores them.
  Knip's Vite plugin is off for `examples/*` (`vite.config.ts` is a plain entry instead): the plugin executes the config, which
  imports `@webmcp-agents/server/vite` from `dist`, and CI runs Knip before any build.
- Telemetry (`packages/client/src/telemetry`, `packages/server/src/observability`): Vite's SSR picks `@opentelemetry/api` 1.9.1's ESM build, whose imports
  have no extension, so a Node test project that loads `@ai-sdk/otel` needs
  `test: { server: { deps: { inline: [/@opentelemetry\/api/, /@ai-sdk\/otel/] } } }` (telemetry has it). A browser
  test that stubs `fetch` must pass every non-relay URL through to the real one. Never give `observeAgents` an exporter whose
  `flush()` calls back into the observer (infinite recursion; the testing kit's fixture wraps its exporter for that reason).
  AI SDK per-call telemetry integrations replace the ones registered with `registerTelemetry`, so the layer passes the app's
  along with its own, every app integration wrapped to record no content; where the layer writes to the app's own provider
  (global, or a passed provider that is the global one) it leaves the app's `@ai-sdk/otel` integrations out of sampled
  requests (`appIntegrations: "dedupe"`, the default), or each step would be two `chat` spans (`telemetry: false` passes no
  setting at all). In global/provider mode the page's relayed spans go through the layer's own OTLP pipeline with their
  browser ids (`relayThrough: "exporter"`); only without an OTLP target are they replayed through the app's tracer (new
  ids, parents matched in memory, a 30 s hold). The page sends a run's spans in one batch, parent first, when the run ends. Sentry's OpenTelemetry setup needs `enableOpenTelemetrySetup: true` (default only in some SDKs).
  The layer's export timeout is 30 s (the OpenTelemetry default is 10 s); the docs say so.
- Redaction and the chat CSS: `core/redact` is its own entry and the main entry may import only `isSensitiveControl` from it (size
  budgets). After changing `chat.css`, run `node apps/docs/scripts/generate-partials.mjs`: `pnpm check` fails on a stale token table.
- Deploy the page and the agent server (`/api/agents`) together: a v0.7 page's `quote` part or `awaiting-answer` state is a 400 on a v0.6
  server (the request schema is a closed union).
- A custom chat must put `data-web-agents-ui` on its root, or its Confirm button is a page click on nothing: core accepts
  a confirm/decline marker only inside library UI.
- Chat-answered tools (the `ui` catalog): the session sets `awaiting-answer`, never core. Sending a message (or Stop)
  while one waits answers it `cancel` and lets the run end without another model step (D13); a reload shows it
  `dismissed`. A page tool with a catalog id wins over the catalog's. Every `defineChatComponent` / `createChatCatalog`
  call carries `/* @__PURE__ */`: `scripts/check-build.mjs` fails when a catalog id reaches `dist/chat.js` or `dist/index.js`.
- Skills: `load_skill` / `read_skill_file` (`SERVER_TOOL_NAMES`) run on the server inside the same response, so the
  cloud adapter opens one assistant message per model step (`readParts`'s `nextMessage` on `start-step`); a skill load
  and its reply are two messages, as page-tool steps already were. A page tool with one of those names is dropped.
  `skillsFrom` reads through `process.getBuiltinModule("node:fs")` (no static `node:` import in `/server`); on Vercel /
  Next.js trace the folder (`outputFileTracingIncludes: { "/api/chat": ["./skills/**/*"] }`). `defineWebAgent({ skills })`
  names are checked when the handler is created; a remote index's skills are known up front only through `only`.
- Text selection: the highlight is a page-level `::highlight(wa-quote)`, so `--wa-chat-color-quote-highlight` is set on
  `:root`, not on the chat. Opening the chat with a selection does not focus the composer (that would drop it); the
  quote button and shortcut are off while voice mode runs.
- Voice: the chat (`src/chat`) never imports the voice entries (`src/voice`); the contracts in `src/chat/voice-types.ts` carry optional
  `Transcriber.openMicrophone` / `Speaker.createPlayback`, which voice's factories fill. Workers are
  `src/**/<name>.worker.ts` (basenames unique; each becomes a tsdown entry, `new URL("./<name>.worker.ts", …)` is
  rewritten to `.js`); apps need `optimizeDeps.exclude` for `@webmcp-agents/client` and transformers, and
  `worker: { format: "es" }`. The capture worklet loads from a `blob:` URL (a CSP must allow it). Unit and browser tests
  inject a pipeline kit and never download weights. One microphone, one speaker: while voice mode runs the chat hides
  dictation and read-aloud (starting it stops both).
- On-device speech is Supertonic 3 for every language (Kokoro was dropped: its phonemizer is GPL eSpeak NG, English
  only); about 398 MB for English and Spanish. Whisper covers Arabic by default; `moonshine-tiny-ar` only when named.
- Voice model ids (`<provider>/<model>`, `parseVoiceModelId`) never fall back to the AI Gateway. `elevenlabs` and
  `deepgram` have no chat `load`, so `elevenlabs/x` as a chat model still goes to the gateway as before.
  `xai/` realtime ids parse but report not enabled (xAI's client secret takes no session config). No provider binds a
  realtime session's length at mint: `maxDurationMs` / `idleMs` run in the page, and a Google credential is not
  single-use, so keep `expiresAfterSeconds` short. `ELEVENLABS_API_KEY`, `DEEPGRAM_API_KEY` are server-only.
- ElevenLabs is app code in examples/nextjs only (webmcp-agents/voice/elevenlabs.ts, app/api/elevenlabs/route.ts,
  scripts/setup-elevenlabs.ts; `@elevenlabs/client` is the example's dependency). Its agent runs client tools in the
  page: a parked confirmation answers ElevenLabs at once with a note while the page call keeps waiting under the gate.
  The voice and the route exist only when `ELEVENLABS_AGENT_ID` is set.
