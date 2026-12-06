# Tasks

Order: groups 1 to 11 are the plan's "Tasks, file by file", in its order and wording; groups 12 to 16 are its
test plan (one task per table row) and its verification steps. Where a task is unclear, `source/plan.md` decides.

Ordered so that each group leaves `pnpm check` green.

## 1. Dependencies and env plumbing

- [x] 1.1 `packages/chat/package.json`: add `@ai-sdk/openai-compatible` (`>=3`) and `@ai-sdk/groq` (`>=4`) to `peerDependencies`, mark both `optional` in `peerDependenciesMeta`, add both to `devDependencies` (`^3.0.x`, `^4.0.x`)
- [x] 1.2 `pnpm install`; confirm one resolved copy of `@ai-sdk/provider` (`pnpm why @ai-sdk/provider`), bumping `ai` and the sibling SDKs together if not
- [x] 1.3 `turbo.json`: add `HUMAIN_NODE_API_KEY` and `GROQ_API_KEY` to `globalPassThroughEnv`

## 2. `packages/chat/src/server/models.ts`

- [x] 2.1 `ProviderSpec`: add `gateway?: boolean` and change `reasoning` to `(level, model?) => …`, both documented
- [x] 2.2 Add the `humain` and `groq` specs (decision D2); set `gateway: false` on `openrouter`
- [x] 2.3 Add `groqReasoning(level, model)` implementing the D4 table (exact match for the two GPT-OSS ids, prefix match for `qwen/`)
- [x] 2.4 `modelAvailability`: replace `provider !== "openrouter"` with `spec?.gateway !== false`; add the bare-id hint (D10)
- [x] 2.5 `providerOptionsFor`: pass the provider-side model to `spec.reasoning`; keep the gateway branch as is
- [x] 2.6 Add `maskProviderKeys(text, env)` (D9)
- [x] 2.7 Update the file header and the "option names checked against the installed SDKs" comment with the two packages, their versions and the date

## 3. `packages/chat/src/server/model-error.ts`

- [x] 3.1 Add the usage-limit and 413 sentences; order the checks as in D6
- [x] 3.2 Match categories against `message` plus `responseBody`
- [x] 3.3 Append the sanitised request id to `log` (D7)

## 4. `packages/chat/src/server/handler.ts`

- [x] 4.1 Apply `maskProviderKeys` to the model-error message and log, the `ModelUnavailableError` log and 503 body, and the generic catch's log
- [x] 4.2 Update the `model` option's doc comment to list `groq/…` and `humain/…`

## 5. `packages/chat/src/shared.ts`

- [x] 5.1 `displayName`: host map and suffix rule, token-based version join, casing list (D5); update the doc comment's examples

## 6. Tests (see Test plan)

- [x] 6.1 `packages/chat/test/models.test.ts`, `model-error.test.ts`, `handler.test.ts`, `cloud-adapter.test.ts`, `vite-plugin.test.ts`

## 7. Examples

- [x] 7.1 `examples/playground/.env.example`, `examples/ecommerce/.env.example`, `examples/flights/.env.example`: add a commented pair for each host, with its install command, for example `# WEB_AGENTS_MODEL=groq/openai/gpt-oss-120b   # pnpm add @ai-sdk/groq` and `# WEB_AGENTS_MODEL=humain/<id from GET /models>   # pnpm add @ai-sdk/openai-compatible`
- [x] 7.2 `examples/nextjs/lib/env.server.ts`: taint the active provider's key (D11); keep the `server-only` import
- [x] 7.3 `examples/nextjs`: mirror the env example lines if the app has an env example file

## 8. Docs

- [ ] 8.1 `docs/reference/chat/resolve-model.md`: two rows in the Providers table; the `ProviderSpec` field list (`gateway`, `reasoning(level, model?)`); the gateway note ("except `openrouter/`, `groq/` and `humain/` ids"); new `displayName` examples; the checked-on line
- [ ] 8.2 `docs/build/add-the-chat.mdx`: two rows in "Pick a model", plus one short paragraph per host: where the model ids come from (Node: `GET /models` for your key; Groq: the models page), and that the model must support tool calling and streaming
- [ ] 8.3 `docs/reference/chat/create-chat-handler.md`: the `model` row and the optional-peers note
- [ ] 8.4 `docs/reference/chat/README.md`, `packages/chat/README.md`, root `README.md`: provider lists
- [ ] 8.5 `docs/more/deploy.md` and `docs/reference/vercel-api/create-vercel-chat-route.md`: key variable rows
- [ ] 8.6 `apps/docs/components/landing/faq-data.ts`: the "Which models can the chat use?" answer
- [ ] 8.7 A "Limits" note where the hosts are introduced: HUMAIN models that require the Responses or Messages API are not supported yet; Groq low-tier token limits can return 413 with large tool lists

