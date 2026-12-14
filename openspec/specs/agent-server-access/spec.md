# agent-server-access Specification

## Purpose
Who may use the server and how much: a session token on by default, an optional challenge against bots that names no
vendor, origin and rate limits, a daily budget, and a store the app writes against its own database.

## Requirements

### Requirement: R-ACC-1 A session token is on by default

The server SHALL issue a session on the manifest `GET`, in an httpOnly cookie signed with
`WEB_AGENTS_SESSION_SECRET` (HMAC, no server-side store), scoped to the server's base path, lasting 30 minutes without
a request and one day at most (`ttl`, `maxAge`). Every `POST` without a valid session SHALL answer
`401 session_required`. A session SHALL grant calls to this server's routes for the agents and models it allows, and
never a provider key. The browser SHALL need no code for it.

#### Scenario: The first request

- **WHEN** a page loads and the chat reads the manifest
- **THEN** the response sets an httpOnly cookie that page scripts cannot read, and later posts to `/chat`, `/transcribe`, `/speech`, `/realtime` and `/telemetry` carry it

#### Scenario: No session

- **WHEN** a script posts to `/api/agents/chat` without the cookie
- **THEN** the answer is `401 session_required` and no model is called

#### Scenario: Idle and maximum life

- **WHEN** 30 minutes pass without a request, or a day passes since the session began
- **THEN** the next `POST` answers `401 session_required` and the chat starts a new session through the manifest

#### Scenario: No app code

- **WHEN** an app writes `createWebMCPAgentServer({ agents: [shopper] })` and `<AgentChat agent={shopper} />`
- **THEN** sessions work with nothing else written in the server or the browser

### Requirement: R-ACC-2 The secret is required in production

The secret SHALL default to `WEB_AGENTS_SESSION_SECRET`. When `NODE_ENV` is `production` and no secret is set,
`createWebMCPAgentServer` SHALL throw at start-up naming the variable. In development it SHALL use a random key for
the process and log one line saying so.

#### Scenario: Production without a secret

- **WHEN** the server starts with `NODE_ENV=production` and no `WEB_AGENTS_SESSION_SECRET`
- **THEN** it throws an error naming `WEB_AGENTS_SESSION_SECRET`, before serving any request

#### Scenario: Development

- **WHEN** the same server starts in development
- **THEN** it serves requests with a random key and logs one line that sessions reset on restart

### Requirement: R-ACC-3 A challenge is optional and names no vendor

`session.challenge` SHALL take `public` (sent to the browser in the manifest) and `verify(token, req)` (app code).
When it is set, a session SHALL be issued only after `verify` accepts the token the browser sends; the provider's
`challenge(publicConfig)` prop SHALL produce that token. No option, header or export SHALL name a challenge vendor.

#### Scenario: A challenge passes

- **WHEN** the server has `challenge: { public: { siteKey }, verify }` and the provider has `challenge={({ siteKey }) => getToken(siteKey)}`
- **THEN** the browser gets the site key from the manifest, sends the token, `verify` accepts it, and the session is issued

#### Scenario: A challenge fails

- **WHEN** `verify` returns `false`
- **THEN** no session is issued, posts answer `401 session_required`, and the chat says it could not start a session

#### Scenario: Required but not wired in the page

- **WHEN** the manifest carries a challenge and the provider has no `challenge` prop
- **THEN** the console names the missing prop, and the chat says it could not start a session

#### Scenario: No challenge

- **WHEN** `session.challenge` is not set
- **THEN** the manifest has no `challenge` and the page needs no `challenge` prop

### Requirement: R-ACC-4 Limits are options

`limits` SHALL take `origin` (`"same"` refuses a cross-site request), `perMinute` and `perDay` (per visitor),
`perSession`, and `daily` (the whole site). A request over a limit SHALL answer 429 with `Retry-After` and no model
or provider call. Without `limits`, no limit SHALL apply.

#### Scenario: Cross-site

- **WHEN** `limits.origin` is `"same"` and a request's `Origin` is another site
- **THEN** it answers 403 before any other work

#### Scenario: A visitor over the minute

- **WHEN** `perMinute: 30` and a visitor sends a 31st request within a minute
- **THEN** it answers 429 with `Retry-After`, and other visitors are served

#### Scenario: The daily budget

- **WHEN** `daily: 3000` and the site has served 3000 requests today
- **THEN** every visitor's next request answers 429 until the window resets

#### Scenario: A long session

- **WHEN** `perSession: 150` and one session sends its 151st request
- **THEN** it answers 429 even though the visitor's minute and day limits are not reached

### Requirement: R-ACC-5 Limits count in a store the app owns

`limits.store` SHALL be a `LimitStore` with one method, `hit(key, limit, windowMs)`, resolving `{ ok }`. The default
SHALL be in memory, per server instance, and the docs SHALL say so. The packages SHALL have no database dependency.
When the store throws, the request SHALL be served and the error logged once.

#### Scenario: The app's database

- **WHEN** the app passes a store whose `hit` increments a key in its own database
- **THEN** every limit counts through it, across all of the app's instances

#### Scenario: The store fails

- **WHEN** `hit` rejects
- **THEN** the request is served and the server log names the failure once

#### Scenario: No vendor dependency

- **WHEN** the published packages' dependencies are listed
- **THEN** none is a database or key-value client

### Requirement: R-ACC-6 `guard` covers anything else

`guard(req)` SHALL run on every request after the origin check and before the session check, and a `Response` it
returns SHALL be sent.

#### Scenario: An app rule

- **WHEN** `guard` returns 403 for requests from a blocked network
- **THEN** those requests get 403 and the rest are served

### Requirement: R-ACC-7 Production is read from `NODE_ENV`

The server SHALL decide whether it runs in production from `NODE_ENV` only. It SHALL NOT read a hosting platform's
variables.

#### Scenario: A platform variable

- **WHEN** `VERCEL_ENV` is `preview` and `NODE_ENV` is `production`
- **THEN** the server behaves as in production
