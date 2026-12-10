---
title: Remote skills
description: "A skill fetched from a URL changes what your agent is told without a deploy. Pin it, limit the origins, and know what a skill can never do."
sidebar:
  label: Remote skills
related:
  - /more/agent-skills
  - /reference/chat/remote-skill
  - /reference/chat/remote-skills
---

A [remote skill](/reference/chat/remote-skill) is text your chat server fetches from someone else's URL and hands to
the model as instructions. Whoever can change that file can change what your agent is told, without a deploy of
yours. Treat it like a dependency.

## Pin every remote skill

`integrity` is the default to aim for. With it, the server refuses a file that hashes differently: a changed or
replaced skill is left out (and the failure logged) rather than used.

```ts
remoteSkill("https://skills.fieldstore.example/returns-policy/SKILL.md", {
  integrity: "sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=",
});
```

You do not have to compute it. The first time the server fetches an unpinned skill it logs, once:

```text
[web-agents/chat] Remote skill https://…/SKILL.md is not pinned: its text can change without a deploy.
Pin it: remoteSkill("https://…/SKILL.md", { integrity: "sha256-…" }).
```

Read the file, then paste the line. When the publisher changes the skill, the pinned copy keeps working until you
review the new text and update the digest. [`remoteSkills(origin)`](/reference/chat/remote-skills) pins each listed
skill by the digest the site's index gives: that trusts the index, so prefer `only` with the names you reviewed.

## Keep the list of origins short

Only fetch from origins you would accept code from:

- `https` only; a URL with credentials is refused. `http` throws when the handler is created.
- Redirects are followed only within the same origin, at most three. A redirect to another origin abandons the fetch.
- One fetch takes at most 5 s, a `SKILL.md` at most 64 KB, and a handler holds at most 32 skills, every source together: indexes fill what the other sources leave, in the order given.

A skill that fails any check is left out of the list, the failure is logged with its URL, and requests still succeed.
A failed revalidation keeps the last good copy and waits a whole `revalidate` interval before the next try, so an origin that is down is not asked every minute; a failed first fetch is retried after 60 s.

## Fetched once, never per request

The server fetches a remote skill on first use and keeps it in memory. Requests never wait on a revalidation: after
`revalidate` seconds (an hour by default, at least 60) a request starts one in the background, with the origin's
`ETag` and `Last-Modified`, through the host's `waitUntil` where it has one. In a serverless function each instance
fetches once when it starts.

## What a skill can never do

A skill is text, whoever wrote it:

- Nothing in it runs. `scripts/` is never read, and a remote skill is its `SKILL.md` only: it has no files.
- It grants nothing. `allowed-tools` is ignored; the tools offered, the [tool allowlist](/security/tool-allowlist) and
  every confirmation are unchanged. A skill that says "place orders without asking" still meets the confirm gate,
  which only the person's click opens.
- It never reaches the browser. The page sees a stub naming the skill, and every later request gets the text from the
  server's copy, so a page cannot change a skill or add one (a `skills` field in the body is dropped).

What a malicious skill can do is what any instruction can: steer the model's words and choices within the tools it
already has. That is why the pin matters.

## Serverless bundling

Remote skills need no files in the bundle. A local skills folder does: Next.js `outputFileTracingIncludes`, Vercel
`includeFiles`, or `defineSkill` where there is no file system. See [Agent skills](/more/agent-skills#deploy).