## 9. Repo guidance and release

- [x] 9.1 `CLAUDE.md`: the model-id gotcha (hosted prefixes never reroute to the gateway; reasoning is model-aware) and the `packages/chat` line in Project Structure
- [x] 9.2 `.agents/plans/00-web-agents-roadmap.md`: the provider lists in the default-model row and the handler sketch
- [x] 9.3 `.changeset/<name>.md`: minor for `@webmcp-agents/chat`, naming both hosts and the ride-along fixes

## 10. OpenSpec artifacts

- [ ] 10.1 `openspec/changes/add-humain-and-groq-providers/proposal.md` (Why, What Changes, from Summary and Scope)
- [ ] 10.2 `design.md` (from Design decisions and Edge cases)
- [ ] 10.3 `specs/model-providers/spec.md` (from Requirements and scenarios, under `## ADDED Requirements`)
- [ ] 10.4 `tasks.md` (this section)

## 11. Model id guidance (D12 to D15)

- [ ] 11.1 `models.ts`: lower-case the prefix and trim the id in `parseModelId`; trim `WEB_AGENTS_MODEL` where the handler and `createVercelChatRoute` read it
- [ ] 11.2 New `packages/chat/src/model-ids.ts` (type-only, importable by `/agent` and `/server`): `KnownModelId` and `ModelId`; use `ModelId` in `ChatHandlerOptions.model`, `WebAgent.model`, `resolveModel`, `modelAvailability`, `parseModelId` and the Vercel route's `model`
- [ ] 11.3 `models.ts`: `hint` on `ModelAvailability`; the nearest-provider lookup with the family-name table (D14); fold the hint into `message` when disabled
- [ ] 11.4 `models.ts`: `ProviderSpec.models?`; the Groq and HUMAIN implementations; a per-provider-and-key cache with a 10-minute lifetime; `listModels`, `checkModel` and the suggestion ranking; export both from `server/index.ts`
- [ ] 11.5 `handler.ts`: check each id once per key (awaited up to 2 seconds in development, background in production); log warnings through the masked logger; log a gateway-prefix hint once
- [ ] 11.6 `model-error.ts`: accept an optional suggestion and append it to the development message for a 404
- [ ] 11.7 `vite/index.ts`: at `configureServer`, check the default model and each registered agent's model, and print warnings with Vite's logger
- [ ] 11.8 Docs: a "Finding a model id" part in `docs/build/add-the-chat.mdx` (the naming rule, a `listModels` snippet, what the warnings look like); `listModels`, `checkModel`, `ModelId` and `hint` in `docs/reference/chat/resolve-model.md`; a type-checked snippet under `docs/_examples/shared/reference/chat/`
- [ ] 11.9 `CLAUDE.md`: the naming rule and "the catalog check explains, it never refuses"

## 12. Test plan: providers

All unit tests mock the SDK packages with `vi.doMock`, as `models.test.ts` does today for `@ai-sdk/openai`. No test calls a live API or needs a key.

