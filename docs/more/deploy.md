---
title: Deploy
description: Put the agent server and its environment variables on a host, lock it against abuse, and smoke test it. Vercel for the Vite and Next.js apps is what the examples run; TanStack Start and Astro describe the shape.
sidebar:
  label: Deploy
related:
  - /security
  - /build/add-the-chat
  - /reference/server/create-web-mcp-agent-server
---

A WebMCP Agents site has exactly one piece of server code: [the agent server](/server), mounted at `/api/agents`, where
the model runs and the keys live. It serves the chat, voice and the telemetry relay from one route. Everything else
(the tools, the cursor, the devtools) is static JavaScript in the browser. So deploying is: **ship the static site, run
the server file on a host, give it the keys, and turn on its locks.**

What is tested: the Vite examples (`examples/playground`, `examples/ecommerce`, `examples/flights`) deploy as static SPAs
whose `api/agents/[...path].ts` is a Vercel Function, and `examples/nextjs` deploys as a Next.js project. The TanStack
Start and Astro sections describe the shape of the same server on those frameworks; no example app is deployed from them
yet.

Coming from 0.8, where the chat was its own `/api/chat` route: see [Migration](/more/migration#create-chat-handler).

## 1. The server on your framework

The server is `createWebMCPAgentServer` from `@webmcp-agents/server`: its `fetch` is a web-standard `(Request) =>
Response` function, which is why it runs on any host that runs server code. See [The agent server](/server) for the
file in each framework and [Frameworks](/server/frameworks) for other hosts. What differs is where the file sits and
what the host needs.

### Vite

Vite builds a static site, so the server is a separate function. On Vercel, `api/agents/[...path].ts` at the project
root is one (in `vite dev`, the `webMCPAgents` plugin serves the same file):

```json vercel.json
{
  "framework": "vite",
  "rewrites": [
    { "source": "/api/agents", "destination": "/api/agents/manifest" },
    { "source": "/((?!api/|assets/).*)", "destination": "/index.html" }
  ],
  "functions": { "api/agents/[...path].ts": { "maxDuration": 60 } }
}
```

The first rewrite hands the base path itself (the manifest's `GET`) to the catch-all function, which matches only the
paths below it. The second serves `index.html` for every path except `/api/*` and `/assets/*`, so deep links like
`/product/ocean-tee` work. `maxDuration: 60` is the function's limit; each tool step is its own request, so a long
multi-step turn never hits it. Any other host that runs a `Request` to `Response` function works the same way.

### Next.js

The server is `app/api/agents/[[...path]]/route.ts`, part of the Next.js project, so there is no second thing to deploy.
On Vercel the project's framework is Next.js:

```json vercel.json
{
  "framework": "nextjs",
  "functions": { "app/api/agents/[[...path]]/route.ts": { "maxDuration": 60 } }
}
```

Pass the server `onSecret` and taint each key it reads, as [Field Store on Next.js](/examples/nextjs) does, so a
client component cannot receive one by accident.

### TanStack Start

The server is `src/routes/api/agents/$.ts`, a splat server route of the Start app, so it deploys wherever the Start
server does. Pick the host and its build preset from TanStack Start's hosting guide; the agent server adds nothing to
that except the environment variables below, set on the server. Not deployed from this project's examples yet.

### Astro

The server is `src/pages/api/agents/[...path].ts` with `export const prerender = false`, so the site needs a server
adapter (Node, Vercel, Netlify, Cloudflare, …); a fully static Astro build has nowhere to run it. Set the environment
variables on the host: the file reads them through `getSecret` from `astro:env/server` and passes them to the server's
`env`. Not deployed from this project's examples yet.

## 2. Environment variables (server-side only)

The keys and the models are read on the server. Never give them a public prefix: `VITE_` (Vite, TanStack Start),
`NEXT_PUBLIC_` (Next.js) and `PUBLIC_` (Astro) variables are copied into the JavaScript the browser downloads.

| Var | Required | Default | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` (or the key of each provider in `models`: `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `HUMAIN_NODE_API_KEY`, …) | for chat | none | Turns the chat on. Without it the manifest says chat is off, the widget shows "Chat isn't configured" and the app works; the function log names the variable. |
| `WEB_AGENTS_SESSION_SECRET` | in production | none | Signs the session cookies (`openssl rand -base64 32`), the same value on every instance. Without it the server throws at start-up when `NODE_ENV` is `production`. |
| `AI_GATEWAY_API_KEY` | no | none | Serves any `provider/model` id through the AI Gateway when the provider's own key is missing, except `openrouter/`, `groq/` and `humain/` ids, which need their own key. |
| `WEB_AGENTS_MODEL` | no | Claude Opus | The default model, as `<provider>/<model>`, when the server has no `models`. See [Pick a model](/build/add-the-chat#pick-a-model). |

With `voice` on, each feature reads its model, and the key of that model's provider (`OPENAI_API_KEY` for the
defaults; `GOOGLE_GENERATIVE_AI_API_KEY` for a `google/…` realtime model). A feature without its key is off, and the
log names the variable:

| Var | Default | Purpose |
|---|---|---|
| `WEB_AGENTS_TRANSCRIPTION_MODEL` | `openai/gpt-4o-mini-transcribe` | Dictation (`/api/agents/transcribe`). |
| `WEB_AGENTS_SPEECH_MODEL` | `openai/gpt-4o-mini-tts` | Read-aloud (`/api/agents/speech`). |
| `WEB_AGENTS_REALTIME_MODEL` | `openai/gpt-realtime` | Voice mode (`/api/agents/realtime`): `openai` or `google`; `xai` is not supported yet. |

The next rows are read by the example apps' server file, which passes them to the server's `models`, `limits` and
`session` (section 3). They do nothing in a server file that does not read them.

| Var | Default | Purpose |
|---|---|---|
| `WEB_AGENTS_MAX_OUTPUT_TOKENS` | `4096` in the examples (the server's default is 8192) | Per model step; a thinking model's reasoning counts against it. |
| `RATE_LIMIT_PER_MINUTE` | `30` | Per visitor. Each tool step is one request (a 6-step turn is 7): keep room for a few turns. |
| `RATE_LIMIT_PER_DAY` | `300` | Per visitor. |
| `RATE_LIMIT_PER_SESSION` | `150` | Per session. |
| `RATE_LIMIT_GLOBAL_DAILY` | `3000` | Requests across all visitors. Past it the chat says "daily limit reached, try tomorrow". |
| `TURNSTILE_SECRET_KEY` | none | Turns on Cloudflare Turnstile for new sessions. The widget's site key goes on the server too, as `TURNSTILE_SITE_KEY` (no public prefix): the manifest hands it to the page. |

The Next.js example's ElevenLabs voice is app code beside the agent server (`app/api/elevenlabs/route.ts`), and reads
`ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID`: without the agent id the route answers 404 and the page offers no
ElevenLabs voice ([ElevenLabs voice](/examples/nextjs#elevenlabs-voice)).

On Vercel, set the key without it passing through a file or a chat:

```bash
vercel env add ANTHROPIC_API_KEY production   # paste the key at the prompt
vercel env add ANTHROPIC_API_KEY preview
```

To rotate it: create a new key in the provider's console, `vercel env rm ANTHROPIC_API_KEY production` and `vercel env add …`,
redeploy, and revoke the old key.

## 3. Guards

The server refuses browser requests from other sites, but anyone can still call it directly, and every call costs
model tokens. A public deployment needs its locks on. [Secure the agent server](/security) explains each layer
(sessions, the tool allowlist, a bot check, limits) and shows the locked-down server for every framework; this section is
the deployment side of it.

The agent server has them as options ([Access](/server/access)): `session` (on by default), each agent's `tools`,
`session.challenge` for a bot check, `limits: { origin: "same", perMinute, perDay, perSession, daily, store }`, and two
hooks for rules of your own: **`guard`** runs on every request and returns a `Response` to end it (a blocked network,
a sign-in check), and **`before`** runs right before each paid provider call (a budget per feature, so malformed
requests never use it up). The limits count in memory, per function instance, unless you give them a
[`LimitStore`](/reference/server/limit-store) over a shared store (Upstash Redis from the Vercel Marketplace works); a
store that stops answering lets requests through, so keep a spend limit at your provider too.

Cross-site browser requests are always `403`. With `limits.origin: "same"`, a `POST` whose `Origin` isn't the server's
own is `403` too (the server's own is any domain the deployment is served on, `vercel dev` included). Any script can fake an `Origin` header, so the real protection is
the per-visitor limits, the daily budget and the per-step token cap. The step cap is counted from the conversation the
browser sends, so a scripted caller can sidestep it: the budget is what bounds the bill.

**Sessions.** The page's first `GET /api/agents` (the manifest) sets a random session id in an httpOnly,
`SameSite=Strict` cookie, signed with `WEB_AGENTS_SESSION_SECRET`; a `POST` without it gets 401. That stops a bare
`POST`, ties every request to a session you can limit, and gives you one place to put a bot check: `session.challenge`
decides whether a `GET` may start a session. Without a check, a script that keeps cookies can still `GET` first; no
header or token can prove a request came from your page, since the page runs on the visitor's machine.

**Turnstile.** Create a widget in the Cloudflare dashboard (Turnstile, Add widget: your domains, mode Managed or
Invisible), then set its secret (`TURNSTILE_SECRET_KEY`) and its site key in the project's environment. The examples'
server file sets a `session.challenge` that puts the site key in the manifest and checks the token with Cloudflare when
the secret is set, and their provider answers it with `challenge` ([Turnstile](/security/turnstile)). Starting a
session runs an invisible challenge (a click only when Cloudflare is unsure); later messages ride on the cookie. Each
new session then costs a solved challenge, so the per-session limit means something. Set both keys or neither: a
secret without the site key means no session can start.

**The tool allowlist.** Each registered agent's `tools` lists what the model may see. The app's `defineWebTool` tools
are pinned (their descriptions come from the server, not the request); tools defined inline in components are listed
by id; anything else a request sends is dropped ([Tool allowlist](/security/tool-allowlist)). A chat with no tools
still works: the default system prompt keeps the model to the site.

**A spend limit at the provider.** The last guard is not in your code. In the provider's console, cap what the key can
spend: Anthropic's Console has monthly spend limits per workspace (give the site's key a workspace of its own), and
OpenAI's and the AI Gateway's dashboards have the same. If every guard above failed, the provider stops serving the key
at that amount instead of billing on. Alerts at a lower amount tell you before it trips.

## 4. Create the projects on Vercel

For each app, in the Vercel dashboard (Add New, then Project, then import the repo), or with the CLI (`vercel link` in
`apps/<name>`):

| Setting | Value |
|---|---|
| Root Directory | `examples/playground` (or `examples/ecommerce`, `examples/flights`, `examples/nextjs`) |
| Framework | Vite (set by `vercel.json`); Next.js for `examples/nextjs` |
| Build, install, output | from `vercel.json`: `turbo run build`, `pnpm install --frozen-lockfile`, `dist` (Vite apps) |
| Node.js version | 24.x (the AI SDK needs Node 22+) |
| Skip unaffected projects | on (`vercel.json`'s `ignoreCommand: npx turbo-ignore` does the same from code) |

Then deploy, and smoke test the deployment:

```bash
vercel deploy            # preview: check it, then
vercel deploy --prod
```

```bash
P=https://<deployment>
curl -s $P/api/agents   # the manifest: {"version":1,"agents":[…],"chat":{"enabled":true,…},…}
curl -s -o /dev/null -w "%{http_code}\n" $P/some/deep/link                  # 200 (SPA rewrite, Vite apps)
# a foreign origin is refused
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$P/api/agents/chat" \
  -H 'origin: https://evil.example' -H 'content-type: application/json' -d '{}'   # 403
# no session cookie: 401
BODY='{"messages":[{"id":"u","role":"user","parts":[{"type":"text","text":"hi"}]}],"tools":[],"agent":"shopper"}'
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$P/api/agents/chat" -H "origin: $P" -H 'content-type: application/json' -d "$BODY"
# with the GET's cookie, the per-minute limit: the 31st request in a minute gets 429
curl -s -c /tmp/agents.jar -o /dev/null $P/api/agents
for i in $(seq 1 32); do
  curl -s -b /tmp/agents.jar -o /dev/null -w "%{http_code} " -X POST "$P/api/agents/chat" -H "origin: $P" -H 'content-type: application/json' -d "$BODY"
done; echo
```

The last three checks apply to a server with the examples' locks (`shopper` is the agent of the ecommerce apps; use one
of yours); with your own, test what your options promise. With Turnstile on, the `GET` starts no session without a
token, so the last check gets 401: run it on a preview without the Turnstile keys.

## Notes

- **The polyfill.** The provider loads it in production too, so in browsers without native WebMCP the deployed demos
  have their tools and the chat works. To ship native WebMCP only, pass `polyfill={false}`
  ([In production](/more/polyfill#in-production)).
- **The on-device assistant** (`@webmcp-agents/client/local`) runs ONNX Runtime single-threaded. Cross-origin isolation (COOP
  `same-origin` plus COEP `require-corp`) makes WASM several times faster but breaks third-party embeds, so the
  `vercel.json` files do not set it.
- **Skills on disk.** `skillsFrom(dir)` reads the folder when the server loads, so a serverless function needs the files
  with it: in Next.js, `outputFileTracingIncludes: { "/api/agents/[[...path]]": ["./skills/**/*"] }` in `next.config.ts`;
  for a Vercel function outside Next.js, `"includeFiles": "skills/**"` on `api/agents/[...path].ts` in `vercel.json`,
  with the folder read relative to the function (`skillsFrom(new URL("../../skills/", import.meta.url))`), as the Vite
  examples do ([Agent skills](/more/agent-skills), [Remote skills](/security/remote-skills) for skills fetched at runtime).
- **ONNX Runtime's WASM** (about 27 MB) is a static asset of the build; it is fetched only after a visitor chooses On-device
  and clicks Download.

## The website

`apps/docs` is the whole website, a static [Blume](https://github.com/haydenbleasel/blume) site: the landing page at `/`
(a custom page whose own actions are WebMCP tools, built on the packages) and the `docs/` folder under `/docs`. It is its
own Vercel project and needs no secrets.

| Setting | Value |
|---|---|
| Root Directory | `apps/docs` |
| Framework | none (`"framework": null` in `vercel.json`) |
| Build, install, output | from `vercel.json`: `turbo run build`, `pnpm install --frozen-lockfile`, `dist` |
| Include source files outside of the Root Directory | on (the default): the content is `../../docs` |
| Skip builds | `vercel.json`'s `ignoreCommand` skips a commit that touches neither `apps/docs`, `docs/`, `packages/` nor the lockfile |
| `VERCEL_DEEP_CLONE` | optional, `true`: full git history, so pages show their real "last modified" date |

Blume picks up the production domain from the host's environment for canonical URLs, the sitemap and Open Graph images
(or from `SITE_URL`). `SITE_URL` also fills the registry URL on the shadcn chat blocks page, so set it to the site's origin. `vercel.json` also sets the content types of the raw Markdown copies (`/<page>.md`) and `llms.txt`, and
holds the redirects from the routes the docs had before they were ordered by framework and by step: the same list as
`redirects` in `apps/docs/blume.config.ts`, because a Git-connected Vercel project reads only the root `vercel.json`.

```bash
D=https://<site-deployment>
curl -s -o /dev/null -w "%{http_code}\n" $D/                                        # 200, the landing page
curl -s -o /dev/null -w "%{http_code}\n" $D/docs/reference/core/define-web-tool     # 200
curl -sI $D/docs/reference/core/define-web-tool.md | grep -i content-type            # text/markdown; charset=utf-8
curl -s $D/llms.txt | head -5
```

## Publishing the packages

Releases are local, run by the maintainer from a clean, up-to-date `main` (`scripts/release.mjs`; no CI job publishes).
One-time setup: own the `@webmcp-agents` scope on npm and `npm login`; `gh auth login` (the changelog links PRs, and
the release lands on `main` through a pull request).

```bash
pnpm release --dry-run         # the plan, the gate, and the tarballs; nothing is written
pnpm release                   # pending changesets → versions + CHANGELOGs → gate → commit → npm publish → tags → main
pnpm release patch             # no changeset written? one is generated from the commits since the last release
pnpm release:snapshot          # a throwaway prerelease under the `next` dist-tag, no commit
```

`pnpm release:version` and `pnpm release:publish` split the release in two; `release:publish` again after a publish that
failed half-way skips the versions already on npm. `pnpm release:push` lands a published release on `main` again after
a push or merge that failed. The public packages share one version (`fixed`).

How a release reaches npm and `main`:

- **npm, with 2FA.** Each package is packed by pnpm (which rewrites `workspace:` versions) and published by `npm publish`,
  dependencies first. npm opens the browser for the account's 2FA, or takes `--otp=<code>`. pnpm's own publish can't:
  it reports npm's 2FA challenge as `E404 Not Found - PUT`, with or without `--otp`. npm accepts each upload (202) and
  the version goes live a few minutes later.
- **Tags.** One annotated tag per package, `@webmcp-agents/<package>@<version>`, pushed to GitHub. No ruleset covers tags.
- **`main` takes pull requests only.** The "Protect main" ruleset (since 2026-11-24; v0.4.0 was the last release pushed
  straight to `main`) refuses direct pushes, for everyone, and requires a pull request with 0 approvals. `git push
  --tags` doesn't get past it either: GitHub checks each ref on its own. So after the tags, the script tries a direct push,
  then pushes `release/v<version>`, opens a pull request and merges it with a merge commit (a squash or rebase would
  leave the tagged commit off `main`), and fast-forwards the local `main`. To push directly again, add a bypass actor to
  the ruleset (repository Settings → Rules → Rulesets → Protect main): the script then lands the commit without a PR. `pnpm turbo run check-exports` runs publint and are-the-types-wrong on every package.
