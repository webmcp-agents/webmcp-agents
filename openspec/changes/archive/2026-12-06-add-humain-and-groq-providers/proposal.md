# Proposal

Plan: HUMAIN Node and Groq as model providers in @webmcp-agents/chat

Target release: a minor on `@webmcp-agents/chat` · Baseline: **v0.5.0** (`d569152`)
Full source: `source/plan.md`, a byte-for-byte copy of the plan. It decides wherever this proposal, `design.md`, the
spec or `tasks.md` is silent.

Dec 6, 2026 · @Mustafa Elsayed

## Why

Add two entries, `humain` and `groq`, to the `PROVIDERS` table of `@webmcp-agents/chat/server`. `WEB_AGENTS_MODEL=humain/<model-id>` with `HUMAIN_NODE_API_KEY` runs the chat on HUMAIN Node through the optional peer `@ai-sdk/openai-compatible`. `WEB_AGENTS_MODEL=groq/<model-id>` with `GROQ_API_KEY` runs it on Groq through the optional peer `@ai-sdk/groq`.

Nothing is breaking. The handler's request flow, the cloud adapter, the wire format and the client bundle do not change. Six small fixes ride along because these two hosts expose them: a per-provider gateway flag, a model-aware reasoning option, display names for hosted and open-weight model ids, wording for usage-cap and too-large errors, the provider's request id in the server log, and masking of the server's own provider keys.

Model ids are made predictable and self-correcting: one naming rule (the provider prefix, then the id exactly as the provider lists it), known ids suggested by the editor, a "did you mean" for a mistyped provider, and a check against the provider's own model list that prints the closest ids in the terminal and, in development, in the chat.

This plan was written from the repo source, the HUMAIN Node `AGENTS.md`, Groq's public docs and the published source of both SDK packages. No call was made to either live API. The items to confirm with real keys are listed under Open questions.

## What Changes

In scope:

