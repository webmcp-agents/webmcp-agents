# Spec Delta

## MODIFIED Requirements

### Requirement: R-MODEL-9 Provider keys never leave the server

Provider keys SHALL never leave the server. The server SHALL call its `onSecret(value)` hook with each key value it reads, so a framework can taint it without app code that rebuilds model or key logic.

#### Scenario: A provider echoes the key

- **WHEN** a provider's error text contains the value of `HUMAIN_NODE_API_KEY`, `GROQ_API_KEY` or any other provider's key
- **THEN** the chat message, the 503 body and the server log show `[REDACTED]` in its place

#### Scenario: Vite dev

- **WHEN** `HUMAIN_NODE_API_KEY` or `GROQ_API_KEY` is in `.env.local`
- **THEN** the server file run by the Vite plugin receives it; a `VITE_HUMAIN_NODE_API_KEY` or `VITE_GROQ_API_KEY` stops `vite dev` with the existing secret-guard error

#### Scenario: The client bundle

- **WHEN** the packages are built
- **THEN** no `client` entry contains an `@ai-sdk/` import other than the realtime provider packages it loads on demand, and no provider base URL

#### Scenario: The Next.js example

- **WHEN** a server model uses `humain` or `groq` and that key is set, and the server has `onSecret: (value) => taint(…, process, value)`
- **THEN** the key's value is tainted, so passing it to a client component is a runtime error, and the example has no `env.server.ts`

### Requirement: R-MODEL-12 Editors suggest known ids

Every public option that takes a model id SHALL be typed so editors suggest known ids: the `model` of each entry in the server's `models` SHALL complete the `KnownModelId` members for its `provider`, and accept any other string.

#### Scenario: Completion

- **WHEN** a developer types `models: { fast: { provider: "groq", model: "" } }` in `createWebMCPAgentServer` in a TypeScript-aware editor
- **THEN** the completion list holds the `KnownModelId` members for `groq`, including the four production ids

#### Scenario: An id that is not listed

- **WHEN** the string is any other value, such as a `humain` id
- **THEN** it type-checks

#### Scenario: No provider package installed

- **WHEN** a consumer has neither `@ai-sdk/groq` nor `@ai-sdk/openai-compatible` installed
- **THEN** the package's types still resolve without `skipLibCheck`

### Requirement: R-MODEL-14 A mistyped model is checked against the provider's list

For providers with a catalog (`groq` and `humain` in this change), the system SHALL tell the developer when a model id is not in the list for their key, suggest the closest ids, and report capability mismatches, without ever refusing or delaying a production request.

#### Scenario: Listing

- **WHEN** `listModels("humain", env)` or `listModels("groq", env)` is called with the key set
- **THEN** it resolves to the ids that key can use, each prefixed with the provider

#### Scenario: A near miss

- **WHEN** the server checks `groq/llama-3.3-70b` and the list holds `llama-3.3-70b-versatile`
- **THEN** the result is unknown and the first suggestion is `groq/llama-3.3-70b-versatile`

#### Scenario: A missing vendor segment

- **WHEN** the id is `groq/gpt-oss-120b`
- **THEN** the first suggestion is `groq/openai/gpt-oss-120b`

#### Scenario: A listed id

- **WHEN** the id is in the list
- **THEN** the result is ok with no suggestions

#### Scenario: A capability mismatch on HUMAIN

- **WHEN** the listed model reports no function calling, no streaming, no Chat Completions format, or an output cap below the configured `maxOutputTokens`
- **THEN** one sentence per mismatch is reported, and the result stays ok

#### Scenario: No catalog, no key, or a failed fetch

- **WHEN** the provider has no `models` function, the key is missing, or the fetch fails or exceeds its timeout
- **THEN** the result is unverified, nothing is printed, and nothing throws

#### Scenario: Vite dev start

- **WHEN** `vite dev` starts with the `webMCPAgents` plugin and a server model whose check is unknown or has problems
- **THEN** the terminal shows one warning naming the model, up to three suggestions and each problem

#### Scenario: First use on the server

- **WHEN** the server first resolves an id with a given key
- **THEN** the check runs once; an unknown result or a problem is logged once; later requests with that id and key do not fetch or log again within the cache lifetime

#### Scenario: The request still goes out

- **WHEN** the check says unknown
- **THEN** the model call is made anyway and the provider's answer decides the outcome

#### Scenario: The suggestion in the chat, in development

- **WHEN** the provider answers 404 for the model and `NODE_ENV` is not `production`
- **THEN** the chat's error text ends with `Did you mean <first suggestion>?`

#### Scenario: Production

- **WHEN** `NODE_ENV` is `production`
- **THEN** the check is never awaited before a model call, and no suggestion or catalog entry appears in any response body or stream
