# Tasks

Order: groups 1 to 11 are the plan's "Tasks, file by file", in its order and wording; groups 12 to 16 are its
test plan (one task per table row) and its verification steps. Where a task is unclear, `source/plan.md` decides.
Group 17 was added after the manual checks (group 15) and is not in the plan: it implements D16 to D18, which decide
where they disagree with the plan. Indented "Revised" notes under a task give its expected outcome after group 17; the
task's own line is the plan's and stays as written.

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

- [x] 8.1 `docs/reference/chat/resolve-model.md`: two rows in the Providers table; the `ProviderSpec` field list (`gateway`, `reasoning(level, model?)`); the gateway note ("except `openrouter/`, `groq/` and `humain/` ids"); new `displayName` examples; the checked-on line
- [x] 8.2 `docs/build/add-the-chat.mdx`: two rows in "Pick a model", plus one short paragraph per host: where the model ids come from (Node: `GET /models` for your key; Groq: the models page), and that the model must support tool calling and streaming
  - Revised (D16, task 17.4): the model must support tool calling; one that does not stream works, with its text arriving in one piece.
- [x] 8.3 `docs/reference/chat/create-chat-handler.md`: the `model` row and the optional-peers note
- [x] 8.4 `docs/reference/chat/README.md`, `packages/chat/README.md`, root `README.md`: provider lists
- [x] 8.5 `docs/more/deploy.md` and `docs/reference/vercel-api/create-vercel-chat-route.md`: key variable rows
- [x] 8.6 `apps/docs/components/landing/faq-data.ts`: the "Which models can the chat use?" answer
- [x] 8.7 A "Limits" note where the hosts are introduced: HUMAIN models that require the Responses or Messages API are not supported yet; Groq low-tier token limits can return 413 with large tool lists

## 9. Repo guidance and release

- [x] 9.1 `CLAUDE.md`: the model-id gotcha (hosted prefixes never reroute to the gateway; reasoning is model-aware) and the `packages/chat` line in Project Structure
- [x] 9.2 `.agents/plans/00-web-agents-roadmap.md`: the provider lists in the default-model row and the handler sketch
- [x] 9.3 `.changeset/<name>.md`: minor for `@webmcp-agents/chat`, naming both hosts and the ride-along fixes

## 10. OpenSpec artifacts

- [x] 10.1 `openspec/changes/add-humain-and-groq-providers/proposal.md` (Why, What Changes, from Summary and Scope)
- [x] 10.2 `design.md` (from Design decisions and Edge cases)
- [x] 10.3 `specs/model-providers/spec.md` (from Requirements and scenarios, under `## ADDED Requirements`)
- [x] 10.4 `tasks.md` (this section)

## 11. Model id guidance (D12 to D15)

- [x] 11.1 `models.ts`: lower-case the prefix and trim the id in `parseModelId`; trim `WEB_AGENTS_MODEL` where the handler and `createVercelChatRoute` read it
- [x] 11.2 New `packages/chat/src/model-ids.ts` (type-only, importable by `/agent` and `/server`): `KnownModelId` and `ModelId`; use `ModelId` in `ChatHandlerOptions.model`, `WebAgent.model`, `resolveModel`, `modelAvailability`, `parseModelId` and the Vercel route's `model`
- [x] 11.3 `models.ts`: `hint` on `ModelAvailability`; the nearest-provider lookup with the family-name table (D14); fold the hint into `message` when disabled
- [x] 11.4 `models.ts`: `ProviderSpec.models?`; the Groq and HUMAIN implementations; a per-provider-and-key cache with a 10-minute lifetime; `listModels`, `checkModel` and the suggestion ranking; export both from `server/index.ts`
- [x] 11.5 `handler.ts`: check each id once per key (awaited up to 2 seconds in development, background in production); log warnings through the masked logger; log a gateway-prefix hint once
- [x] 11.6 `model-error.ts`: accept an optional suggestion and append it to the development message for a 404
- [x] 11.7 `vite/index.ts`: at `configureServer`, check the default model and each registered agent's model, and print warnings with Vite's logger
- [x] 11.8 Docs: a "Finding a model id" part in `docs/build/add-the-chat.mdx` (the naming rule, a `listModels` snippet, what the warnings look like); `listModels`, `checkModel`, `ModelId` and `hint` in `docs/reference/chat/resolve-model.md`; a type-checked snippet under `docs/_examples/shared/reference/chat/`
- [x] 11.9 `CLAUDE.md`: the naming rule and "the catalog check explains, it never refuses"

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