- Two new `ProviderSpec` entries (`humain`, `groq`) and their optional peer packages.
- A `gateway` flag on `ProviderSpec`, replacing the hard-coded OpenRouter exception in `modelAvailability`.
- A model-aware `reasoning(level, model)` signature (the second parameter is optional, so existing specs keep working).
- `displayName` fixes for hosted ids and open-weight model names.
- `describeModelError`: usage-cap and request-too-large wording, the provider's request id in the server log, and masking of the server's own provider keys.
- Env plumbing (`turbo.json`, `.env.example` files, the Next.js example's taint), tests, docs, `CLAUDE.md`, the roadmap, a changeset.

* Model-id guidance: a `ModelId` type for editor suggestions, a provider-prefix hint, and `listModels` / `checkModel` backed by the Groq and HUMAIN model lists (D12 to D15).

### Out of scope

Out of scope, each a possible follow-up:

| Not in this change | Why |
| --- | --- |
| Node's `/responses` and `/messages` endpoints | Chat Completions covers the chat's needs. Models that refuse it are documented as unsupported until a follow-up picks the endpoint per model. |
| Node's `/images/generations`, `/systemone`, `/embeddings`, `/rerank`, `/realtime` | The chat handler only runs a language model. |
| Gating requests on `GET /models` at runtime | `modelAvailability` is synchronous and never touches the network. Catalog lookups are a separate, cached diagnostic (D15): they explain a wrong id and never block a request or choose the endpoint. |
| A base-URL override (`HUMAIN_NODE_BASE_URL`, a Groq proxy) | Needs a wider `load` contract, URL validation and a new pass-through variable in the Vite dev plugin. Apps that need it can pass a `LanguageModel` instance to `createChatHandler({ model })` today. |
| Groq's Responses API, built-in tools (browser search, code execution), `serviceTier`, speech and transcription models | Not used by the page-tool loop. |
| A server-side model picker in the chat UI | `agent-model-selector` lists on-device models only; unchanged. |
| `HUMAIN_API_KEY` as an alias | Node's own instructions name `HUMAIN_NODE_API_KEY`. One name per provider, like every other spec. |

### After the manual checks

Added after the manual checks with a real HUMAIN key (`notes/phase-15-findings.md`; decisions D16 to D18, task group 17):

- A model that cannot stream (HUMAIN's `humain-m3-preview`) is served through the AI SDK's simulated streaming, so the chat works with it; its text arrives in one piece.
- A 400 `Unsupported model` is described like a 404: the model-not-offered sentence and the development suggestion.
- Model errors reach the widget with a code (`Error [<code>]: …`) and four new codes (`provider_auth`, `model_unavailable`, `provider_limit`, `request_too_large`), translated in English, Arabic and Spanish; development adds the server's detail under the message.

## Capabilities

### New Capabilities

- `model-providers`: no existing spec covers model resolution. Covers `<provider>/<model>` ids, the `humain` and
  `groq` providers, the gateway opt-out, missing key and package messages, model-aware reasoning options, display
  names, provider failure wording, the request id in the log, keeping provider keys on the server, and model-id
  guidance (editor suggestions, provider-prefix hints, the catalog check).

### Modified Capabilities

None.

## Baseline and release

- Suggested OpenSpec change name: `add-humain-and-groq-providers`
- Suggested new capability: `model-providers` (no existing spec covers model resolution)
- Baseline: v0.5.0 (`d569152`)
- Release: a minor changeset on `@webmcp-agents/chat` (the fixed group bumps together)

## Impact

**Files.** Changed: `packages/chat/src/server/models.ts`, `packages/chat/src/server/handler.ts`,
`packages/chat/src/server/model-error.ts`, `packages/chat/src/server/index.ts` (exports `listModels`, `checkModel`),
`packages/chat/src/shared.ts`, `packages/chat/src/agent.ts` (`model` typed `ModelId`; the `/agent` entry exports the
type), `packages/chat/src/vite/index.ts` (the catalog check at `configureServer`),
`packages/chat/package.json`, `turbo.json`, `examples/playground/.env.example`, `examples/ecommerce/.env.example`,
`examples/flights/.env.example`, `examples/nextjs/lib/env.server.ts` (and the Next.js env example lines if the app has
an env example file), `packages/vercel-api/src/index.ts` (`createVercelChatRoute({ model })` typed `ModelId`, and its
read of `WEB_AGENTS_MODEL` trimmed: tasks 11.1 and 11.2; it still passes `env` through unchanged). New:
`packages/chat/src/model-ids.ts`. Unchanged and relied on: `packages/chat/src/adapter/cloud.ts`, `biome.json`,
`packages/core/src/redact/redactor.ts` (core is not
touched, D9). Tests: `packages/chat/test/models.test.ts`, `model-error.test.ts`, `handler.test.ts`,
`cloud-adapter.test.ts`, `vite-plugin.test.ts`, and a type test. Docs: `docs/reference/chat/resolve-model.md`,
`docs/build/add-the-chat.mdx`, `docs/reference/chat/create-chat-handler.md`, `docs/reference/chat/README.md`,
`packages/chat/README.md`, root `README.md`, `docs/more/deploy.md`,
`docs/reference/vercel-api/create-vercel-chat-route.md`, `apps/docs/components/landing/faq-data.ts`, a type-checked
snippet under `docs/_examples/shared/reference/chat/`. Repo guidance and release: `CLAUDE.md`,
`.agents/plans/00-web-agents-roadmap.md`, `.changeset/<name>.md`.

**Public types (all additive).** `ProviderSpec` gains `gateway?: boolean` (default `true`), an optional second
parameter on `reasoning(level, model?)`, and an optional `models(apiKey, signal)`. `ModelAvailability` gains `hint`.
`PROVIDERS` gains `humain` and `groq`, and `openrouter` sets `gateway: false`. New from `/server` and `/agent`:
`type ModelId = KnownModelId | (string & {})`, used by `createChatHandler({ model })`, `defineWebAgent({ model })`,
`resolveModel`, `modelAvailability`, `parseModelId` and `createVercelChatRoute({ model })`. New from `/server`:
`listModels(provider, env)` and `checkModel(id, env)`.

**Environment variables.** `HUMAIN_NODE_API_KEY` and `GROQ_API_KEY`, server-side only, added to
`globalPassThroughEnv`. Both already match the Vite dev plugin's `*_API_KEY` pass-through and its `VITE_` secret
guard.

**Peer dependencies.** Two optional peers of `@webmcp-agents/chat`, also devDependencies:

| Provider | Package | Peer range | devDependency |
| --- | --- | --- | --- |
| `humain` | `@ai-sdk/openai-compatible` | `>=3` | `^3.0.x` |
| `groq` | `@ai-sdk/groq` | `>=4` | `^4.0.x` |

Both stay external to the build (`peerDependencies`), are loaded by a literal dynamic `import()` only when their key
is set, and are importable only from `src/server/**` (the existing Biome rule for `@ai-sdk/*`). Install step: check
for a single `@ai-sdk/provider` (`pnpm why @ai-sdk/provider`) and the workspace's `minimumReleaseAge`.

**Client bundle.** Unchanged: `dist/index.js` holds no `@ai-sdk/` import and neither base URL (R-MODEL-9).
