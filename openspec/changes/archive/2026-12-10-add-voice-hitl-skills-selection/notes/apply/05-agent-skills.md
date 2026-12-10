# Group 5: Agent skills (handoff, turns 1 and 2)

## 1. Tasks

- 5.1 done before this group (`yaml` ^2.9.1 in packages/chat).
- 5.2 done: `server/skills/skill.ts` (shape, frontmatter, name and description rules, `defineSkill`), `from-dir.ts`
  (`skillsFrom`). Tests: `packages/chat/test/skills.test.ts` (fixture folders written by the test into a temp dir).
- 5.3 done: `agent.ts` `skills?: readonly string[]`; the handler checks names at creation and scopes per agent and
  sub-agent (`registry.ts`). Tests in `skills-handler.test.ts` and `skills.test.ts`.
- 5.4 done: `system-prompt.ts` listing (`SKILLS_HEADING`), tests in `skills.test.ts`.
- 5.5 done: `server/skills/tools.ts` + `web-agent.ts` + `handler.ts`. Tests in `skills-handler.test.ts`.
- 5.6 done: `hideSkillText` (stream transform), `rehydrateSkillCalls`, body `skills` stripped by the schema. Tests in
  `skills-handler.test.ts` (response bytes, tampered history, removed skill, body field).