- [x] 13.1 `test/models.test.ts`, `parseModelId`: Mixed-case prefixes; surrounding whitespace; the model part left byte for byte
- [x] 13.2 `test/models.test.ts`, hints: Each row of the D14 table; a distant prefix gives no hint; the hint is in `message` when disabled and only in `hint` when a gateway key enables the id
- [x] 13.3 `test/models.test.ts`, `listModels` and `checkModel`: Groq and HUMAIN list parsing; ids returned with the prefix; each suggestion rank, in order; at most three suggestions; the no-close-match case; each HUMAIN problem line; malformed catalog entries; 401, 500, a timeout and a thrown `fetch` all give `unverified`; one fetch for two checks within the cache lifetime; a different key fetches again; the key appears only in the `Authorization` header of the provider's own URL
- [x] 13.4 `test/handler.test.ts`: One warning for an unknown id across several requests; no warning for a listed id; production never awaits the check (a never-resolving `fetch` does not delay the response); development 404 carries the suggestion in the stream's error text; production 404 does not
- [x] 13.5 `test/vite-plugin.test.ts`: A warning at server start for an unknown default model and for an agent's model; silence when the check is `ok` or `unverified`
- [x] 13.6 A type test (`expectTypeOf` or a `// @ts-expect-error` file): `ModelId` accepts a known id and an arbitrary string; the built `.d.ts` imports no provider package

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

- [x] 14.1 `pnpm --filter @webmcp-agents/chat exec vitest run test/models.test.ts test/model-error.test.ts test/handler.test.ts`
- [x] 14.2 `pnpm check` (biome, konsistent, knip, typecheck, test, build, size)
- [x] 14.3 `pnpm turbo run check-exports` (publint + are-the-types-wrong)
- [x] 14.4 `pnpm --filter @webmcp-agents/docs test` (blume validate: doc links)
- [x] 14.5 The client entry holds no provider SDK and no provider URL: `pnpm --filter @webmcp-agents/chat build`, then `! grep -qE "@ai-sdk|@openrouter|api\.node\.humain\.com|api\.groq\.com" packages/chat/dist/index.js`

## 15. Verification: manual, with real keys

Keys go in `examples/ecommerce/.env.local` or the shell environment. They are never pasted into a chat, a commit or a log.

- [x] 15.1 **Catalog.** List what each key can use, and pick a model that supports tools and streaming.
  - Revised (D16): pick a model that supports tools; streaming is no longer required. Done for HUMAIN in phase 15: the key lists only `humain-m3-preview`, `supports_streaming: false`.

  ```bash
  curl -s https://api.node.humain.com/v1/models -H "Authorization: Bearer $HUMAIN_NODE_API_KEY" \
    | jq '.data[] | {id, node: (.node | {api_interface, supported_formats, supports_streaming, supports_function_calling, max_output_tokens})}'
  curl -s https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_API_KEY" | jq '.data[].id'
  ```
- [x] 15.2 **Endpoint.** Set `WEB_AGENTS_MODEL` to a `humain/` id, run `pnpm dev`, and check `curl -s localhost:5174/api/chat`: `enabled: true`, `provider: "humain"`. Repeat with a `groq/` id.
- [x] 15.3 **A tool turn.** In Field Store, ask "what is in my cart?": the `get_cart` call shows under the cursor and the answer names the item. Then a two-step turn ("add the Ocean Tee and open the cart") to exercise history with a tool result.
  - Revised (D16): blocked on HUMAIN until task 17.1 lands (every streamed request answered 400 `non_stream_required`). After it, the turn works and the answer's text arrives in one piece.
