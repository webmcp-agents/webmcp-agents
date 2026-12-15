---
"@webmcp-agents/server": patch
"@webmcp-agents/core": patch
---

Fix two 0.9.0 upgrade problems.

- `@webmcp-agents/server`: the optional telemetry peers (`@ai-sdk/otel`, `@opentelemetry/api`, `@opentelemetry/sdk-trace`
  and the OTLP proto / gRPC exporters) no longer break `next build` (Turbopack or webpack) in an app that has not
  installed them. Their `import()`s carry `webpackIgnore` / `turbopackIgnore` / `@vite-ignore`, so bundlers leave them to
  Node at request time; an app with telemetry off needs no `resolveAlias` stubs.
- `webmcp-agents-migrate`: a `@webmcp-agents/core`, `client` or `server` dependency already in package.json below the
  codemod's version now moves up to it (it left `core` at its old range).
