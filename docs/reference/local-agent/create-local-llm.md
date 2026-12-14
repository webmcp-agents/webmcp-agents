---
description: "A model that runs in the visitor's browser, for the chat's llm: Chrome's built-in model (Prompt API) or a small model run by transformers.js in a Web Worker."
---

# `createLocalLLM`

A model that runs in the visitor's browser, for the chat's `llm`: Chrome's built-in model (Prompt API) or a small model run by transformers.js in a Web Worker. Reach for it to offer an assistant that needs no server and no API key, and where nothing the person types leaves the device. It uses the instructions of the agent the chat already has.

## Import

```ts
import { createLocalLLM, DEFAULT_MODEL } from "@webmcp-agents/local-agent";
import type { LocalLLM, LocalLLMOptions } from "@webmcp-agents/local-agent";
```

## Example

The on-device model beside a model of the agent server: `<AgentChat>` shows a switcher between them, and both follow the same agent.

<include meta='title="components/chat.tsx"'>/_examples/shared/reference/local-agent/create-local-llm.tsx</include>

## Options

`createLocalLLM(options?)` takes a `LocalLLMOptions`; every option is optional.

| Name | Type | Default | Description |
|---|---|---|---|
| `model` | `string` | Qwen3 0.6B ONNX (`DEFAULT_MODEL`) | The transformers.js model id to start with, passed to the default transformers provider. Ignored with `providers`. |
| `models` | `readonly string[]` | `[model]` | The models the person may pick from in the chat, each shown with its brief, its size and whether it is already on the device. Ignored with `providers`. |
| `dtype` | `"q4f16" \| "q4"` | `q4f16` on WebGPU with f16 shaders, else `q4` | Quantization, passed to the default transformers provider. Ignored with `providers`. |
| `worker` | `Worker \| (() => Worker)` | the package's own worker | The transformers.js worker, for a bundler that cannot resolve the package's own (see [`/worker`](./worker.md)). Ignored with `providers`. |
| `providers` | `LocalProvider[]` | `[createPromptApiProvider(), createTransformersProvider({ model, models, dtype, worker })]` | The engines to try, in order; the first one that is ready wins. Pass your own to change the order, drop one, or plug in another engine (see [provider types](./provider-types.md)). |
| `maxSteps` | `number` | `6` | Model steps per user message. The agent's own `maxSteps` wins. |
| `stepTimeoutMs` | `number` | `60000` | Time limit per generation, in ms. A model that takes longer ends the run with a message. |
| `label` | `string` | `"On-device"` | The model's name in the chat's switcher. |

## Returns

A `LocalLLM`, an [`AgentAdapter`](../chat/adapter-types.md#agentadapter) with `id: "local"`: pass it as `llm` to [`<AgentChat>`](../chat/agent-chat.md), [`useAgentChat`](../chat/use-agent-chat.md) or [`useWebAgent`](../chat/use-web-agent.md), or as `adapter` to `agent.invoke`. Alone, the chat runs on the device only; beside `model`, the switcher offers the server's models first, then this one.

Its status, download and cached flow, and the fallback from Chrome's built-in model to transformers.js are those of [`createLocalAdapter`](./create-local-adapter.md#download-and-cached-flow), the earlier form.

## Notes

- Create it once per page, outside any component: it holds the model, and the chat keys its status on the object.
- Nothing downloads until the person clicks Download in the chat's card, which shows the size.
- The instructions are the agent's ([`defineWebAgent`](../chat/define-web-agent.md)); there is no `instructions` option. Keep them short: every token counts against a small model's prompt.
- An agent's server tools are skipped on the device, and the console says so once.
- With Vite, exclude the package from pre-bundling and use ES workers (see [`/worker`](./worker.md)).
- 0.6B to 1.7B models handle one explicit action well and multi-step plans poorly. Offer a server model next to it.
- `createLocalAdapter({ instructions })` in `adapters` is the earlier form: it still works and warns ([Migration](../../more/migration.mdx#create-local-adapter)).

## See also

- [On-device agent](../../more/on-device-agent.mdx), the page that teaches it
- [`<AgentChat>`](../chat/agent-chat.md) (`model`, `llm`)
- [`runLocalAgent`](./run-local-agent.md), what a run does
- [`createTransformersProvider`](./create-transformers-provider.md) and [`createPromptApiProvider`](./create-prompt-api-provider.md)
- [Provider types](./provider-types.md)
