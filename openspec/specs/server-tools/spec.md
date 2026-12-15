# server-tools Specification

## Purpose
Tools that run on the server: work that belongs there (a stock count, an order from a private API) with code that
never reaches the browser, called by the same agents that use page tools.

## Requirements

### Requirement: R-STOOL-1 A server tool is defined and registered on the server

`defineServerTool({ id, title, description, inputSchema, execute, confirm, display })` SHALL define a tool, and the
server's `tools` option SHALL register it. An id that collides with another server tool or a server-run skill tool
SHALL stop the server at start-up.

#### Scenario: Registering

- **WHEN** the server has `tools: [checkStock, refundOrder]` and `shopper` lists `"check_stock"`
- **THEN** the model on `shopper`'s requests is offered `check_stock` with the server's description and schema

#### Scenario: A duplicate id

- **WHEN** two server tools share the id `check_stock`
- **THEN** the server throws at start-up naming the id

### Requirement: R-STOOL-2 Agents name server tools by id and their code stays private

An agent SHALL name a server tool by its id. A server tool's code SHALL never reach the browser, and the model SHALL
see its description and schema from the server only. A page tool with a server tool's id SHALL be dropped.

#### Scenario: The page bundle

- **WHEN** the client bundle is searched for `check_stock`'s `execute`
- **THEN** it is not there; the only mention is the id in the agent's list

#### Scenario: A page tool with the same id

- **WHEN** the page offers a tool named `check_stock`
- **THEN** it is not offered to the model, and the server's tool is

### Requirement: R-STOOL-3 `execute` runs as the visitor

`execute(input, { request, session })` SHALL receive the input validated against `inputSchema`, the incoming
`Request` (with the visitor's cookies) and the session. Input that fails validation SHALL answer the model with
`Error [invalid_input]` and SHALL NOT call `execute`. A thrown error SHALL answer the model with a readable
`Error [code]: …` result and be logged redacted.

#### Scenario: Authorizing as the visitor

- **WHEN** `refund_order`'s `execute` reads the user from `request`'s cookies
- **THEN** it acts with that user's rights, not the server's

#### Scenario: Bad input

- **WHEN** the model calls `check_stock` with `{ slug: 3 }`
- **THEN** the model gets `Error [invalid_input]` and `execute` is not called

### Requirement: R-STOOL-4 The step goes on, within `maxSteps`

A server tool call SHALL run inside the same request, and the model step SHALL go on, as it does for skill tools
today. Each server tool step SHALL count against the agent's `maxSteps` (default 8); once they are spent, the model
SHALL get no tools and sum up.

#### Scenario: Server then page

- **WHEN** the model calls `check_stock` then `open_product`
- **THEN** `check_stock` runs on the server in the same request, and the stream ends at `open_product` for the page to run

#### Scenario: The budget

- **WHEN** an agent with `maxSteps: 2` makes a third tool call in one turn
- **THEN** that request offers no tools and the model answers in text

### Requirement: R-STOOL-5 A server tool's result stays sealed in the browser

The browser SHALL receive a server tool's output only as `{ sealed, display }`: `sealed` is the result encrypted and
signed with a key derived from the session secret and bound to the session and the call, with no server-side store;
`display` is the string `display(output)` returns. Without `display`, the chat SHALL show "✓ done". This follows
R-SKILL-4: the browser holds a skill's name, never its text.

#### Scenario: What the browser holds

- **WHEN** `check_stock` (with `display: (out) => \`${out.inStock} in stock\``) returns `{ slug, inStock: 12, costPrice: 4.1 }`
- **THEN** the stored message part is `{ "type": "tool-check_stock", "state": "output-available", "output": { "sealed": "v1.…", "display": "12 in stock" } }`, and `costPrice` appears nowhere in the browser

#### Scenario: No `display`

- **WHEN** a server tool has no `display`
- **THEN** its line in the chat reads "✓ done"

### Requirement: R-STOOL-9 The server opens sealed results and refuses edited ones

The server keeps no conversation; the browser sends it back each request. The server SHALL open each `sealed` result
and give the model the original output. An edited `sealed` SHALL fail the request with 400 and no model call. A
`sealed` from another session or an old secret SHALL reach the model as "the result is no longer available", and the
request SHALL succeed.

#### Scenario: The next request

- **WHEN** the conversation is sent back
- **THEN** the model receives `{ slug, inStock: 12, costPrice: 4.1 }`

#### Scenario: An edited result

- **WHEN** a script changes a character of `sealed` before the next request
- **THEN** the request answers 400 and no model is called

#### Scenario: A result from an expired session

- **WHEN** the conversation is restored after the session expired and a new one began
- **THEN** the model is told the earlier result is no longer available, and the request succeeds

### Requirement: R-STOOL-6 `confirm: true` asks the person first

A server tool with `confirm: true` SHALL NOT run when the model calls it. The server SHALL end the step with the call
pending and its input sealed; the chat SHALL show it as a waiting confirmation (`askConfirmation`, `awaiting-answer`)
with the tool's title and input; only the person's own click on Confirm SHALL send the approval; the next request
SHALL run `execute` with the sealed input. Decline SHALL give the model the decline result. A spoken "yes" SHALL
never confirm.

#### Scenario: Confirmed

- **WHEN** the model calls `refund_order` with `{ orderId: "1042" }` and the person clicks Confirm
- **THEN** the next request runs `execute` once with `{ orderId: "1042" }` and the model gets its result

#### Scenario: Declined

- **WHEN** the person clicks Decline
- **THEN** `execute` never runs and the model is told the person said no

#### Scenario: Input changed in the browser

- **WHEN** a script changes the pending call's input before the approval is sent
- **THEN** the request answers 400 and `execute` does not run

### Requirement: R-STOOL-7 On-device runs skip server tools and say so

With an on-device `llm`, server tool ids in an agent's `tools` SHALL be skipped, and the console SHALL name the
skipped tools once per agent (S1).

#### Scenario: An on-device turn

- **WHEN** `shopper` lists `"check_stock"` and runs on `createLocalLLM`
- **THEN** the model is not offered `check_stock` and the console says it was skipped because no server is in the loop

### Requirement: R-STOOL-8 The docs state the risk and the defaults

The server tools page SHALL say that a server tool runs with the server's access and that text on the page can steer
the model, and SHALL present the two defaults that keep this small: authorize inside `execute` from `request`, and
`confirm: true` for anything with an effect.

#### Scenario: The page

- **WHEN** a developer reads the server tools page
- **THEN** it shows `requireUser(request)` in `execute` and a `confirm: true` tool before any other example
