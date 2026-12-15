# chat-model-selection Specification

## Purpose
Which model a chat uses: providers and models are written only on the server, under names; the chat picks a name;
`llm` is only for a model on the device. A misspelt name never fails quietly.

## Requirements

### Requirement: R-CMODEL-1 The server defines models under names

`models` SHALL map names the app chooses to `{ provider, model }`. The first entry SHALL be the default. Each entry's
provider and model id SHALL be checked at start-up as model ids are today (R-MODEL-11, R-MODEL-13), and a provider
that does not exist SHALL stop the server with a suggestion.

#### Scenario: Two models

- **WHEN** `models: { fast: { provider: "openai", model: "luna-5.6" }, smart: { provider: "anthropic", model: "claude-sonnet-5-5" } }`
- **THEN** `fast` is the default and the manifest lists `fast` and `smart`

#### Scenario: A misspelt provider

- **WHEN** an entry has `provider: "openaii"`
- **THEN** the server throws at start-up: `Unknown provider "openaii". Did you mean "openai"?`

### Requirement: R-CMODEL-2 The chat picks a server model by name

`model` on `AgentChat`, `useAgentChat` and `useWebAgent` SHALL take one server model name, or a list of names for a
switcher whose first item is selected. Without `model`, the chat SHALL use the server's default. The request SHALL
carry the name, never a provider or a model id.

#### Scenario: The default

- **WHEN** `<AgentChat agent={shopper} />`
- **THEN** requests use the server's first model and no switcher is shown

#### Scenario: One name

- **WHEN** `<AgentChat agent={shopper} model="smart" />`
- **THEN** requests carry `smart`

#### Scenario: A switcher

- **WHEN** `<AgentChat agent={shopper} model={["fast", "smart"]} />`
- **THEN** the chat shows a switcher with both names and sends the one selected

### Requirement: R-CMODEL-3 A misspelt name is caught three times

A model name the server does not define SHALL be caught: at type-check when the app registers the server's type
(R-CMODEL-4); at page load, where the chat SHALL show the error, disable sending, and log the server's names to the
console; and by the server, which SHALL answer `400 model_not_allowed` listing the allowed names.

#### Scenario: In the editor

- **WHEN** the server type is registered and the app writes `model="smrt"`
- **THEN** type-checking fails with `Type '"smrt"' is not assignable to type '"fast" | "smart"'.`

#### Scenario: At page load

- **WHEN** the type is not registered and the manifest does not list `smrt`
- **THEN** before the first message the chat shows the error, sending is disabled, and the console lists `fast` and `smart`

#### Scenario: Any caller

- **WHEN** a request names `smrt`
- **THEN** the answer is `400 model_not_allowed` with the allowed names, and no model is called

### Requirement: R-CMODEL-4 Model names can be typed from the server

An app SHALL be able to declare, in one type-only line, `interface Register { server: typeof import("…").default }`
in the `@webmcp-agents/client` module, after which `model` accepts only the server's names. No server code SHALL
reach the browser through it. Without the declaration, `model` SHALL accept any string.

#### Scenario: The declaration

- **WHEN** `src/webmcp-agents.d.ts` declares `Register` with the server file's default export
- **THEN** `model` completes `fast` and `smart`, and the client bundle holds no code from the server file

### Requirement: R-CMODEL-5 `llm` is only for a model on the device

`llm` SHALL take an on-device model created by `createLocalLLM({ model })` from `@webmcp-agents/client/local`, which
SHALL use the instructions of the agent object the chat already has. `llm` alone SHALL run on the device only;
`model` and `llm` together SHALL give a switcher between the server names and the on-device model.

#### Scenario: On the device only

- **WHEN** `<AgentChat agent={shopper} llm={createLocalLLM({ model: "onnx-community/Qwen3-1.7B-ONNX" })} />`
- **THEN** the model runs in the browser with `shopper`'s instructions and the manifest is not needed to chat

#### Scenario: A switcher across both

- **WHEN** `<AgentChat agent={shopper} model="fast" llm={local} />`
- **THEN** the switcher offers `fast` and the on-device model

### Requirement: R-CMODEL-6 The chat takes no adapters

`AgentChat`, `useAgentChat` and `useWebAgent` SHALL have no `adapter` or `adapters` prop: the server adapter is
implied by the provider, and `llm` covers the device.

#### Scenario: The props

- **WHEN** an app passes `adapters` to `AgentChat`
- **THEN** it is a type error
