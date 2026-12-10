# Group 11: ElevenLabs Agents (handoff, turns 1 and 2)

## 1. Tasks

- 11.1 done: `createElevenLabsHandler` (`packages/chat/src/server/elevenlabs-handler.ts`) and `setupElevenLabsAgent`
  (`server/elevenlabs-setup.ts`), tests against a stubbed `fetch`. The server index export, dev route and Vercel guard
  are turn 2 (section 7).
- 11.2 done: `createElevenLabsVoice` in `packages/voice/src/elevenlabs/`, tests with a stubbed client, microphone and
  endpoint.
- 11.3 partly: the three reference pages and three snippets are written. The `voice-mode.mdx` section, `OPTION_TYPES`,
  README rows are pending edits in shared files (section 7). No vendor stand-in (section 4, deviation 1).
- 11.4 deferred (needs a real agent and key): the checklist is `notes/elevenlabs-manual.md`.
- 11.5 deferred (final `pnpm check`).

Ran: `pnpm --filter @webmcp-agents/voice typecheck` clean; `pnpm --filter @webmcp-agents/chat typecheck` clean in my
files (the remaining errors are group 4's mid-edit `QuoteButton.tsx`, `QuoteChip.tsx`, `selection/use-text-selection.ts`:
catalog keys and parts not added yet). Not run: tests, build, Biome, knip, konsistent, docs checks.

## 2. Files

Created:

- `packages/chat/src/server/elevenlabs-handler.ts`, `packages/chat/src/server/elevenlabs-setup.ts`
- `packages/chat/test/elevenlabs-handler.test.ts`, `packages/chat/test/elevenlabs-setup.test.ts`
- `packages/voice/src/elevenlabs/elevenlabs-voice.ts`; `packages/voice/src/elevenlabs/index.ts` (was the group 6 stub)
- `packages/voice/test/elevenlabs-voice.test.ts`
- `docs/reference/chat/create-eleven-labs-handler.md`, `docs/reference/chat/setup-eleven-labs-agent.md`,
  `docs/reference/voice/create-eleven-labs-voice.md`
- `docs/_examples/shared/reference/chat/create-eleven-labs-handler.ts`, `.../chat/setup-eleven-labs-agent.ts`,
  `.../voice/create-eleven-labs-voice.tsx`
- `notes/elevenlabs-manual.md`

Changed: nothing else. `packages/voice/src/entries/elevenlabs.ts` already re-exports `../elevenlabs`.

## 3. Public surface

### 3.1 `@webmcp-agents/chat/server` (after the turn 2 export)

From `elevenlabs-handler.ts`:

- `createElevenLabsHandler(opts: ElevenLabsHandlerOptions): (req: Request, ...host: unknown[]) => Promise<Response>`
- `ElevenLabsHandlerOptions`: `agentId: string | readonly string[]` (required; throws TypeError if missing/malformed),
  `tools?: readonly AllowedTool[]`, `env?` (`process.env`), `baseUrl?` (`"https://api.elevenlabs.io"`), `fetch?`,
  `guard?(req)`, `beforeProvider?(req, { agentId })`, `maxDurationMs?` (600000), `idleMs?` (60000; RangeError if ≤ 0).
- `ElevenLabsEndpointInfo` (GET): `{ enabled, agents: string[], limits: { maxDurationMs, idleMs }, allowlist: ElevenLabsAllowedTool[] | null }`.
- `ElevenLabsTokenResponse` (POST `{ agentId? }`, also `?agentId=`): `{ token, agentId, limits }`.
- `ElevenLabsAllowedTool { name, description?, inputSchema? }`, `ElevenLabsRequestContext { agentId }`.
- `ELEVENLABS_KEY_ENV = "ELEVENLABS_API_KEY"`, `ELEVENLABS_API_URL = "https://api.elevenlabs.io"`,
  `elevenLabsKey(env): string | undefined`.
- Order: OPTIONS 204 → 405 → 403 cross-site → `guard` → GET (logs the missing key once) → 503 `voice_not_configured`
  (log: `[web-agents/elevenlabs] ElevenLabs voice is off: set ELEVENLABS_API_KEY on the server.`) → 413 → 400 (not JSON,
  non-string or unknown agentId) → `beforeProvider` → 499 if aborted → `GET {baseUrl}/v1/convai/conversation/token?agent_id=…`
  with `xi-api-key`, `signal: req.signal` → 502 `voice_failed` (log: status + ElevenLabs' answer, ≤ 500 chars, masked
  with `maskProviderKeys`) → 499 if aborted after → 200. No telemetry, no content.