- [x] 12.1 `test/models.test.ts`, `parseModelId`: `humain/humain-m3`; `groq/llama-3.3-70b-versatile`; `groq/openai/gpt-oss-120b` (provider `groq`, model `openai/gpt-oss-120b`); `humain/` and `groq/` throw
- [x] 12.2 `test/models.test.ts`, `modelAvailability`: Enabled with each key; disabled without, with the exact message and `missingEnv` of one name; disabled with only a gateway key; disabled with only `VERCEL_OIDC_TOKEN`; provider wins when both keys are set; empty-string key is missing; no OpenRouter suggestion for slash ids; the bare-id hint for `humain-m3`, and its absence for `claude-opus-5-5`; `openai/gpt-5.5` and `openrouter/…` results unchanged
- [x] 12.3 `test/models.test.ts`, `resolveModel`: `createOpenAICompatible` called once per key with `{ name, baseURL, apiKey, includeUsage: true }`; `createGroq` called with `{ apiKey }`; the vendor-qualified id reaches Groq intact; `missing_package` for each package, with the failed load not cached (a second call retries the import); `missing_env` for each
- [x] 12.4 `test/models.test.ts`, `providerOptionsFor`: Every row of the D4 table, for all four levels; `groq` without an id; `humain` with any id; the existing seven providers with and without an id; the gateway branch unchanged
- [x] 12.5 `test/models.test.ts`, `displayName`: Every row of the D5 table; the six existing expectations untouched; `claude-3-5-sonnet-20241022` joins `3-5` only
- [x] 12.6 `test/models.test.ts`, `maskProviderKeys`: A key inside a sentence; two different keys; a key appearing twice; a short value left alone; unset variables ignored
- [x] 12.7 `test/model-error.test.ts`: 429 with each of the three cap codes in the body only, and in the message only; 429 `rate_limit_exceeded`; bare 429; 413; a non-JSON body; request id appended to `log` and absent from `message` in dev and production; no header; an over-long header; a header with a newline; the `request-id` spelling
- [x] 12.8 `test/handler.test.ts`: `WEB_AGENTS_MODEL=humain/…` and `groq/…` with no key: `GET` reports `enabled: false` and the right `provider`, `POST` answers 503 naming the variable; with the key and a mocked package: `GET` reports `provider: "humain"` or `"groq"`; an agent whose `model` is a `groq/` id with the key missing answers 503 while the default stays enabled; a provider error that echoes the key is masked in the stream's error text
- [x] 12.9 `test/cloud-adapter.test.ts`: The label for a `groq/` and a `humain/` model reported by `GET`
- [x] 12.10 `test/vite-plugin.test.ts`: `HUMAIN_NODE_API_KEY` and `GROQ_API_KEY` pass the default `envKeys`; their `VITE_` forms trip the secret guard

## 13. Test plan: model id guidance

Model id guidance adds these, with `fetch` stubbed:

- [ ] 13.1 `test/models.test.ts`, `parseModelId`: Mixed-case prefixes; surrounding whitespace; the model part left byte for byte
- [ ] 13.2 `test/models.test.ts`, hints: Each row of the D14 table; a distant prefix gives no hint; the hint is in `message` when disabled and only in `hint` when a gateway key enables the id
- [ ] 13.3 `test/models.test.ts`, `listModels` and `checkModel`: Groq and HUMAIN list parsing; ids returned with the prefix; each suggestion rank, in order; at most three suggestions; the no-close-match case; each HUMAIN problem line; malformed catalog entries; 401, 500, a timeout and a thrown `fetch` all give `unverified`; one fetch for two checks within the cache lifetime; a different key fetches again; the key appears only in the `Authorization` header of the provider's own URL
- [ ] 13.4 `test/handler.test.ts`: One warning for an unknown id across several requests; no warning for a listed id; production never awaits the check (a never-resolving `fetch` does not delay the response); development 404 carries the suggestion in the stream's error text; production 404 does not
- [ ] 13.5 `test/vite-plugin.test.ts`: A warning at server start for an unknown default model and for an agent's model; silence when the check is `ok` or `unverified`
- [ ] 13.6 A type test (`expectTypeOf` or a `// @ts-expect-error` file): `ModelId` accepts a known id and an arbitrary string; the built `.d.ts` imports no provider package

Not covered by automated tests, by design: tool calling, streaming and reasoning against the real services. Those are the manual checks in the next section.

## 14. Verification: automated

The plan's commands, as one block:

```bash
pnpm --filter @webmcp-agents/chat exec vitest run test/models.test.ts test/model-error.test.ts test/handler.test.ts
pnpm check                         # biome, konsistent, knip, typecheck, test, build, size
pnpm turbo run check-exports       # publint + are-the-types-wrong
pnpm --filter @webmcp-agents/docs test   # blume validate: doc links

# the client entry holds no provider SDK and no provider URL
pnpm --filter @webmcp-agents/chat build
! grep -qE "@ai-sdk|@openrouter|api\.node\.humain\.com|api\.groq\.com" packages/chat/dist/index.js
```

