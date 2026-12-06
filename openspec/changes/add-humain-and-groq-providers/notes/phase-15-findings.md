# Phase 15 findings: manual checks with a real HUMAIN key

Recorded on 2026-12-06 from the manual checks of task group 15 (commit `13365a3`, which ticked 15.4, 15.7 and 15.10
only). No key value appears here or in any commit. These findings motivate decisions D16 to D18 in `design.md`,
requirements R-MODEL-15 to R-MODEL-17 in `specs/model-providers/spec.md`, and task group 17 in `tasks.md`.

| # | Observed | Plan assumed | Code at the time | Decision |
| --- | --- | --- | --- | --- |
| 1 | The key's `GET /v1/models` lists one model, `humain-m3-preview`, with `node.supports_streaming: false`. A streamed `POST /chat/completions` answers 400 `{"code":"non_stream_required","message":"Streaming is not supported"}`. The same request with `stream: false` works: it returns a `get_cart` tool call and `reasoning_content`. Every chat turn on HUMAIN fails, so 15.3, 15.6 and 15.11 are blocked | A model without streaming is a documented limit (Edge cases, "Requests and streaming") | The handler always streams; `checkModel` reports "does not support streaming, which the chat needs" (`packages/chat/src/server/models.ts:535`, catalog field read at `:196`) | D16 |
| 2 | An id the key cannot use (`humain/humain-m3`) gets **400** `Unsupported model: humain-m3`. The chat shows the generic sentence and, in development, no suggestion; the startup warning does suggest `humain/humain-m3-preview` | Node answers 404 `model_not_found` (Provider facts; Edge cases, "Model ids") | `category()` maps only 404 to the model-not-offered sentence (`packages/chat/src/server/model-error.ts:65`); the development suggestion is tied to 404 (`:102`) | D17 |
| 3 | Every model error reads "Something went wrong. Try again." in the widget, whatever the server wrote. 15.8 ("the chat shows the key-rejected sentence") cannot pass as written | The chat shows the server's category sentence | The widget picks its text by error code only (`packages/chat/src/customize/errors.ts:44`, `session/use-agent-chat.ts:190`); the handler's stream `onError` returns plain text (`packages/chat/src/server/handler.ts` ~544–553); `adapter/wire.ts:205` yields the error part without a code, so `chatErrorCode(undefined)` is `unknown`. Pre-existing, not introduced by this change | D18 |
| 4 | `examples/ecommerce/.env.local` has an inline ` # …` comment after the key | n/a | dotenv strips it | None |
