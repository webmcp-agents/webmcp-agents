# Spec Delta

## ADDED Requirements

### Requirement: R-EXP-8 The agent server serves the relay and the browser finds it

With the server's `telemetry` option set, the relay SHALL be served at `/telemetry` under the server's base path, with
every rule of R-EXP-4. `<ObserveAgents />` and `observeAgents()` SHALL send to it, derived from the provider's
`endpoint`, with no URL given. The semantic-convention constants SHALL be exported from `client/telemetry/semconv`
only.

#### Scenario: No route file

- **WHEN** the server has `telemetry: { serviceName: "field-store-nextjs" }` and the page renders `<ObserveAgents />`
- **THEN** browser spans are posted to `/api/agents/telemetry` and join the server's trace, with no relay route written by the app

#### Scenario: Telemetry off on the server

- **WHEN** the server has no `telemetry` option
- **THEN** the manifest says so and `<ObserveAgents />` sends nothing

#### Scenario: The constants

- **WHEN** an app imports `ATTR_*` constants
- **THEN** they come from `@webmcp-agents/client/telemetry/semconv`, and `client/telemetry` does not export them
