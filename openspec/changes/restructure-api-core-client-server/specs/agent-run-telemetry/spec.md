# Spec Delta

## ADDED Requirements

### Requirement: R-RUN-5 Run events and step requests carry where tools run
Every `tool` run event SHALL carry `runsOn` (`"page"` or `"server"`). Step requests to a server built with
`createWebMCPAgentServer` SHALL go to its `/chat` route, with the same `trace` fields and `traceparent` as today.
Through phases 1 and 2, an older chat and a newer one SHALL keep working with either kind of server: a field one side
does not know SHALL be ignored, and a missing one SHALL be accepted.

#### Scenario: A server tool in the run
- **WHEN** a run calls `check_stock` on the server and `open_product` on the page
- **THEN** `onAgentRun` receives two `tool` events with `runsOn` `"server"` and `"page"`, in call order

#### Scenario: The new route
- **WHEN** a run takes two steps against `createWebMCPAgentServer` mounted at `/api/agents`
- **THEN** both requests go to `/api/agents/chat` and share one `conversation` and one `run`

#### Scenario: An older chat, a newer server
- **WHEN** a phase 1 chat (with `createCloudAdapter({ api: "/api/agents/chat" })`) talks to the new server
- **THEN** it works, and its run events have no `runsOn` for calls it cannot place

#### Scenario: A newer chat, an older handler
- **WHEN** a phase 2 chat talks to `createChatHandler`
- **THEN** it works, and every tool event says `runsOn: "page"`