- 5.7 done: `remote.ts` `remoteSkill` + `RemoteEntry`. Tests: `remote-skills.test.ts`.
- 5.8 done: `remoteSkills` + `RemoteIndexEntry`. Tests: `remote-skills.test.ts`.
- 5.9 done: `webAgentsChatDev({ skills })`. Test: `packages/chat/test/vite-skills.test.ts`.
- 5.10 done (turn 2): catalog keys `tool.skill` ("Read skill: {name}") and `tool.skillFile` ("Read {path} from skill:
  {name}") in `customize/types.ts`, `en`, `ar`, `es`; `ToolCallCard` names `load_skill` / `read_skill_file` calls from
  them and drops the arguments line for them. Tests: new `test/skill-card.browser.test.tsx` (en + ar), and the sentinel
  test (`no-hardcoded-strings.browser.test.tsx`) plays a skill load and expects `⟦tool.skill⟧`.
- 5.11 done: `mockChatServer({ skills })`, `loadSkill`, `readSkillFile`, `skillMarkdown`, `mockSkillOrigin`,
  `readChatStream` reads `tool-result` / `tool-error`. Test: `packages/testing/test/server-skills.test.ts`.
- 5.12 done (turn 2 added `docs/more/meta.ts`, `OPTION_TYPES`, `to-tool-loop-agent.md` rows, the testing pages and
  the `deploy.md` note). Docs check not run.
- 5.13 done as far as allowed: skill folder, route wiring (`createVercelChatRoute` now forwards `skills`), tracing
  and e2e spec written; `next build` and the spec not run (brief).
- 5.14 skipped (brief).
- Review fixes: defects 1 to 7 fixed with tests (5b).

All tests written, none run.

## 2. Files

Created:
- `packages/chat/src/server/skills/{skill,from-dir,remote,registry,tools,index}.ts`
- `packages/chat/test/{skills,skills-handler,remote-skills,vite-skills}.test.ts`
- `packages/testing/src/server/skills.ts`, `packages/testing/test/server-skills.test.ts`
- `docs/more/agent-skills.mdx`, `docs/security/remote-skills.md`
- `docs/reference/chat/{skills-from,define-skill,remote-skill,remote-skills}.md`
- `docs/_examples/shared/reference/chat/{skills-from,define-skill,remote-skill,remote-skills}.ts`
- `docs/_examples/shared/skills/{chat-route.ts,support-agent.ts,returns-policy/SKILL.md,returns-policy/references/carriers.md}`
- `docs/_examples/testing/skills.test.ts`
- `examples/nextjs/skills/returns-policy/{SKILL.md,references/carriers.md}`, `examples/nextjs/e2e/skills.spec.ts`

Changed:
- `packages/chat/src/shared.ts` (`SKILL_NAME`), `src/agent.ts`, `src/server/{system-prompt,web-agent,handler,index}.ts`,
  `src/vite/index.ts`
- `packages/testing/src/server/{request,index}.ts`, `packages/testing/src/chat/mock-chat-server.ts`
- `docs/reference/chat/{create-chat-handler,define-web-agent,web-agents-chat-dev,system-prompt,chat-request-schema}.md`,
  `docs/security/meta.ts`
- `examples/nextjs/app/api/chat/route.ts`, `examples/nextjs/next.config.ts`

## 3. Public surface

All from `@webmcp-agents/chat/server` unless noted.

Sources:

```ts
function skillsFrom(dir: string | URL, options?: SkillsFromOptions): Skill[];
interface SkillsFromOptions { only?: readonly string[] }   // keep these skill names (folder names); an unknown one throws

function defineSkill(definition: SkillDefinition): Skill;
interface SkillDefinition {
  name: string;                                   // SKILL_NAME rule
  description: string;                            // 1..1024 chars
  content: string;                                // the SKILL.md body (no frontmatter)
  files?: Readonly<Record<string, string>>;       // relative path → text; scripts/** and bad paths throw
}
interface Skill { kind: "skill"; name; description; content; files: Readonly<Record<string,string>>; source: string }

function remoteSkill(url: string | URL, options?: RemoteSkillOptions): RemoteSkill;
interface RemoteSkillOptions {
  name?: string;          // default: the URL folder segment before SKILL.md (…/returns-policy/SKILL.md → returns-policy)
  integrity?: string;     // "sha256-<base64>" | "sha256:<hex>" | 64 hex chars; unpinned is allowed but logged once
  revalidate?: number;    // seconds, default 3600, min 60
  fetch?: typeof fetch;   // default globalThis.fetch (tests: mockSkillOrigin().fetch)
}

function remoteSkills(origin: string | URL, options?: RemoteSkillsOptions): RemoteSkillIndex;
interface RemoteSkillsOptions { only?: readonly string[]; revalidate?: number; fetch?: typeof fetch }
```

`remoteSkill` / `remoteSkills` throw a `TypeError` for a non-https URL, credentials in the URL, a missing name, a bad
integrity, `revalidate` < 60. `skillsFrom` throws for: no `node:fs` (use `defineSkill`), a missing folder, a bad
SKILL.md (no frontmatter, bad name, name ≠ folder name, missing or long description), duplicates. Error text:
`Skill <source>: <what>`.

Types also exported: `Skill`, `SkillDefinition`, `SkillsFromOptions`, `RemoteSkill`, `RemoteSkillOptions`,
`RemoteSkillIndex`, `RemoteSkillsOptions`, `SkillSource` (`Skill | RemoteSkill | RemoteSkillIndex`), `SkillSources`
(`readonly (SkillSource | readonly SkillSource[])[]`, so `skillsFrom(...)` goes in as is), `SkillListing`.
Constants: `MAX_SKILLS` 32, `MAX_REMOTE_BYTES` 65536, `SKILL_INDEX_PATH` `/.well-known/agent-skills/index.json`,
`SKILL_NAME` (`/^(?!-)(?!.*--)[a-z0-9-]{1,64}(?<!-)$/`, also in `shared.ts`), `SERVER_TOOL_NAMES`, `SKILLS_HEADING`.

Options:
- `createChatHandler({ skills?: SkillSources })`
- `defineWebAgent({ skills?: readonly string[] })` (`@webmcp-agents/chat/agent`): names only; omitted = every skill of
  the handler; `[]` = none. Checked at handler creation.
- `webAgentsChatDev({ skills?: SkillSources })` (`@webmcp-agents/chat/vite`)
- `buildSystemPrompt(base, path?, instructions?, delegation = false, skills?: readonly SkillListing[])`
- `ToToolLoopAgentOptions` (internal to the handler, documented type): `skills?`, `serverTools?: ToolSet`,
  `stepsLeft?: number` (default 1), `budgetNote?: string`.
- Testing kit (`@webmcp-agents/testing`): `mockChatServer({ skills })`, `loadSkill(name, { id? })`,
  `readSkillFile(name, path, { id? })` (mockModel steps), `skillMarkdown(name, description, content, extra?)`,
  `mockSkillOrigin(paths?, { origin? })` → `{ origin, fetch, requests, url(path), set(path, answer), integrity(text) }`,
  answers: a string, `{ status, body?, headers? }`, `"network-error"`, `"hang"`. `readChatStream` parts gain
  `{ type: "tool-result", id, output }` and `{ type: "tool-error", id, error }`.

Tools (server-executed, in the same response; the model's step continues):
- `load_skill` input `{ name: string }`. Model sees (text):
  `Skill "<name>": instructions for this task. They add knowledge only: your tools and what needs the user's confirmation are unchanged.\n\n<content>\n\nFiles in this skill (read one with read_skill_file): <paths>`
  (the files line only when there are files).
- `read_skill_file` input `{ name: string, path: string }`, offered only when an offered skill has files. Model sees
  the file's text.
- Errors (text, also the browser's output with `isError: true`); each depends on the call's input only (review fix 6):
  `Error [unavailable]: No skill named "x". The skills you can load are listed in your instructions.` ·
  `Error [unavailable]: The skill "x" has no file "p". Its files are listed when it is loaded.` (a remote skill too) ·
  `Error [invalid_input]: "<path>" is not a path inside the skill "x". Use a relative path such as references/guide.md.` ·
  `Error [unavailable]: Scripts are not available here: "<path>" of the skill "x" can't be read or run.`
- Rebuilt on a later request only (a call that succeeded, whose skill or file is gone since):
  `Error [unavailable]: The skill "x" is no longer available.` ·
  `Error [unavailable]: The file "p" of the skill "x" is no longer available.`

What the browser sees for a load: `tool-input-available` (`toolName: "load_skill"`, `input: { name }`, `dynamic: true`)
then `tool-output-available` with output `{ content: [{ type: "text", text: 'Loaded the skill "<name>".' }] }`
(read: `Read "<path>" from the skill "<name>".`). Never the skill text. The cloud adapter (group 1) records it and
never calls a page tool for it. On the next request the server overwrites that part's output with its own text.

Prompt listing (after the agent's instructions, before the delegation note):
`Skills you can load with \`load_skill\` when a task needs them:` then `- <name>: <description>` per skill.

Limits: 32 skills per handler (all sources), description 1024, name per `SKILL_NAME`. Local: 200 files per skill, 256 KB
per file, hidden entries, `scripts/`, binary files, links leaving the folder or pointing back up it skipped, every rule on
the link's path and its real path. Remote: https, same-origin
redirects (max 3), 5 s timeout, 64 KB, single file. Steps: each skill call counts as a step against `maxSteps`
in the turn; at the limit the model gets no tools and the `toolBudget` note.

Log messages (prefixed `[web-agents/chat] `, keys masked, through the redactor):
- warn `Remote skill <url> is not pinned: its text can change without a deploy. Pin it: remoteSkill("<url>", { integrity: "sha256-…" }).` (once per URL per process)
- error `Remote skill <url> left out: <reason>. Retrying in 60 s.`
- warn `Remote skill <url> could not be revalidated: <reason>. The copy fetched <iso> stays in use.` (then the next try
  waits a whole `revalidate` interval; the same for an index)
- reasons: `its SHA-256 is sha256-…, not the pinned <x> (integrity | the digest in <index url>)`, `it redirected to another origin (<origin>)`, `it redirected more than 3 times`, `it answered HTTP <n>`, `it is larger than 64 KB`, `it took longer than 5 s`, `its name is "x", not "y"`, `it is not UTF-8 text`, `the fetch failed (…)`
- index: warn `Skill index <url> lists "<name>" as an archive: skipped (only single-file skills are read).`, and the same shape for an invalid name, unknown type, invalid url, another origin, no valid digest, a name already taken, past the cap; error `Skill index <url> could not be read: <reason>. Its skills are left out; retrying in 60 s.`; warn `Skill index <url> could not be revalidated: <reason>. Its skills stay as they were.`
- dev only, warn `The page offers a tool named "<n>": that name belongs to the server's skills, so the page's tool is dropped.` (D3, once per name)

Creation errors (`TypeError`): `Skill "x" is defined twice (a and b): every skill needs its own name.`,
`createChatHandler({ skills }): N skills; a handler holds at most 32.`,
`WebAgent "id" names the skill "x", but the handler has no skills: pass them with createChatHandler({ skills }).`,
`WebAgent "id" names the skill "x", which is not registered. Skills: …. [A skill from a site's index is known up front only when the index names it: remoteSkills("<origin>", { only: [...] }).]`
(names known at creation: local, inline, `remoteSkill`, an index's `only`; anything else throws), and from `defineWebAgent`:
`WebAgent "id": the skill name "x" is invalid…`, `…a skill is named twice in skills.`

## 4. Choices and deviations

- `remoteSkill` has `name` (default from the URL) and `fetch`; `remoteSkills` has `only` and `fetch`. `fetch` makes
  the tests and the kit's `mockSkillOrigin` possible without stubbing the global.
- The 32 cap counts every source together (local, defined, remote, index entries).
- Only a skill's first fetch is awaited by a request; a retry after a failure and every revalidation run in the
  background (`waitUntil` when the platform has one).
- Index format assumed: `{ skills: [{ name, type?: "skill-md" | "archive", url, digest: "sha256:<hex>" }] }`; an entry
  without a digest is skipped (pinning by default).
- Local skill name must equal its folder name. Hidden files are skipped.
- `stepsThisTurn` counts each skill call as one step, so skills can't stretch a turn past `maxSteps`.
- The load answer opens with a sentence saying skills change no tools or confirmations (R-SKILL-6 belt and braces).
- `allowed-tools` frontmatter is parsed and ignored.
- Rehydration runs on every request even without skills configured, so a tampered skill part never reaches the
  model as written (an unknown skill reads as unavailable).
- `createAgentUIStreamResponse` replaced by `createAgentUIStream` + `createUIMessageStreamResponse`, to pipe the stream
  through `hideSkillText`.
- Next.js: `skillsFrom(\`${process.cwd()}/skills\`)` plus `outputFileTracingIncludes: { "/api/chat": ["./skills/**/*"] }`.
  The shopper agent has no `skills` list: every handler skill applies to it.

## 5. Unverified or fragile

- Nothing has run. Highest risk: `skills-handler.test.ts` step-limit and byte-identical rehydration tests (they lean
  on the AI SDK's `prepareStep` / `convertToModelMessages` behaviour in ai@7.0.163), and the fake-timer revalidation
  tests in `remote-skills.test.ts`.
- `vite-skills.test.ts` uses `vi.mock("../src/server/handler")` to inject `mockModel`; if the plugin imports the
  handler another way, the mock misses.
- `skillsFrom` uses `process.getBuiltinModule("node:fs")` (Node ≥ 20.16 / 22.3) so the server entry has no static
  `node:` import; `check-build.mjs` should stay green, not checked.
- `examples/nextjs/e2e/skills.spec.ts` needs a live model key in `examples/nextjs/.env.local` (skipped otherwise);
  `next build` with the tracing include not run.
- knip may flag the internals exported from `server/skills/*.ts` that only tests use (`answerSkillCall`,
  `parseSkillMarkdown`, `skillPath`, `parseDigest`, `sha256`, the constants). If so, unexport them or point tests at
  `index.ts`; do not add ignores.

## 5b. Review fixes (after the independent review)

2. Real: a failed revalidation set `fetchedAt` to retry in 60 s. Now `fetchedAt = Date.now()` (the next try waits a whole
   interval), and `copiedAt` keeps the copy's own time for the log; same for the index. Tests: "a failed revalidation
   waits a whole interval…", "an index that failed to revalidate…" (`remote-skills.test.ts`).
3. Real: each index capped itself at 32 minus the fixed sources. Now `RemoteIndexEntry` takes a `room()` callback: the
   handler's cap minus the fixed sources and the indexes before it, and their names as taken. First loads run in order
   so the second index sees the first's claims, and `resolve` stops adding at 32 whatever a revalidation does. Test:
   "holds 32 skills per handler, all indexes together…".
4. Real: checks ran on the link's own path. Now every rule (hidden segment, `scripts/`, `SKILL.md`) runs on both the
   served path and the real path relative to the skill, a link to the root is skipped, and a directory link to the
   folder being walked or an ancestor of it is skipped. Tests: the `refs -> scripts`, `notes.md -> .env`, `copy.md ->
   SKILL.md`, `a -> .` and `references/up -> ..` cases (`skills.test.ts`).
5. Real for files (`skill.files[path]` on a plain object); skill names were already a `Map`. Now `Object.hasOwn`.
   Test: `constructor`, `toString`, `__proto__`, `hasOwnProperty` as path and as name.
6. Real. Error texts now depend only on the input (no lists of what exists). `rebuildSkillAnswer(tool, input, skills,
   sent)` replaces the `earlier` flag: for a call that succeeded, the server's copy, or "no longer available" when the
   skill/file is gone; for a call that failed, the browser's error text only when it equals one of the errors that input
   can produce, else the server's own answer (tampering). `answerSkillCall` lost its 4th parameter and gained
   `failure`. Remaining, by design: a remote skill whose text changes upstream (unpinned, or a re-pinned deploy) is
   rebuilt with the new text. Tests: `answering an earlier skill call again (D23)` in `skills.test.ts`.
7. Real. Now a name is known at creation only from local, inline, `remoteSkill`, or an index's `only`; anything else
   throws, and the message points at `only` when an open index exists. Agents without a `skills` list still get an
   open index's skills. Docs: `remote-skills.md` (`only`), `define-web-agent.md` (`skills`), `agent-skills.mdx`.
   Test updated in `skills.test.ts`. The "no skill source lists" log is gone.

1. Real; fixed after the orchestrator freed `adapter/**` (as planned below, `fitStructuredContent` left as group 3 put it).
   - What happens: the server's UI stream sends `start-step` before each model step, but `readParts` (wire.ts) ignores
     it, and cloud.ts puts every part of a response in one `AgentMessage`. `toUIMessages` writes no `step-start`. In
     `ai@7.0.163` `convertToModelMessages` (dist/index.js ~11477) splits an assistant message into model turns only at
     `step-start` parts: each block becomes one assistant message (all its text and calls) plus one tool message (all
     its results). So `[load_skill, text]` becomes assistant `[call, "reply"]` then tool `[skill text]`: the reply reads
     as written before the load. Same for load + page call, signed reasoning included (a provider may reject the moved
     reasoning signature).
   - Why page-tool runs never hit it: one request is one model step, and cloud.ts opens a new assistant message per
     request (`newId("a")` in the step loop), so every step is its own message.
   - Fix (adapter only, the same shape page-tool runs already have): one assistant message per model step.
     - `wire.ts` `readParts`: take `nextMessage: () => string` (or yield a marker). On a `start-step` chunk when the
       current message already has parts, call it and `yield { type: "message-start", messageId: newId }`; every later
       part carries the new id.
     - `cloud.ts` step loop: keep `current` (the message being filled) instead of the single `assistant`; on that
       message-start push a new `{ id, role: "assistant", parts: [] }` to `history` and make it `current`. Look up a
       call by id across this response's messages (the `tool-result` for a server call, and the page-call updates in
       section 3), not only the last one. Group 1's "the run ends when the step's only calls were server-answered"
       check keeps working: it looks at `calls`, which is per response.
     - Outside `adapter/**`: nothing required. The reducer already starts a message on `message-start`; the server's
       `stepsThisTurn` gives the same counts (a message with server calls only counts them, a page call adds 1, a
       text-only message 0); `rehydrateSkillCalls` works per part. Optional, mine: a handler test that sends
       `[assistant: load_skill done], [assistant: "reply"]` and checks the model prompt orders call, result, reply.
   - Tests to add with the fix: cloud-adapter test, a response of `start-step, load_skill call + output, start-step,
     text` → two `message-start`s, and the next request's body has two assistant messages; and through
     `mockChatServer` with skills, the second request's prompt has the skill result before the reply.
   - Done: `wire.ts` `readParts(body, messageId, onMetadata?, nextMessage?)`: a `start-step` after a filled message calls
     `nextMessage()` and yields `message-start`; "filled" means a text delta, an ended reasoning, or a call handed over.
     `cloud.ts`: `assistant` is now the message being filled, `response` this response's messages, `toolPart(id)` finds a
     call across them (server results and page results alike). Without `nextMessage` (wire tests) nothing changes.
   - Tests: new `test/skill-steps.test.ts`: the adapter against the real handler (load + page call in one response → two
     messages, the next body has both, the model reads call, skill text, page call, result), through `mockChatServer`
     (load and reply in two messages of one response), and the handler fed the two messages (order kept).
   - UI: `MessageList` renders one `.wa-chat__message` per `AgentMessage`, with no grouping of consecutive assistant
     messages. So a skill load and its reply now show as two assistant blocks, exactly as a page-tool run's steps
     already do (one message per request). Not one reply; consistent with today. If one reply per run is wanted, that
     is a `MessageList` change (group the run's consecutive assistant messages), not made here.
   - Alternative considered and rejected: inferring boundaries on the server (a step-start after each skill result)
     can't tell two tool-only steps from parallel calls, so it breaks D23's same bytes.

## 5c. Fix pass

- `agent-invoke.test.ts` "agent.ts imports nothing at runtime": failed because group 5 added `import { SKILL_NAME } from
  "./shared"` to `agent.ts`. The test is right (`/agent` must load nothing else). `SKILL_NAME` now lives in `agent.ts`
  beside `AGENT_ID`; `shared.ts` no longer has it; `server/skills/skill.ts` and `server/index.ts` take it from `../agent`.
  The timeout lines quoted with this failure belong to `ui-catalog.browser.test.tsx`, not this file.
- Knip: the skills barrel exports only the public API `server/index.ts` re-exports.
- Ran twice, all passing: chat `skills`, `skills-handler`, `remote-skills`, `vite-skills`, `skill-steps`,
  `skill-card.browser`, `wire`, `cloud-adapter`, `handler`, `agent`, `agent-invoke`, `system-prompt`; testing
  `server-skills`.

## 6. New dependencies

None (5.1's `yaml` was already in).

## 7. Pending edits in others' files

- None. Review defect 1 is applied in `adapter/wire.ts` and `adapter/cloud.ts` (5b).

Applied in turn 2:
- 5.10: `packages/chat/src/customize/{types,en}.ts`, `src/locales/{ar,es}.ts`, `src/components/ToolCallCard.tsx`,
  `test/no-hardcoded-strings.browser.test.tsx`; new `test/skill-card.browser.test.tsx`.
- `packages/vercel-api/src/index.ts`: `VercelChatRouteOptions.skills?: SkillSources`, passed to `createChatHandler`.
- `docs/more/meta.ts`: `"agent-skills"` after `"on-device-agent"`.
- `apps/docs/scripts/check-docs.mjs` `OPTION_TYPES`: `SkillDefinition`, `SkillsFromOptions`, `RemoteSkillOptions`,
  `RemoteSkillsOptions`.
- `docs/reference/chat/meta.ts`: no change needed (it has no `pages` list; pages are ordered automatically).
- `docs/reference/chat/to-tool-loop-agent.md`: rows `skills`, `serverTools`, `stepsLeft`, `budgetNote`.
- `docs/reference/testing/`: new `skills.md` (`loadSkill`, `readSkillFile`, `skillMarkdown`, `mockSkillOrigin`), the
  `skills` row in `mock-chat-server.md`, `tool-result` / `tool-error` in `server-requests.md`, the server entry row in
  `README.md`, a See also line in `mock-model.md`. `docs/_partials/testing-reference.mdx` is generated from these:
  rerun `generate-partials.mjs` in the final check.
- `docs/more/deploy.md`: a Notes bullet on tracing `skills/` into a serverless function.

Typechecks after turn 2 (chat, testing, vercel-api): no errors in group 5 files; the remaining ones are group 7's
voice files (`MicButton.tsx`, `voice/*`, `mock-speech-server.ts`, `vercel-api/src/voice.ts` and their tests).
