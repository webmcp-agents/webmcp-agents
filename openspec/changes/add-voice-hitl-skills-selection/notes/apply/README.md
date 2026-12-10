# Apply sessions: the rules

You are one of several sessions applying the OpenSpec change `add-voice-hitl-skills-selection`. Each session owns
one task group of `tasks.md`. An orchestrator session starts you, reviews what you build and answers for the whole
change. Paths below are relative to the change folder, `openspec/changes/add-voice-hitl-skills-selection/`.

## Read first

1. `proposal.md` (skim), then in `design.md` the Context section and the decisions your brief names.
2. The spec files your brief names (`specs/<capability>/spec.md`): the requirements and their scenarios.
3. Your group in `tasks.md`.
4. The handoff notes of earlier groups your brief names (`notes/apply/*.md`): the real names and signatures
   they landed, which win over what design.md guessed.

The repo's `CLAUDE.md` applies in full: its patterns, its architecture rules and its gotchas.

## What done means

- Every task of your group is implemented: the code, the tests it names, the docs it names.
- `design.md` says how, `specs/` says what. Use the names design.md gives (exports, options, attributes,
  strings). Where design.md does not fit the code as you find it, take the smallest deviation that keeps
  the spec true, and write it in your handoff note. Never narrow or drop a requirement silently.
- No stubs, no `TODO`, nothing left "for later", unless your brief says another group does that part.
- Public API: TSDoc on every export and every option (why, and the default). Strings in `en`, `ar` and `es`.
  UI the library renders carries `data-web-agents-ui`. No DOM access at import time.
- Docs are part of the group: the pages and reference files your tasks name, in the house format
  (`docs/README.md` "How these docs are written"), with code as real files in `docs/_examples/`.

## Deferred to the end: do not run

The whole change is checked once, after every group is in. Running checks per group would repeat the same
slow work thirteen times.

- Do not run: `pnpm check`, `pnpm test`, vitest, `pnpm build`, `pnpm e2e`, the size budget, konsistent, knip,
  `check-exports`, the docs checks, Biome (lint or format), `generate-partials.mjs`, the registry build, or
  the registry copy into `examples/nextjs`.
- Still write every test your tasks name. A task's "verify …" clause says what its test must cover: write
  that test carefully (follow a neighbouring test file's shape and the kit in `packages/testing`), but do
  not run it.
- Allowed: `pnpm --filter <package> typecheck` for each package you changed, at the end of your work. Fix
  the errors in files you wrote or edited. List the others in your note; do not fix them.
- Skip tasks that say "Run `pnpm check`" and every manual check (real hardware, real API keys). List them
  as deferred.
- `pnpm install`: only when your brief says you may. Otherwise edit `package.json` and list the dependency
  in your note.

## Sharing the folder

Other sessions edit this same checkout at the same time as you.

- Commit nothing. No branch switch, stash, reset, restore, `git checkout` of files or `git clean`.
- Edit only what your brief lists as yours. A new file inside your areas is yours.
- Everything else is read-only for you. When you need a change there, do not make it: write it under
  "Pending edits in others' files" in your note, exact enough to apply (file, the place, the text).
  Build your own code as if the edit were there.
- Never rewrite a whole existing file that is not only yours: targeted edits, re-reading the place just
  before you change it. No scripted bulk edits (sed, codemods) outside your own new files.
- Never edit `tasks.md`.
- Never "fix" code you do not own, even when it looks broken: it may be mid-edit. Mention it instead.

## When something is unclear

Pick the option that keeps the spec true, write the choice in your note, and go on. Message the
orchestrator only when you cannot continue at all.

## Handoff note

When you finish, write `notes/apply/<nn>-<group>.md` (the path is in your brief; update it on later turns):

1. Tasks, by number: done / partly (what is missing) / deferred (why).
2. Files created, and existing files changed.
3. Public surface you added, with exact names and signatures: exports, props, options, attributes,
   strings, CSS tokens, env vars. Later groups build on this list without reading your code.
4. Choices you made where design.md was silent, and deviations from it with the reason.
5. What is unverified or fragile: where the final test run is most likely to fail.
6. New dependencies (package, version, which `package.json`).
7. Pending edits in others' files.

Your final message starts with `GROUP <n> DONE` or `GROUP <n> BLOCKED: <why>`, then at most ten lines:
what is missing, deviations, anything the orchestrator must decide. Do not repeat the note.
