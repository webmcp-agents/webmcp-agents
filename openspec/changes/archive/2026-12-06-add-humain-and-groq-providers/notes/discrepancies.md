# Discrepancies between the plan and the repo

Checked on 2026-12-06 against `main` at `d569152` (v0.5.0). The plan's text is kept unchanged in every artifact; each
point below records what the repo says instead. None of them is resolved here.

| # | Plan says | Where in the plan | What the repo has | Checked at |
| --- | --- | --- | --- | --- |
| 1 | `model-error.ts` tests the `OUT_OF_CREDITS` regex "on `err.message` only" | "Where providers are wired today", `model-error.ts` row; D6 ("Both SDKs put only `error.message` in `err.message`") | The regex is tested on `providerMessage(err)`, which is `err.message \|\| err.responseBody`: the body is already used, but only when `err.message` is empty | `packages/chat/src/server/model-error.ts:29-31` (`providerMessage`), `:33-41` (`category`) |
| 2 | `WEB_AGENTS_MAX_OUTPUT_TOKENS` sets the output cap; the default is 8192 | Edge cases, "Requests and streaming", `maxOutputTokens` row; D15 HUMAIN problem line; Edge cases "Model id guidance", `maxOutputTokens` row | `createChatHandler` never reads `WEB_AGENTS_MAX_OUTPUT_TOKENS`; its default is 8192. Only `createVercelChatRoute` reads the variable, with a default of **4096** | `packages/chat/src/server/handler.ts:61-63`, `:444`; `packages/vercel-api/src/index.ts:92` |
| 3 | "pick a version old enough for the workspace's setting" (`minimumReleaseAge`) | Edge cases, "Build and tooling", `minimumReleaseAge` row | `pnpm-workspace.yaml` has no `minimumReleaseAge` key, only a `minimumReleaseAgeExclude` list; there is no `.npmrc`. Whatever applies is pnpm 11's default | `pnpm-workspace.yaml:15` |
| 4 | `packages/vercel-api/src/index.ts`: "Nothing" to change | "Where providers are wired today", `vercel-api` row | Not a repo discrepancy but an internal one: tasks 11.1 (trim `WEB_AGENTS_MODEL` where `createVercelChatRoute` reads it) and 11.2 (`ModelId` on the Vercel route's `model`) change this file. Its `model` option is `LanguageModel \| string` and it reads `env.WEB_AGENTS_MODEL` | `packages/vercel-api/src/index.ts:30-31`, `:90` |
| 5 | `WebAgent.model` | Task 11.2 | `model?: string` is declared on `WebAgentConfig`; `WebAgent` inherits it through `Readonly<Omit<WebAgentConfig, …>>` | `packages/chat/src/agent.ts:26`, `:48`, `:54` |
| 6 | `describeModelError` gains masking of the server's own provider keys | Scope; D9; task 4.1 | Not a contradiction, for context: `describeModelError` already passes `message` and `log` through the redactor (`redact.text`), and the handler's logs go through `redactor()`. D9's point stands: the `secretKey` detector does not match `gsk_…` | `packages/chat/src/server/model-error.ts:51`; `packages/chat/src/server/handler.ts:251`, `:356`, `:474-475`, `:494`, `:502`; `packages/core/src/redact/redactor.ts:152` |
| 7 | "`examples/nextjs`: mirror the env example lines if the app has an env example file" | Task 7.3 | The file exists: `examples/nextjs/.env.example` (it lists the OpenAI and OpenRouter pairs). The task is kept conditional as written | `examples/nextjs/.env.example:3-8` |

Confirmed as the plan describes (no discrepancy): `PROVIDERS` holds 7 specs; `parseModelId` splits at the first slash,
reads a bare id as Anthropic's and an unknown prefix as `gateway`, and throws `TypeError` with "has no model after the
provider prefix"; `modelAvailability` compares `provider !== "openrouter"`; factories are cached per
`provider:apiKey`, and a failed load is deleted from the cache; `providerOptionsFor(provider, level, id)` already takes
the id; the handler streams with `sendReasoning: true`, defaults `reasoning` to `"low"`, answers 503 `chat_disabled`
for a `ModelUnavailableError`; `displayName` gives every "Today" value in the D5 table (run against the current
function) and today's test holds the six expectations; the Vite plugin passes `*_API_KEY`, `AI_GATEWAY_*`,
`VERCEL_OIDC_TOKEN`, `WEB_AGENTS_*` and refuses `VITE_*_API_KEY`; `turbo.json` lists provider keys by name in
`globalPassThroughEnv` (neither new key yet); `env.server.ts` taints `ANTHROPIC_API_KEY` only; `models.test.ts` mocks
`@ai-sdk/openai` with `vi.doMock`; `pickUsage` exists (`packages/chat/src/server/telemetry.ts:206`); the lockfile
resolves `@ai-sdk/provider@4.0.36`; Biome restricts `@ai-sdk/*` and `@openrouter/*` to `src/server/**`;
`capture/chat.capture.ts` detects any `*_API_KEY` in `.env.local`; every other file path the plan names exists, except
`packages/chat/src/model-ids.ts`, which the plan creates.

The manual checks with a real HUMAIN key found three more places where the plan is wrong about the live service or
the widget; they are in `phase-15-findings.md` and resolved by D16 to D18.

## Format changes OpenSpec required

- `specs/model-providers/spec.md`: R-MODEL-8, R-MODEL-9 and R-MODEL-10 have no requirement sentence in the plan, and
  `openspec validate --strict` rejects a requirement without one. Each got its own title restated as a SHALL sentence,
  with no other wording: "The provider's request id SHALL be logged, never shown.", "Provider keys SHALL never leave
  the server.", "Existing providers SHALL behave as before."
- `specs/model-providers/spec.md`: the `## Purpose` paragraph (a new capability needs one) is not in the plan. It lists
  what R-MODEL-1 to R-MODEL-14 cover and adds no behaviour.
- `tasks.md`: task checkboxes are numbered `<group>.<n>` as OpenSpec's apply step expects; the plan's tasks are
  unnumbered.
- Task group 10 ("OpenSpec artifacts") is kept unchecked as written, although this change creates those files.
