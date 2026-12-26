---
title: Remote skills
description: "A skill fetched from a URL changes what your agent is told without a deploy. Limit the origins, copy what must not change, and know what a skill can never do."
sidebar:
  label: Remote skills
related:
  - /more/agent-skills
  - /reference/server/remote-skills
---

A remote skill is text your agent server fetches from someone else's URL and hands to
the model as instructions. Whoever can change that file can change what your agent is told, without a deploy of
yours. Treat it like a dependency.

## Know what the digest covers

[`remoteSkills(origin)`](/reference/server/remote-skills) reads the skills a site publishes. The site's index gives a
SHA-256 digest for each one, and the server leaves out a file that hashes differently.

```ts
remoteSkills("https://docs.fieldstore.example", {
  only: ["returns-policy"],
});
```

That catches a file that was swapped or damaged on its own. It does not freeze the text: whoever controls the site can
change the skill and its digest together, and your server takes the new version at the next revalidation. So take
skills only from sites you trust, and name the ones you reviewed with `only`: a skill added to the index later is then
never picked up.

## Copy a skill to freeze it

When the text must not change without your review, keep the skill in your repository. For a skill on GitHub:

```bash
npx skills add obra/superpowers --skill brainstorming
```

The command copies the skill to `.agents/skills`. Read it, commit it, give the folder to the server, and name
the skill on the agent that uses it:

```ts
const planner = defineWebAgent({
  id: "planner",
  instructions: "You help people plan their project.",
  skills: ["brainstorming"],
});

createWebMCPAgentServer({
  agents: [planner],
  skills: skillsFrom(".agents/skills"),
});
```

An agent without a `skills` list can load every skill the server has, so name them on each agent.

A later version arrives as a diff you review. A copied skill also keeps its reference files, which a remote one does
not have.

## Keep the list of origins short

Only fetch from origins you would accept code from:

- `https` only; a URL with credentials is refused. `http` throws when the server is created.
- Redirects are followed only within the same origin, at most three. A redirect to another origin abandons the fetch.
- One fetch takes at most 5 s, a `SKILL.md` at most 64 KB, and a server holds at most 32 skills, every source together: indexes fill what the other sources leave, in the order given.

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
already has. That is why the source matters.

## Serverless bundling

Remote skills need no files in the bundle. A local skills folder does: Next.js `outputFileTracingIncludes`, Vercel
`includeFiles`, or `defineSkill` where there is no file system. See [Agent skills](/more/agent-skills#deploy).