From `elevenlabs-setup.ts`:

- `setupElevenLabsAgent(options: ElevenLabsSetupOptions): Promise<ElevenLabsSetupResult>`
- `ElevenLabsSetupOptions`: `agentId` (required), `env?`, `baseUrl?`, `fetch?`, `responseTimeoutSecs?` (120, integer 1–120 else RangeError).
- `ElevenLabsSetupResult { agentId, tools: ElevenLabsSetupTool[], attached: boolean }`,
  `ElevenLabsSetupTool { name, id, action: "created" | "updated" | "unchanged" }`.
- `ElevenLabsSetupError extends Error` (`status?: number`; message masked), `ELEVENLABS_TOOL_TIMEOUT_SECS = 120`,
  `elevenLabsBridgeTools(responseTimeoutSecs = 120): Record<string, unknown>[]` (the exact `tool_config`s sent).
- Steps: `GET /v1/convai/tools?types=client&page_size=100[&cursor]` (≤ 50 pages) → `GET /v1/convai/agents/{id}` →
  per bridge tool: reuse one on the agent first, else first of that name; `covers(stored, wanted)` (subset match, so
  ElevenLabs' added defaults are not a difference) → unchanged / `PATCH /v1/convai/tools/{id}` / `POST /v1/convai/tools`
  → `PATCH /v1/convai/agents/{id}` `{ conversation_config: { agent: { prompt: { tool_ids: [...existing, ...missing] } } } }`
  only if something is missing.

### 3.2 `@webmcp-agents/voice/elevenlabs`

- `createElevenLabsVoice(options?: ElevenLabsVoiceOptions): VoiceEngine`
- `ElevenLabsVoiceOptions`: `agentId?`, `endpoint?: string | false` (`"/api/elevenlabs"`; `false` = public agent by
  `agentId`, TypeError without it), `maxDurationMs?`, `idleMs?`, `id?` (`"elevenlabs"`), `label?`, `fetch?`,
  `loadClient?` (seam; default literal `import("@elevenlabs/client")`), `getUserMedia?` (seam).
- `DEFAULT_ELEVENLABS_ENDPOINT = "/api/elevenlabs"`, `ELEVENLABS_CLIENT_PACKAGE = "@elevenlabs/client"`,
  `ELEVENLABS_REPLY_WAIT_MS = 15000`, `elevenLabsConfirmationNote(prompt): string`.
- Types `ElevenLabsClientModule`, `ElevenLabsConversation`, `ElevenLabsSessionOptions` (the slice of the SDK used).
- Status: `ready`; `unavailable`/`voice_not_configured` after GET says `enabled: false`; `unavailable`/`voice_unavailable`,
  reason naming `@elevenlabs/client` and `pnpm add @elevenlabs/client`, once a session failed to load it.
- Session: `getUserMedia` in the press (echo cancellation etc., `deviceId`) → load client ∥ GET info → token POST
  `{ agentId }` → `Conversation.startSession({ conversationToken | agentId, connectionType: "webrtc", inputDeviceId?,
  clientTools: { page_tools, call_page_tool }, onConnect, onMessage, onModeChange, onInterruption, onError, onDisconnect })`.
  The press's stream is released on `onConnect` (the SDK captures itself) and on every exit.
- Tools: each handler makes an id `elevenlabs-<n>-<time>-<k>`, runs `runBridgeTool(context, { id, name, input }, { allowlist })`
  and answers `resultForModel(output)`. `call_page_tool`'s `arguments` arrives as JSON text and is parsed first (bad
  text → `Error [invalid_input]`). A `park` with `confirmable` for one of its calls → `conversation.sendContextualUpdate(elevenLabsConfirmationNote(prompt))`, once.
- Transcripts: `onMessage` user → `transcript.user(text, { final: true })`; agent → `transcript.agent(text)` (later
  messages of the same reply joined with a space); `onModeChange` listening with no tool running → `endReply()`;
  `onInterruption` → `endReply({ interrupted: true })`.
- States: connecting → listening / thinking (awaiting a reply ≤ 15 s, or a tool running) / speaking. Bounds:
  `createSessionBounds(capLimits(own, endpoint.limits))` from `../realtime/bounds` (pure, no `ai` import).