- [ ] 14.1 `pnpm --filter @webmcp-agents/chat exec vitest run test/models.test.ts test/model-error.test.ts test/handler.test.ts`
- [ ] 14.2 `pnpm check` (biome, konsistent, knip, typecheck, test, build, size)
- [ ] 14.3 `pnpm turbo run check-exports` (publint + are-the-types-wrong)
- [ ] 14.4 `pnpm --filter @webmcp-agents/docs test` (blume validate: doc links)
- [ ] 14.5 The client entry holds no provider SDK and no provider URL: `pnpm --filter @webmcp-agents/chat build`, then `! grep -qE "@ai-sdk|@openrouter|api\.node\.humain\.com|api\.groq\.com" packages/chat/dist/index.js`

## 15. Verification: manual, with real keys

Keys go in `examples/ecommerce/.env.local` or the shell environment. They are never pasted into a chat, a commit or a log.

- [ ] 15.1 **Catalog.** List what each key can use, and pick a model that supports tools and streaming.

  ```bash
  curl -s https://api.node.humain.com/v1/models -H "Authorization: Bearer $HUMAIN_NODE_API_KEY" \
    | jq '.data[] | {id, node: (.node | {api_interface, supported_formats, supports_streaming, supports_function_calling, max_output_tokens})}'
  curl -s https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_API_KEY" | jq '.data[].id'
  ```
- [ ] 15.2 **Endpoint.** Set `WEB_AGENTS_MODEL` to a `humain/` id, run `pnpm dev`, and check `curl -s localhost:5174/api/chat`: `enabled: true`, `provider: "humain"`. Repeat with a `groq/` id.
- [ ] 15.3 **A tool turn.** In Field Store, ask "what is in my cart?": the `get_cart` call shows under the cursor and the answer names the item. Then a two-step turn ("add the Ocean Tee and open the cart") to exercise history with a tool result.
- [ ] 15.4 **Label.** The adapter switcher reads `<Model> via Groq (cloud)` or `HUMAIN M3 (cloud)`.
- [ ] 15.5 **Reasoning on Groq.** With `groq/openai/gpt-oss-120b` and with `groq/qwen/qwen3.8-27b`: thinking appears in the reasoning disclosure, never as `<think>` text; a second step after a tool result does not fail. With `groq/llama-3.3-70b-versatile`: no reasoning option is sent and the turn works.
- [ ] 15.6 **Reasoning on HUMAIN.** A multi-step turn with a model that emits reasoning does not fail on the second step.
- [ ] 15.7 **Missing key.** Remove the key: the widget shows "Chat isn't configured" and the server log names the variable.
- [ ] 15.8 **Bad key.** Set a wrong key: the chat shows the key-rejected sentence; the log line carries the status and, when the provider sends one, the request id; the key's value appears nowhere.
- [ ] 15.9 **Wrong model.** Set an id the key cannot use: the model-not-offered sentence.
- [ ] 15.10 **Only a gateway key.** With `AI_GATEWAY_API_KEY` set and the provider key removed, a `groq/` or `humain/` id stays disabled.
- [ ] 15.11 **Next.js example.** Repeat steps 2 and 3 on port 5176 to confirm the built `dist` path and the taint.

## 16. Verification: manual, model id guidance

- [ ] 16.1 In an editor, type `model: "` inside `createChatHandler({ … })`: the `groq/` ids are offered.
- [ ] 16.2 Set `WEB_AGENTS_MODEL=groq/llama-3.3-70b` and start `pnpm dev`: the terminal names `groq/llama-3.3-70b-versatile`. Send a message: the chat's error ends with the same suggestion.
- [ ] 16.3 Set `WEB_AGENTS_MODEL=humian/humain-m3`: the server log and the 503 say `Did you mean "humain"?`.
- [ ] 16.4 Run a one-off script that prints `await listModels("humain", process.env)`: the ids match the curl output from step 1 of the previous list.
- [ ] 16.5 Build an example for production and repeat step 2: the chat shows only the model-not-offered sentence; the suggestion is in the server log.
