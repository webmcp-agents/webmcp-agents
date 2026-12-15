# agent-definition Specification

## Purpose
Who owns agents and the tools they may use: agents and page tools are written on the client, used visually with the
cursor, and the server registers the same objects as the trusted copy, so one list decides what an agent can call.

## Requirements

### Requirement: R-AGENT-1 Agents are written on the client, in one place

`defineWebAgent` SHALL be exported from `@webmcp-agents/core/agent` only. An agent SHALL be plain data that the
browser and a server can both import: its module SHALL touch no DOM at import time and import nothing server-only.

#### Scenario: One module, both sides

- **WHEN** `agents.ts` defines `shopper` and both the page and the server file import it
- **THEN** both get the same object, the page bundle contains no server code, and the server starts without a DOM

#### Scenario: One import path

- **WHEN** a developer looks for `defineWebAgent`
- **THEN** it is exported by `core/agent` and by no other entry

### Requirement: R-AGENT-2 An agent's tools are a list

`tools` SHALL be a list whose items are `WebTool` objects (from `defineWebTool`), page tool ids, or server tool ids.
A function SHALL be rejected (T1), so the server can read the list.

#### Scenario: Mixed items

- **WHEN** `tools: [tools.openProduct, "add_to_cart", "check_stock"]`
- **THEN** the agent may use `open_product` and `add_to_cart` on the page and `check_stock` on the server

#### Scenario: A filter function

- **WHEN** `tools` is a function
- **THEN** it is a type error, and `defineWebAgent` throws naming the agent

### Requirement: R-AGENT-3 The server registers the same agents

The server SHALL take the agent objects in `agents` (and their sub-agents) as the trusted copy of their instructions.
A request SHALL name an agent by id only; instructions, tools or skills in a request body SHALL be ignored, and an
unknown id SHALL answer 400.

#### Scenario: Instructions in the request

- **WHEN** a request for `shopper` carries instructions of its own
- **THEN** the model gets the instructions of the server's `shopper` object

#### Scenario: An agent the server does not know

- **WHEN** a request names `admin`, which no registered agent is or contains
- **THEN** the answer is 400 and no model is called

### Requirement: R-AGENT-4 The agent's list is the allowlist

The page tools offered to the model on a request SHALL be those the page offers that the request's agent lists, and
no other. A tool listed as a `WebTool` object SHALL be offered with the object's own description and input schema,
whatever the page sends. A tool listed by id SHALL be offered with the page's description and schema, capped in
size. A call to anything else SHALL answer `Error [unavailable]`. The server SHALL take no separate tool allowlist.

#### Scenario: A pinned description

- **WHEN** `shopper` lists `tools.openProduct` and the page sends `open_product` with a different description
- **THEN** the model sees the description from `tools.openProduct`

#### Scenario: A tool the agent does not list

- **WHEN** the page offers `checkout` and `shopper` does not list it
- **THEN** `checkout` is not offered on `shopper`'s requests

#### Scenario: No `allowedTools`

- **WHEN** the ecommerce example moves to `createWebMCPAgentServer`
- **THEN** its `allowedTools` list is deleted and the allowed tools are unchanged

### Requirement: R-AGENT-5 No agents means every page tool

When no agent is registered, the model SHALL be offered every page tool the page sends, as `createChatHandler` does
by default, and the server SHALL log in development:
`[webmcp-agents] No agents registered: the model can use every page tool.`

#### Scenario: A server with models only

- **WHEN** `createWebMCPAgentServer({ models: { fast: … } })` serves a page that offers five tools
- **THEN** the model is offered all five, and development logs the line once

### Requirement: R-AGENT-6 Sub-agents run in the browser

An agent's `agents` SHALL become `delegate_to_<id>` tools run by the browser's loop as nested runs. Each step of a
sub-agent SHALL be its own request under the sub-agent's id, so the server applies that agent's instructions and
tools.

#### Scenario: Delegating

- **WHEN** `shopper` has `agents: [checkout]` and the model calls `delegate_to_checkout`
- **THEN** the browser runs `checkout`, its requests carry `checkout`'s id, and the server uses `checkout`'s tools

### Requirement: R-AGENT-7 An on-device agent needs no server

With an on-device `llm`, an agent and its page tools SHALL be the whole app: no request SHALL go to a server.

#### Scenario: On the device

- **WHEN** `<AgentChat agent={shopper} llm={local} />` runs a turn that calls two page tools
- **THEN** the turn makes no request to `/api/agents`

### Requirement: R-AGENT-8 An agent's own model is a server model's name

An agent's optional `model` SHALL name one of the server's `models`; the server SHALL refuse to start when a
registered agent names a model it does not define, naming the agent and the defined names.

#### Scenario: A known name

- **WHEN** `checkout` has `model: "smart"` and the server defines `smart`
- **THEN** `checkout`'s requests use `smart` whatever the chat's selection

#### Scenario: An unknown name

- **WHEN** an agent has `model: "smrt"`
- **THEN** the server throws at start-up naming the agent, `smrt`, and the defined names
