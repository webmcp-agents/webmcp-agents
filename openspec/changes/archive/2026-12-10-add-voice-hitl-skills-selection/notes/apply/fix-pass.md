# The fix pass: rules while the full check is being made green

Every group's code is in. The orchestrator ran each package's tests once, alone; the logs are in
`notes/apply/logs/test-1-<package>.log` (colour codes removed). Each session fixes the failures in its own area.
Several sessions do this at the same time in this one folder, so:

- Run only the test files you were given, never a whole package or `pnpm check`:
  `pnpm --filter @webmcp-agents/<pkg> exec vitest run <file> [<file>…]` (add `-t "<name>"` for one test).
  Many browsers running at once make timing tests fail by load: a timeout you cannot explain from the code gets one
  rerun before you change anything.
- Decide for each failure whether the code or the test is wrong, from the spec. Fix the code when it breaks a
  requirement; fix the test when it asserts something the spec does not say or was written against a state that a
  later group changed on purpose. Never weaken a test to make it pass: say in your note what each fix was and why.
- A failure caused by another group's later change (a shared component, the session, the adapter) is still yours to
  resolve if the test is yours: read what changed (`notes/apply/*.md`), and adapt whichever side is wrong. If the
  right fix is in a file another session is likely editing right now, make it one small `Edit` after re-reading the
  file, and name it in your reply.
- Shared files (`AgentChat.tsx`, `Composer.tsx`, `MessageList.tsx`, `customize/**`, `locales/**`, `chat.css`,
  `packages/testing/src/**`): re-read right before each edit, change only your lines, never reformat.
- No commits, no `pnpm install`, no builds, no `generate-partials.mjs`, no edits to `tasks.md`. If you change
  `chat.css`, a registry block or a dependency, say so in your reply: the orchestrator regenerates, copies and installs.
- Finish when your files pass, twice in a row. Reply with: each failure, its cause in one line, what you changed.