- [x] 15.4 **Label.** The adapter switcher reads `<Model> via Groq (cloud)` or `HUMAIN M3 (cloud)`.
- [x] 15.5 **Reasoning on Groq.** With `groq/openai/gpt-oss-120b` and with `groq/qwen/qwen3.8-27b`: thinking appears in the reasoning disclosure, never as `<think>` text; a second step after a tool result does not fail. With `groq/llama-3.3-70b-versatile`: no reasoning option is sent and the turn works.
  - Done 2026-12-06 on the Next.js example (Field Store's `<AgentChat>` has no `Reasoning` part). The key's Groq catalog has no
    `llama-3.3-70b-versatile` (404 `does not exist or you do not have access`) and no non-reasoning tool model, so the
    "any other model" case used `groq/openai/gpt-oss-safeguard-20b`: no `reasoning_effort` / `reasoning_format` in the body.
- [x] 15.6 **Reasoning on HUMAIN.** A multi-step turn with a model that emits reasoning does not fail on the second step.
  - Revised (D16): blocked on HUMAIN until task 17.1, as 15.3. After it, the reasoning disclosure shows the model's `reasoning_content`.
- [x] 15.7 **Missing key.** Remove the key: the widget shows "Chat isn't configured" and the server log names the variable.
- [x] 15.8 **Bad key.** Set a wrong key: the chat shows the key-rejected sentence; the log line carries the status and, when the provider sends one, the request id; the key's value appears nowhere.
  - Revised (D18): the widget shows `errors.provider_auth` in the page's language; in development a second line has the status and provider text. Before group 17 it showed "Something went wrong" (`unknown`).
- [x] 15.9 **Wrong model.** Set an id the key cannot use: the model-not-offered sentence.
  - Revised (D17, D18): Node answers 400 `Unsupported model: <id>`, not 404; the widget shows `errors.model_unavailable`, and in development the detail line ends with `Did you mean humain/<listed id>?`.
- [x] 15.10 **Only a gateway key.** With `AI_GATEWAY_API_KEY` set and the provider key removed, a `groq/` or `humain/` id stays disabled.
- [x] 15.11 **Next.js example.** Repeat steps 2 and 3 on port 5176 to confirm the built `dist` path and the taint.
  - Revised (D16): blocked on HUMAIN until task 17.1, as 15.3.

## 16. Verification: manual, model id guidance

- [x] 16.1 In an editor, type `model: "` inside `createChatHandler({ … })`: the `groq/` ids are offered.
- [x] 16.2 Set `WEB_AGENTS_MODEL=groq/llama-3.3-70b` and start `pnpm dev`: the terminal names `groq/llama-3.3-70b-versatile`. Send a message: the chat's error ends with the same suggestion.
  - Revised (D18): the widget shows `errors.model_unavailable`; the suggestion is on the detail line under it (development only).
- [x] 16.3 Set `WEB_AGENTS_MODEL=humian/humain-m3`: the server log and the 503 say `Did you mean "humain"?`.
- [x] 16.4 Run a one-off script that prints `await listModels("humain", process.env)`: the ids match the curl output from step 1 of the previous list.
- [x] 16.5 Build an example for production and repeat step 2: the chat shows only the model-not-offered sentence; the suggestion is in the server log.
  - Revised (D18): the widget shows only `errors.model_unavailable`; no detail line.

## 17. After the manual checks: simulated streaming, 400 unknown model, error codes (D16 to D18)

Not in `source/plan.md`; added after group 15 (evidence: `notes/phase-15-findings.md`). Two sessions can run it in
parallel: **17.1 to 17.5 (D16)** touch only `packages/chat/src/server/models.ts`, `test/models.test.ts`,
`docs/build/add-the-chat.mdx` and `docs/reference/chat/resolve-model.md`, plus the one block of `handler.ts` named in
17.3. **17.6 to 17.14 (D17, D18)** touch `model-error.ts`, the `onError` of `handler.ts`, `adapter/wire.ts`, `types.ts`,
the session, `customize/`, `locales/`, the widget, the registry block and their tests and docs; never `models.ts`.
17.15 and 17.16 run after both.

### D16: simulated streaming (`server/models.ts`)

- [x] 17.1 `models.ts`, `resolveModel`: when the provider's cached catalog (the cache `checkModel` and `listModels` fill) has the model with `streaming: false`, return `wrapLanguageModel({ model, middleware: simulateStreamingMiddleware() })` (both from `ai`); read the cache only, never fetch or await it. For a provider with a `models` function (`groq`, `humain`) and no such entry, wrap with a fallback middleware whose `wrapStream` calls `doStream` and, on an `APICallError` 400 whose message or body matches `/non_stream_required|streaming is not supported/i`, adds `<provider>:<model>` to a process-lifetime set and serves the step once through `doGenerate`, simulated; every other error is rethrown unchanged. Models in the set are wrapped with simulated streaming from the start. The seven other providers are not wrapped. TSDoc on both, saying why
- [x] 17.2 `models.ts`, `checkModel`: replace the problem line "`<id>` does not support streaming, which the chat needs: pick another model." with "`<id>` does not stream; the chat simulates streaming, so its text arrives in one piece."; `status` stays `"ok"`
- [x] 17.3 `handler.ts` (only where `POST` resolves the model, not `onError`): if the model is resolved before the development wait for the catalog check (11.5), resolve it after, so in development the catalog decides on the first request; otherwise no change
- [x] 17.4 Docs: `docs/build/add-the-chat.mdx` ("Whichever model you pick must support **tool calling and streaming**", the Node catalog paragraph and the "what a model can do" bullet): tool calling is required; a model that does not stream works, its text arriving in one piece, tool calls and reasoning as usual. `docs/reference/chat/resolve-model.md`: the HUMAIN limits bullet ("must support tool calling and streaming") and the `checkModel` `problems` description (streaming is a note, not a failure)
- [x] 17.5 `test/models.test.ts` (fetch and SDK mocked; a `MockLanguageModelV3`-style model from `ai/test`, or a hand-written one): a catalog entry with `streaming: false` gives a wrapped model with the same `provider` and `modelId`, and `streamText` over it yields text, a tool call and reasoning from a `doGenerate` result; no catalog fetch from `resolveModel`; the fallback on 400 `non_stream_required` (body only, and message only) and on "Streaming is not supported" calls `doGenerate` once and the stream carries its parts; the next resolve of that model is simulated without calling `doStream`; a 400 with other text, a 401 and a 500 are rethrown and `doGenerate` is not called; a failing `doGenerate` after the fallback is not retried; a streaming `groq/` model and an `openai/` model are unchanged; the new `checkModel` note

### D17: 400 unknown model (`server/model-error.ts`)

- [x] 17.6 `model-error.ts`, `category()`: a 400 whose matched text (message plus body) matches `/unsupported model|model_not_found/i` gets the 404 sentence; `describe()` appends the development suggestion for it as for a 404
- [x] 17.7 `test/model-error.test.ts`: 400 `Unsupported model: humain-m3` (message only, body only) gives the model-not-offered sentence; 400 `model_not_found` the same; the development suggestion for it, and none in production; another 400 stays generic

### D18: error codes reach the widget

- [x] 17.8 `model-error.ts`: `ModelErrorDescription` gains `code` (the D18 table: `provider_limit`, `provider_auth`, `model_unavailable`, `request_too_large`, `rate_limited`, `busy`, `unknown`), `sentence` (the category sentence, redacted) and `detail?` (development only: `<status> <provider text>`, then ` Did you mean <id>?` when there is a suggestion; redacted); `message` and `log` keep their current text. Pick the code in the same place as the sentence, so the two never disagree
- [x] 17.9 `handler.ts`, the stream's `onError` only: return `` `Error [${code}]: ${sentence}` `` plus `` `\n${detail}` `` when there is a detail, through `mask`; the `NoSuchToolError` and `InvalidToolInputError` branches unchanged
- [x] 17.10 `adapter/wire.ts`: for an `error` chunk, parse `/^Error \[([a-z_]+)\]: ([^\n]*)(?:\n([\s\S]*))?$/` into `{ type: "error", error: <first line>, code: chatErrorCode(<code>), detail?: <rest> }`; text without the prefix yields `{ type: "error", error }` as today. `types.ts`: `detail?: string` on the error part, documented. Carry `detail` through the session (`session/run-agent.ts`, the reducer's error state) to `AgentChatError` (`session/use-agent-chat.ts`)
- [x] 17.11 `customize/types.ts` (`ChatErrorCode`), `customize/errors.ts` (`CHAT_ERROR_CODES`), `customize/en.ts`, `locales/ar.ts`, `locales/es.ts`: the four codes. English as in the D18 table. Arabic: `provider_auth` "رفض مزوّد الذكاء الاصطناعي مفتاح الخادم، لذا لا يستطيع المساعد الرد الآن."; `model_unavailable` "لا يوفّر مزوّد الذكاء الاصطناعي النموذج الذي ضُبط عليه هذا الموقع."; `provider_limit` "بلغ حساب مزوّد الذكاء الاصطناعي حدّ الاستخدام، لذا لا يستطيع المساعد الرد الآن."; `request_too_large` "هذه المحادثة أكبر مما يقبله مزوّد الذكاء الاصطناعي. ابدأ محادثة جديدة أو حاول بعد قليل.". Spanish: `provider_auth` "El proveedor de IA rechazó la clave del servidor, así que el asistente no puede responder ahora."; `model_unavailable` "El proveedor de IA no ofrece el modelo que este sitio tiene configurado."; `provider_limit` "La cuenta del proveedor de IA alcanzó su límite de uso, así que el asistente no puede responder ahora."; `request_too_large` "Esta conversación es demasiado grande para el proveedor de IA. Empieza una conversación nueva o vuelve a intentarlo en un momento." (a native speaker may refine the wording, not the meaning). `run-tracker.ts` and any other enumeration of codes follow `CHAT_ERROR_CODES`
- [x] 17.12 The widget: `components/AgentChat.tsx` and `registry/default/agent-chat/agent-chat.tsx` show `error.detail`, when present, under `error.text`, smaller and selectable (no browser-side development check: the server sends a detail only in development); copy the block to `examples/nextjs/components/web-agents/`. Every user-visible string still comes from the catalog (`no-hardcoded-strings` test): the detail is server text shown as is
- [x] 17.13 Tests: `test/model-error.test.ts` (each status to its code; `sentence`; `detail` in development only, with the suggestion last); `test/handler.test.ts` (a 401 streams `Error [provider_auth]: …`; development adds the detail line, production does not; a key in the detail is masked; the tool-error branches unchanged; an existing exact-text assertion on the old stream error is updated, the one intended exception to R-MODEL-10); `test/wire.test.ts` (prefix parsed into `code`, `error`, `detail`; an unknown code becomes `unknown`; text without the prefix has no code); `test/error-codes.test.ts` and `test/locales.test.ts` (the four codes in `CHAT_ERROR_CODES`, `en`, `ar`, `es`); `test/agent-chat.browser.test.tsx` (an Arabic chat shows `errors.provider_auth` for a `provider_auth` failure, and the detail line when one is sent); the registry test (block copies identical)
- [x] 17.14 Docs: `docs/reference/chat/chat-error-codes.md` (the four codes: when, English), `docs/more/chat-localization.mdx` (the codes a translation must cover), `docs/reference/chat/adapter-types.md` (the error part's `detail`), `docs/reference/chat/use-agent-chat.md` (`AgentChatError.detail`), `docs/reference/chat/create-chat-handler.md` (a model error reaches the stream as `Error [<code>]: <sentence>`, with a detail line in development only)

### After both

- [x] 17.15 `.changeset/`: extend this change's changeset with simulated streaming, the 400 unknown-model case and the four error codes; `CLAUDE.md` gotchas: a model that cannot stream is simulated (D16), and model errors reach the widget as `Error [<code>]: …` (D18); `pnpm check`
- [x] 17.16 Re-run the blocked manual checks with the real HUMAIN key: 15.3, 15.6, 15.8, 15.9, 15.11, 16.2, 16.5, against their "Revised" notes; tick them only when they pass