- Ends: `user`/`closed`; `idle`/`max-duration`; `disconnected` (after connect, or `reason: "agent"`); `error` with
  `voice_not_configured`, `rate_limited`, `voice_failed`, `voice_unavailable`, `microphone_*`. Every exit: abort fetches,
  bounds stopped, tool-event listener removed, press stream released, `conversation.endSession()`, open reply ended
  interrupted. A conversation that opens after the end is ended at once.

## 4. Choices and deviations

1. (Superseded in turn 2: the orchestrator asked for the stand-in, now added; see section 8.) No vendor type stand-in in `docs/_examples`. No snippet imports `@elevenlabs/client` (apps use it only through
   `@webmcp-agents/voice/elevenlabs`), and voice's own `import("@elevenlabs/client")` resolves from
   `packages/voice/node_modules` (it is voice's devDependency) and is cast to the engine's own slice type
   (`ElevenLabsClientModule`). A `paths` mapping would be a file nothing reads. If the orchestrator wants one anyway:
   `docs/_examples/shared/vendors/elevenlabs-client.d.ts` declaring `Conversation.startSession`, mapped in the four
   framework tsconfigs and knip.json, like the observability vendors.
2. `call_page_tool`'s `arguments` is a JSON string on ElevenLabs. Its tool schema is ElevenLabs' own object schema, which
   cannot describe a free-form object (create-tool docs). Converted from `REALTIME_BRIDGE_TOOLS` in
   `elevenLabsBridgeTools` (no third copy of the definitions); the engine parses it back before `runBridgeTool`.
3. `page_tools` is created without `parameters` (it takes none).
4. The agent's prompt is not touched by setup (it is the app's, on ElevenLabs). The reference pages give the line to
   add (speak briefly; a click confirms). The bridge's `REALTIME_BRIDGE_INSTRUCTIONS` is not sent: the tool
   descriptions carry the same guidance, and there is no per-session instruction channel without enabling overrides.
5. The handler takes the agent id from config, a list allowed (`agentId: string | string[]`); the browser may name one
   of them. The handler has an allowlist (`tools`) reported on GET, enforced by the engine on `call_page_tool`
   (ElevenLabs runs client tools in the page; there is no server step). `agents` (web agents) are not taken: the page's
   agent selection already applies through `context.tools`.
6. Bounds: same defaults and `capLimits` as realtime; the handler's `maxDurationMs`/`idleMs` cap the engine.
7. Missing package code: `voice_unavailable` (the existing code; no new catalog key).
8. Language: not sent. ElevenLabs refuses an override the agent has not enabled, so `overrides.agent.language` would
   break agents set up the default way; the agent's language is set on ElevenLabs.

## 5. Unverified / fragile

- Whether the agent can speak while a blocking client tool waits for a click: the confirmation note is a contextual
  update sent while the call is open. If ElevenLabs holds speech until the tool answers, R-VOICE-5's "the agent says a
  click is needed" is met only by the card (manual check row 8). A fallback would be answering the call with a
  "waiting for the person's click" result and running the confirm separately, which needs a design decision.
