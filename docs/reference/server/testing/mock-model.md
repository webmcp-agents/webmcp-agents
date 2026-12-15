---
description: "A scripted AI SDK model for createWebMCPAgentServer: no provider key, no network."
---

# `mockModel`

A model (`MockLanguageModelV4` from `ai/test`) that plays steps, one per call, for `createWebMCPAgentServer({ models: { default: model } })`. `model.calls[n]` is what call `n` was offered (`tools`) and sent (`prompt`).

## Import

```ts
import { mockModel, text, toolCall } from "@webmcp-agents/server/testing";
```

## Example

<include meta='title="endpoint.test.ts"'>/_examples/testing/endpoint.test.ts</include>

## Options

`mockModel(steps)`.

| Name | Type | Default | Description |
|---|---|---|---|
| `steps` | `StepInput[]` | required | The steps, one per model call; the last repeats. `[]`: a model that must never be called. |

## Returns

A `MockModel`: the model, with `calls`.

## Notes

It takes the same steps as [`mockAdapter`](../../client/testing/mock-adapter.md). `mockModel([])` is a model that must never be called: a call fails with a sentence. The `./server` entry needs `ai`: importing it without `ai` fails with a sentence naming it.

### `MockModelCall`

What the model was sent on one call (`model.calls`): the tools it was offered and the prompt. `StepCall` and `StepError` are the same as [`mockAdapter`](../../client/testing/mock-adapter.md)'s.

## See also

- [`chatRequest`](./server-requests.md)
- [`loadSkill`, `readSkillFile`](./skills.md): steps that load a skill
- [`createWebMCPAgentServer`](/reference/server/create-web-mcp-agent-server)
