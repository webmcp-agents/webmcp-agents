---
"@webmcp-agents/chat": minor
---

Two new model providers in `@webmcp-agents/chat/server`:

- **HUMAIN Node.** `WEB_AGENTS_MODEL=humain/<model-id>` with `HUMAIN_NODE_API_KEY`, through the optional peer `@ai-sdk/openai-compatible` (`>=3`). `listModels("humain", env)` shows the ids your key can use.
- **Groq.** `WEB_AGENTS_MODEL=groq/<model-id>` (for example `groq/openai/gpt-oss-120b`) with `GROQ_API_KEY`, through the optional peer `@ai-sdk/groq` (`>=4`).

Both keys stay on the server, like every other provider's. Nothing is breaking; the client bundle does not change.

Fixes that come with them:

- **Gateway flag.** `ProviderSpec` gains `gateway?: boolean` (default `true`). `openrouter/`, `groq/` and `humain/` ids set it to `false`, so with only an AI Gateway key they report their own missing key instead of rerouting to a gateway that does not know those ids.
- **Model-aware reasoning.** `ProviderSpec.reasoning(level, model?)` takes the model id. Groq's GPT-OSS models get `reasoningEffort`, Qwen models also get `reasoningFormat: "parsed"`, and other Groq and HUMAIN models get no reasoning option, so the default `"low"` effort can no longer fail every request on a model that rejects it.
- **Display names.** Hosted and open-weight ids read as names in the chat (`groq/openai/gpt-oss-120b` shows as "GPT-OSS 120B via Groq").
- **Clearer provider errors.** A usage cap or spending limit and a request that is too large (413) each get their own sentence instead of the generic failure.
- **Models that cannot stream.** A `groq/` or `humain/` model that does not stream (its catalog entry says so, or the provider answers a streamed request with 400 `non_stream_required`) gets simulated streaming: the turn works, its text arrives in one piece, and tool calls and reasoning arrive as usual. `checkModel` reports it as a note, not a failure.
- **400 "Unsupported model".** HUMAIN's 400 for an id the key cannot use counts as a model the provider does not offer, like a 404: the same sentence, and in development the same "did you mean".
- **Error codes in the chat.** A model failure reaches the widget as `Error [<code>]: <sentence>` instead of plain text, so the chat shows the translated text for it instead of "Something went wrong". Four new codes, with English, Arabic and Spanish text: `provider_auth`, `model_unavailable`, `provider_limit`, `request_too_large`. In development a second line (the status, the provider's text and any suggestion) arrives as the error part's new `detail` (`AgentChatError.detail`), shown under the text; production never sends it. A page with a full custom `errors` catalog shows English for the four codes until it adds them.
- **Request id in the log.** The server log names the provider's request id for a failed call, so a support ticket can quote it; the chat never shows it.
- **Key masking.** The server's own provider keys are replaced with `[REDACTED]` in the handler's error messages and logs, even when a provider echoes one back.

Model ids are easier to get right:

- **`ModelId`.** `createChatHandler({ model })`, `defineWebAgent({ model })`, `resolveModel` and `modelAvailability` take `ModelId` (from `/server` and `/agent`), so the editor suggests known ids while any string still type-checks.
- **Prefix hint.** A mistyped or unknown provider prefix (`humian/`, `grok/`, `claude/`) and a bare id that is not Claude's get a "did you mean" in the availability message.
- **`listModels` / `checkModel`.** Check an id against the provider's own model list (Groq and HUMAIN for now): `vite dev` and the server log warn once with the closest ids, and in development the chat suggests one when the provider answers that it does not offer the model. The check never refuses a request.