- `PATCH /v1/convai/agents/{id}` with only `tool_ids`: the docs' own client-tools example does this; whether it merges
  the rest of `conversation_config` is not stated (manual check row 1: the agent's other settings survive).
- `covers()` assumes ElevenLabs stores the values we send unchanged (descriptions, `required`, types). If it rewrites
  one, every run reports `updated` (manual check row 2).
- The real 1.40 `Conversation.startSession`'s type is cast to the slice type; the callback payloads match the installed
  types (`MessagePayload.role`, `DisconnectionDetails`) but are not compiled against them.
- Interrupted replies: ElevenLabs' `agent_response_correction` (the truncated text) is not applied; the chat keeps what
  arrived.
- Tests run in Node (`voice:node`): `window` is undefined there, so the secure-context check is skipped.

## 6. Dependencies

None new. `packages/voice/package.json` already has `@elevenlabs/client` as an optional peer (`>=1.38`) and a
devDependency (`^1.38.0`, 1.40.0 installed), from group 6.

## 7. Pending edits in others' files

1. `packages/chat/src/server/index.ts`, after the realtime type export block (the one ending `RealtimeTokenResponse,
   } from "./realtime-handler";`):

   ```ts
   export { createElevenLabsHandler, ELEVENLABS_API_URL, ELEVENLABS_KEY_ENV, elevenLabsKey } from "./elevenlabs-handler";
   export type {
     ElevenLabsAllowedTool,
     ElevenLabsEndpointInfo,
     ElevenLabsHandlerOptions,
     ElevenLabsRequestContext,
     ElevenLabsTokenResponse,
   } from "./elevenlabs-handler";
   export { ELEVENLABS_TOOL_TIMEOUT_SECS, elevenLabsBridgeTools, ElevenLabsSetupError, setupElevenLabsAgent } from "./elevenlabs-setup";
   export type { ElevenLabsSetupOptions, ElevenLabsSetupResult, ElevenLabsSetupTool } from "./elevenlabs-setup";
   ```

2. `packages/chat/src/vite/index.ts` (the dev route):
   - import: `import { createElevenLabsHandler, type ElevenLabsHandlerOptions } from "../server/elevenlabs-handler";`
   - `WebAgentsChatDevOptions`, after `realtime?`:

     ```ts
     /**
      * Where voice mode's ElevenLabs endpoint is served (`createElevenLabsHandler`, what `createElevenLabsVoice` asks for a
      * conversation token). Served only when an agent id is known (`elevenlabs.agentId` or `ELEVENLABS_AGENT_ID` in the
      * .env files); `ELEVENLABS_API_KEY` comes from the same files. Default `"/api/elevenlabs"`; `false` serves none.
      */
     elevenlabsPath?: string | false;
     /** Options for that endpoint (`agentId`, `maxDurationMs`, `guard`…). Default: the chat's `tools`, the .env files' env. */
     elevenlabs?: Partial<ElevenLabsHandlerOptions>;
     ```
   - destructuring: `elevenlabsPath = "/api/elevenlabs",` and `elevenlabs,`
   - beside `let converse`: `/** Voice mode's ElevenLabs endpoint, on in dev when an agent id is known. */ let elevenlabsToken: ((req: Request) => Promise<Response>) | undefined;`
   - `SERVER_ENV` must let `ELEVENLABS_AGENT_ID` through: change it to
     `/^(.*_API_KEY|AI_GATEWAY_.*|VERCEL_OIDC_TOKEN|WEB_AGENTS_.*|TURNSTILE_SECRET_KEY|ELEVENLABS_AGENT_ID)$/`
   - in `configResolved`, after the `converse = …` block:

     ```ts
     const agentId = elevenlabs?.agentId ?? env.ELEVENLABS_AGENT_ID?.trim();
     if (elevenlabsPath && agentId)
       elevenlabsToken = createElevenLabsHandler({ env, ...(tools && { tools }), ...elevenlabs, agentId }) as (req: Request) => Promise<Response>;
     ```
   - after `if (realtimePath && converse) mount(realtimePath, converse);`:
     `if (elevenlabsPath && elevenlabsToken) mount(elevenlabsPath, elevenlabsToken);`
   - `docs/reference/chat/web-agents-chat-dev.md`: two option rows, `elevenlabsPath` and `elevenlabs`, with the texts above.

3. `packages/vercel-api/src/voice.ts`: add `createElevenLabsHandler` to the import from `@webmcp-agents/chat/server`,
   `* //   api/elevenlabs.ts` / `export const { GET, POST, OPTIONS } = createVercelElevenLabsRoute({ app: "playground" });`
   to the header comment, and at the end:

   ```ts
   /** Options for `createVercelElevenLabsRoute`. */
   export interface VercelElevenLabsRouteOptions {
     /** Namespaces the rate-limit keys per app (`<app>:elevenlabs:*`). */
     app: string;
     /** Default `process.env`. */
     env?: Env;
     /** The ElevenLabs agent (or agents). Default: `ELEVENLABS_AGENT_ID`. */
     agentId?: string | readonly string[];
     /** The tools `call_page_tool` may reach (`createElevenLabsHandler({ tools })`). The same list as `/api/chat`'s. Default: all. */
     tools?: readonly AllowedTool[];
   }

   /**
    * Voice mode's ElevenLabs endpoint behind origin and per-IP guards, with a global daily budget of conversations.
    * Limits, each an env var: `ELEVENLABS_RATE_LIMIT_PER_MINUTE` (default 10 requests per IP, GET probes included),
    * `ELEVENLABS_RATE_LIMIT_PER_DAY` (60), `ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY` (200 tokens, counted only for a request
    * that passed every check), `WEB_AGENTS_ELEVENLABS_MAX_MINUTES` (10), `WEB_AGENTS_ELEVENLABS_IDLE_SECONDS` (60).
    */
   export function createVercelElevenLabsRoute({ app, env = process.env, agentId, tools }: VercelElevenLabsRouteOptions) {
     const id = agentId ?? env.ELEVENLABS_AGENT_ID?.trim();
     if (!id || (typeof id !== "string" && !id.length))
       throw new TypeError("[web-agents/vercel-api] createVercelElevenLabsRoute needs agentId or ELEVENLABS_AGENT_ID.");
     const perMinute = num(env.ELEVENLABS_RATE_LIMIT_PER_MINUTE, 10);
     const perDay = num(env.ELEVENLABS_RATE_LIMIT_PER_DAY, 60);
     const globalDaily = num(env.ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY, 200);
     const maxMinutes = num(env.WEB_AGENTS_ELEVENLABS_MAX_MINUTES, 10);
     const idleSeconds = num(env.WEB_AGENTS_ELEVENLABS_IDLE_SECONDS, 60);
     const budget = budgetGuard(createLimiter({ env, prefix: `${app}:elevenlabs:global`, limit: globalDaily, window: "1 d", failOpen: false }));
     const handler = createElevenLabsHandler({
       env,
       agentId: id,
       ...(tools && { tools }),
       maxDurationMs: maxMinutes * 60_000,
       idleMs: idleSeconds * 1000,
       guard: composeGuards(
         originGuard(),
         rateLimitGuard(
           createLimiter({ env, prefix: `${app}:elevenlabs:minute`, limit: perMinute, window: "1 m", failOpen: true }),
           createLimiter({ env, prefix: `${app}:elevenlabs:day`, limit: perDay, window: "1 d", failOpen: true }),
         ),
       ),
       // after the handler's own checks: a refused request never spends the day's budget
       beforeProvider: (req) => budget(req),
     });
     return { GET: handler, POST: handler, OPTIONS: handler };
   }
   ```

   `packages/vercel-api/src/index.ts`: add `createVercelElevenLabsRoute` to the `./voice` export and
   `VercelElevenLabsRouteOptions` to its type export. A test beside `test/realtime.test.ts` (`test/elevenlabs.test.ts`):
   "answers a same-origin token and never the key" (stubbed `fetch`), "spends the daily budget only on tokens it asks
   for" (a 400 unknown agent does not count). `env` with `ELEVENLABS_API_KEY` needs `fetch` stubbed via
   `vi.stubGlobal("fetch", …)`, since the route passes no `fetch` (or add a `fetch?` option and pass it through).

4. `docs/more/voice-mode.mdx`: replace `{/* group 11 */}` under `## ElevenLabs Agents` with:

   ```mdx
   With ElevenLabs Agents the agent, its model and its prompt live on ElevenLabs, so your chat handler's model,
   instructions and skills do not apply to it: write the agent's prompt on ElevenLabs. What does apply is everything
   on the page: the tools run under the cursor with their cards, the agent's tool selection and your allowlist, and a
   confirmation still needs the person's click.

   An ElevenLabs client tool must exist on the agent before a conversation can call it, so the page's tools are reached
   through two tools registered once: `page_tools` lists the page's tools now, `call_page_tool` runs one. Run the setup
   script once (and again after upgrading); a second run changes nothing.

   <include meta='title="scripts/setup-elevenlabs.ts"'>/_examples/shared/reference/chat/setup-eleven-labs-agent.ts</include>

   Then the endpoint, which answers a conversation token so the API key stays on the server:

   <include meta='title="api/elevenlabs.ts"'>/_examples/shared/reference/chat/create-eleven-labs-handler.ts</include>

   And the engine, with `@elevenlabs/client` installed next to `@webmcp-agents/voice` (it loads only when voice mode starts):

   <include meta='title="chat.tsx"'>/_examples/shared/reference/voice/create-eleven-labs-voice.tsx</include>

   - Add a line to the agent's prompt on ElevenLabs: reply in short spoken sentences, and a tool that waits for
     confirmation needs the person's click on Confirm.
   - A bridge tool call waits up to 120 seconds for its answer, so a confirmation has that long.
   - The session ends after a minute of silence and after ten minutes; set the agent's own maximum conversation
     duration on ElevenLabs too, which a script holding a token cannot pass.
   - Without `@elevenlabs/client` the engine is unavailable and says which package to install.

   See [`createElevenLabsVoice`](/reference/voice/create-eleven-labs-voice),
   [`createElevenLabsHandler`](/reference/chat/create-eleven-labs-handler) and
   [`setupElevenLabsAgent`](/reference/chat/setup-eleven-labs-agent).
   ```

   (Its first paragraph says what does not apply, per 11.3 and R-VOICE-10.)

5. `apps/docs/scripts/check-docs.mjs` `OPTION_TYPES`, after the `RealtimeVoiceOptions` row:

   ```js
   { type: "ElevenLabsHandlerOptions", file: "packages/chat/src/server/elevenlabs-handler.ts", page: "reference/chat/create-eleven-labs-handler.md" },
   { type: "ElevenLabsSetupOptions", file: "packages/chat/src/server/elevenlabs-setup.ts", page: "reference/chat/setup-eleven-labs-agent.md" },
   { type: "ElevenLabsVoiceOptions", file: "packages/voice/src/elevenlabs/elevenlabs-voice.ts", page: "reference/voice/create-eleven-labs-voice.md" },
   ```

6. README rows.
   - `docs/reference/chat/README.md`, after the `createRealtimeHandler` row:

     ```md
     | [`createElevenLabsHandler`](./create-eleven-labs-handler.md) | `@webmcp-agents/chat/server` | Voice mode's ElevenLabs endpoint: a conversation token for your ElevenLabs agent, the API key on the server. Includes `ElevenLabsHandlerOptions`, `ElevenLabsRequestContext`, `ElevenLabsEndpointInfo`, `ElevenLabsTokenResponse`, `ElevenLabsAllowedTool`, `ELEVENLABS_API_URL`, `ELEVENLABS_KEY_ENV`, `elevenLabsKey`. |
     | [`setupElevenLabsAgent`](./setup-eleven-labs-agent.md) | `@webmcp-agents/chat/server` | Registers the two bridge tools on your ElevenLabs agent, once, from a script. Includes `ElevenLabsSetupOptions`, `ElevenLabsSetupResult`, `ElevenLabsSetupTool`, `ElevenLabsSetupError`, `ELEVENLABS_TOOL_TIMEOUT_SECS`, `elevenLabsBridgeTools`. |
     ```
   - `docs/reference/voice/README.md`, after the `createRealtimeVoice` row:

     ```md
     | [`createElevenLabsVoice`](./create-eleven-labs-voice.md) | Voice mode on your ElevenLabs agent over WebRTC, with a token from your endpoint; the agent's model and prompt are ElevenLabs' (`/elevenlabs`). Includes `elevenLabsConfirmationNote`, `DEFAULT_ELEVENLABS_ENDPOINT`, `ELEVENLABS_CLIENT_PACKAGE`, `ELEVENLABS_REPLY_WAIT_MS`. |
     ```
   - The `Bridge tools` row's "(`/realtime`)" is still right; its page (`docs/reference/voice/bridge-tools.md`) could
     add one line: "ElevenLabs Agents get the same two tools, registered once by `setupElevenLabsAgent`; there
     `call_page_tool`'s `arguments` is JSON text."

7. `docs/more/deploy.md` (optional, with the Vercel route): a row block for `ELEVENLABS_API_KEY`,
   `ELEVENLABS_AGENT_ID`, `ELEVENLABS_RATE_LIMIT_PER_MINUTE` (10), `ELEVENLABS_RATE_LIMIT_PER_DAY` (60),
   `ELEVENLABS_RATE_LIMIT_GLOBAL_DAILY` (200), `WEB_AGENTS_ELEVENLABS_MAX_MINUTES` (10),
   `WEB_AGENTS_ELEVENLABS_IDLE_SECONDS` (60), beside the realtime table; and `docs/security/limits.mdx` a short
   "ElevenLabs voice" section after "Hosted realtime voice": the page enforces the bounds, the agent's own maximum
   duration on ElevenLabs is the hard one, the budget counts tokens.

8. Not needed: `packages/voice/package.json` (peer and devDependency already there), `docs/_examples` tsconfig
   `paths` and `knip.json` (no stand-in; section 4.1), `meta.ts` files (no page lists).

## 8. Turn 2: shared-file edits (all of section 7 applied)

1. `packages/chat/src/server/index.ts`: the exports of 7.1, after the realtime block.
2. `packages/chat/src/vite/index.ts`: `elevenlabsPath` (default `"/api/elevenlabs"`) and `elevenlabs` options, served
   only when `elevenlabs.agentId` or `ELEVENLABS_AGENT_ID` is set; `SERVER_ENV` now lets `ELEVENLABS_AGENT_ID` through.
   `docs/reference/chat/web-agents-chat-dev.md`: the two rows after `speech`, and `envKeys`' default text now lists
   `TURNSTILE_SECRET_KEY` and `ELEVENLABS_AGENT_ID` (the regex already had the first).
3. `packages/vercel-api/src/voice.ts`: `createVercelElevenLabsRoute({ app, env?, agentId?, tools?, fetch? })` → `{ GET,
   POST, OPTIONS }` (one change from 7.3: a `fetch?` option, passed to the handler, for tests). Exported with
   `VercelElevenLabsRouteOptions` from `src/index.ts`. Test `packages/vercel-api/test/elevenlabs.test.ts`.
4. `docs/more/voice-mode.mdx`: the ElevenLabs section (first paragraph: the handler's model, instructions and skills do
   not apply), the placeholder replaced; it links `/security/limits#elevenlabs-voice`.
5. `apps/docs/scripts/check-docs.mjs` `OPTION_TYPES`: `ElevenLabsHandlerOptions`, `ElevenLabsSetupOptions`,
   `ElevenLabsVoiceOptions` after `RealtimeVoiceOptions`.
6. README rows: chat (`createElevenLabsHandler`, `setupElevenLabsAgent` after `createRealtimeHandler`), voice
   (`createElevenLabsVoice` after `createRealtimeVoice`); `docs/reference/voice/bridge-tools.md`: one See-also line.
7. `docs/more/deploy.md`: the ElevenLabs variable table after the realtime one. `docs/security/limits.mdx`: "ElevenLabs
   voice" section before "The telemetry relay".
8. Vendor stand-in: `docs/_examples/shared/vendors/elevenlabs-client.d.ts` (the slice of `Conversation.startSession`
   used, sources in its header), mapped as `"@elevenlabs/client"` in the `paths` of `docs/_examples/{vite,nextjs,
   tanstack-start,astro}/tsconfig.json` and in `knip.json`'s `docs/_examples` paths. With the mapping, voice's own
   `import("@elevenlabs/client")` resolves to the stand-in in those programs (the engine casts it to its slice type).

Typecheck (turn 2): chat, voice and vercel-api all clean (group 4's earlier errors are gone too). `tsc -p vite` and
`tsc -p nextjs` in docs/_examples show no error in an ElevenLabs file. No test run.

## 9. Hosted realtime's eleven defects, checked against ElevenLabs

Applied, with a test each:

- Tool results and the listing capped (4): already true, both go through `runBridgeTool` / `resultForModel`. Test
  "keeps a tool result and the page_tools listing within the typed chat's limits" (60 tools → 48 + `omitted`; a
  10 000-char result cut with "…(truncated)").
- Holds with a ceiling, cleared on mute (5): the "thinking" wait already ended after `ELEVENLABS_REPLY_WAIT_MS` (15 s);
  `mute(true)` now clears it too. There is no speech-started event on ElevenLabs, so no speech hold exists. Test
  "stops showing thinking when the agent never answers, and at once on mute" (fake timers).
- A tool-only reply closing (7): TRUE here. A tool call opens the reply; if the agent then said nothing, the reply
  stayed open and the person's next words were placed before it. Now a user message ends an open reply first (when no
  tool is running). Test "closes a reply that was only a tool call before the person's next words".
- Late words after barge-in (8): the audio is dropped by the SDK itself (`VoiceConversation.handleInterruption` →
  `output.interrupt()`, and `handleAudio` skips events older than the interruption; read in the installed 1.40
  `dist/VoiceConversation.js`). The words were not: an agent message whose `event_id` is at or before the last
  interruption's is now dropped. Test "drops a cut response's words that arrive after the barge-in".
- The log set not growing (10): already only once-lines are remembered. Test "logs every failed token request, but
  remembers only once-lines".
- The abort signal on the token call (11): already passed (`signal: req.signal`); 499 before and after. Existing test.
- Docs on which bounds the server enforces (2): handler page Notes and the new limits section say `guard` and
  `beforeProvider` are the server's, `maxDurationMs`/`idleMs` the page's, and the agent's maximum duration on
  ElevenLabs is what holds a script; voice-mode says the same.

Not applicable: xAI's credential (1), Google's multi-use token (3; ElevenLabs does not state its token's lifetime, the
docs say so), the browser overwriting server session settings (6; the browser sends only an agent id, nothing of the
agent's configuration), an app's own model key (9; the only key is `ELEVENLABS_API_KEY`, masked by `maskProviderKeys`).

Not added: a ceiling on the "speaking" hold. It follows the SDK's `onModeChange`, and a drop ends the session through
`onDisconnect`.

## 10. Review fixes (A1–A4)

A1, the agent never spoke about a parked confirmation: fixed. A client tool with `expects_response: true` blocks the
agent, and a contextual update is silent, so the old note was heard by no one. Now, when a call of ours parks with
`confirmable`, the bridge call answers ElevenLabs at once with `elevenLabsConfirmationNote(prompt)` (what needs
confirming, click on the page or in the chat, saying yes does not confirm, the result follows, do not call again). The
agent speaks that. The page call keeps running under the gate; only the trusted click releases it. When it resolves, its
`resultForModel` text goes to the agent as a contextual update (`The tool that was waiting … Its result: …`), unless the
session ended. A `detached-<id>` hold keeps the idle clock from ending the session while the person decides; the max
duration still applies (bounds' drain). Not used: `sendUserMessage` for the outcome, which would make the agent speak at
once but is recorded as the person's words. Gap left: the outcome is silent, so the agent does not announce it unasked;
the page and the card show it. Manual checklist rows 8 and 9b. Tests: "answers a parked confirmation at once…" and
"holds the idle clock while a parked call waits, and sends nothing after the session ended".

A2, a tool-only reply stayed open until the person's next words: fixed. The handler's `finally` ends the reply when no
tool is running and the agent is not speaking (while it speaks, `onModeChange` closes it). Only `call_page_tool` opens
a reply now: `page_tools` puts no card in the chat, and opening one there gave a stray end. The page-tool test now
expects `[user, end, agent, end]`; new test "closes a tool call's reply … only after it stops".

A3, setup could update a same-named tool of another agent: fixed. Setup reuses only a tool that is both named like the
bridge tool and attached to this agent; otherwise it creates one. Tests: "updates only a bridge tool attached to this
agent" and "leaves another agent's same-named tools alone and creates this agent's own" (the other tool's config is
unchanged and no write names it).

A4, the trimmed key that was sent was not masked: fixed with `maskElevenLabsKey(text, env)` in the handler (used by its
log and by setup's errors): `maskProviderKeys`, then the trimmed key (8+ chars). Tests in both files with
`ELEVENLABS_API_KEY` ending in `\n`. The shared `maskProviderKeys` is left alone: the other providers' loaders pass the
raw `env[spec.envKey]` untrimmed (models.ts), so the value they send is the value it masks; only code that trims before
sending is at risk, and ElevenLabs is the one that does.

Typecheck: `tsc --noEmit` clean in chat, voice and vercel-api. Tests not run (per the brief).

## 11. Fix pass (tests)

"keeps a tool result and the page_tools listing within the typed chat's limits": `SyntaxError: Unterminated string in
JSON at position 4012`. Cause in the engine, not the test: 48 listed tools come to more than 4,000 characters, and
`resultForModel` cut the `page_tools` JSON at `BRIDGE_LIMITS.text`, so the agent got broken JSON. Fix: `forModel` in
`elevenlabs-voice.ts` passes the listing's text whole (it is already bounded by tool count, description length and
schema size, with `omitted`); every other result still goes through `resultForModel`. The test now also asserts the
listing is longer than `BRIDGE_LIMITS.text`, so it covers the case. Same defect, not fixed here (group 10's files):
`packages/voice/src/realtime/realtime-voice.ts:377` returns `resultForModel(output)` for `page_tools` too, and
`resultForModel` (`packages/voice/src/bridge/bridge.ts:225`) caps any text, so a realtime listing over 4,000 characters
also reaches the model cut mid-JSON. The fix would be the same pass-through for `PAGE_TOOLS` in realtime-voice.ts, or
in `runBridgeTool`/`resultForModel`.

Runs: `test/elevenlabs-voice.test.ts` (16) and chat's `test/elevenlabs-handler.test.ts` + `test/elevenlabs-setup.test.ts`
(18) pass, twice in a row. Voice typechecks.
