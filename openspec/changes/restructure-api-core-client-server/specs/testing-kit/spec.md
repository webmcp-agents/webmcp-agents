# Spec Delta

## MODIFIED Requirements

### Requirement: R-TEST-1 The kit is built on Vitest
The testing kit (`core/testing`, `client/testing`, `server/testing`) SHALL be built on Vitest: fixtures through
`test.extend`, matchers through `expect.extend` with types, and mocks as `vi.fn`. Vitest 4 or later SHALL be its one
required peer; every other peer SHALL be optional.

#### Scenario: Fixtures arrive by destructuring
- **WHEN** a test written with the kit's `test` destructures `tools`, `events`, `user` and `mount`
- **THEN** each is set up before the test and torn down after it

#### Scenario: Fixtures are lazy
- **WHEN** a Node test destructures no fixture
- **THEN** no browser fixture is set up and the test runs in the Node environment

#### Scenario: Matchers are typed
- **WHEN** a TypeScript test calls `expect(result).toBeToolResult()` after registering the matchers
- **THEN** it type-checks with no cast, and a misspelled matcher name is a type error

#### Scenario: A mock is a spy
- **WHEN** a test registers `tools.mock("add_to_cart", impl)` and the tool is called
- **THEN** the returned mock answers `toHaveBeenCalledWith` and accepts `mockResolvedValueOnce`

#### Scenario: A missing optional peer
- **WHEN** a test imports `client/testing` and React is not installed
- **THEN** the import fails with one sentence naming the package to install

### Requirement: R-TEST-7 No runtime package imports the kit
No runtime entry SHALL import a testing entry (`core/testing`, `client/testing`, `server/testing`). Bundle budgets
SHALL be unchanged by the testing entries' existence.

#### Scenario: An import slips in
- **WHEN** a runtime source file imports from a testing entry
- **THEN** the lint step fails and names the file

#### Scenario: Budgets
- **WHEN** the size scripts run
- **THEN** every runtime entry's measurement is within its budget and includes no testing code

## ADDED Requirements

### Requirement: R-TEST-11 The kit is split by where the code under test runs
The kit SHALL be three entries (O1): `core/testing` (`test`, `fakeUser`, `mockTool`, `callTool`, `fixture`, the
matchers), `client/testing` (`renderChat`, `recordRuns`, `mockVoice`, `mockSpeaker`) and `server/testing`
(`mockModel` and its script steps). A server test SHALL need no browser dependency, and core's tests SHALL run without
any package having been built.

#### Scenario: A server test
- **WHEN** a Node test imports `mockModel` from `@webmcp-agents/server/testing` and drives `createWebMCPAgentServer`
- **THEN** it runs with no React, DOM or Playwright installed

#### Scenario: No build cycle
- **WHEN** `pnpm turbo run test` runs from a clean checkout
- **THEN** core's tests run without any package having been built first
