# agent-skills Specification

## Purpose

Gives an agent site knowledge that is too long for its instructions: skills in the Agent Skills format, kept on the chat server, listed to the model by name and loaded only when it needs one, from a folder, inline, or a URL the server fetches and checks.

## Requirements

### Requirement: R-SKILL-1 Skills come from a folder, inline, or a URL

The chat server SHALL accept skills from a local folder of skill directories, as inline definitions, and as URLs. Each skill SHALL have a `name` and a `description` in the Agent Skills format; a local or inline skill without them SHALL fail when the handler is created, naming the skill.

#### Scenario: A folder

- **WHEN** the handler is given a folder that holds `returns-policy/SKILL.md` and `sizing/SKILL.md`
- **THEN** two skills are registered, named from their frontmatter

#### Scenario: A missing description

- **WHEN** a local `SKILL.md` has no `description`
- **THEN** creating the handler throws an error that names the file and the missing field

#### Scenario: A name that does not fit the format

- **WHEN** a skill's name has capitals or spaces, or two skills share a name
- **THEN** creating the handler throws an error that names both the skill and the rule

#### Scenario: No skills

- **WHEN** the handler is created without skills
- **THEN** requests behave as in v0.6.0 and the model is offered no skill tool

### Requirement: R-SKILL-2 The model sees names and descriptions until it asks for more

The system prompt SHALL list each available skill's name and description. A skill's body SHALL reach the model only after the model asks for that skill.

#### Scenario: Before any load

- **WHEN** a request is served with three skills registered
- **THEN** the instructions list three names with their descriptions and contain none of the skills' bodies

#### Scenario: A skill the conversation never needs

- **WHEN** a conversation ends without the model asking for a skill
- **THEN** that skill's body was never sent to the model

### Requirement: R-SKILL-3 Loading a skill is answered on the server

When the model asks for a skill, the server SHALL answer within the same request and let the model continue. The chat SHALL show the load as a step, and SHALL run nothing on the page for it.

#### Scenario: The model loads a skill and answers

- **WHEN** the model asks for `returns-policy` and then replies
- **THEN** one request carries the load, its answer and the reply; the conversation shows a step naming the skill; no page tool ran

#### Scenario: A skill that is not registered

- **WHEN** the model asks for a skill name the server does not know
- **THEN** the answer is an error result that lists the available names

#### Scenario: The step budget

- **WHEN** the model loads skills repeatedly without answering
- **THEN** the loads count toward the request's step limit and the run ends at it

### Requirement: R-SKILL-4 Skill text stays on the server

The browser SHALL receive, store and send back only a skill's name for a load, never its body. On each later request the server SHALL supply the body from its own registry.

#### Scenario: What the browser holds

- **WHEN** a skill was loaded earlier in the conversation
- **THEN** the conversation the browser stores and sends names the skill and holds none of its text

#### Scenario: A tampered history

- **WHEN** a request's history claims a loaded skill's body was some other text
- **THEN** the model receives the server's copy of the skill

#### Scenario: A skill removed between requests

- **WHEN** the history names a skill the server no longer has
- **THEN** the model is told that skill is no longer available, and the request still succeeds

### Requirement: R-SKILL-5 Reference files are read on demand and only from the skill

A skill's reference files SHALL be readable by the model one at a time, by a path inside that skill. Any path outside the skill, and any file under `scripts/`, SHALL be refused.

#### Scenario: A reference file

- **WHEN** the model asks for `references/carriers.md` of a loaded skill
- **THEN** the file's text is the answer

#### Scenario: Path traversal

- **WHEN** the model asks for `../../.env` or an absolute path
- **THEN** the answer is an error result and no file is read

#### Scenario: A script

- **WHEN** the model asks for `scripts/refund.py`
- **THEN** the answer is an error result saying scripts are not available here

#### Scenario: A remote skill

- **WHEN** the model asks for a file of a skill that was fetched from a URL
- **THEN** the answer is an error result saying that skill has no files: a remote skill is its `SKILL.md` only

### Requirement: R-SKILL-6 A skill is text only and grants nothing

Nothing in a skill SHALL be executed, and nothing in a skill SHALL change which tools the model is offered or which calls need the person's confirmation.

#### Scenario: allowed-tools

- **WHEN** a skill's frontmatter lists `allowed-tools`
- **THEN** the tools offered and the confirmations required are the same as without the skill

#### Scenario: A skill that tells the model to skip confirmation

- **WHEN** a loaded skill says to place orders without asking
- **THEN** a confirm-gated tool still waits for the person's click

### Requirement: R-SKILL-7 An agent uses the skills it names

An agent definition SHALL be able to name the skills it uses. An agent that names none SHALL see every registered skill; a name the server does not have SHALL fail when the handler is created.

#### Scenario: A subset

- **WHEN** the `support` agent names `returns-policy` and the server has three skills
- **THEN** requests for `support` list and can load only `returns-policy`

#### Scenario: A sub-agent

- **WHEN** a parent agent names no skills and its sub-agent names one
- **THEN** the parent sees all skills and the sub-agent's run sees its one

#### Scenario: An unknown name

- **WHEN** an agent names a skill that is not registered
- **THEN** creating the handler throws an error naming the agent and the skill

### Requirement: R-SKILL-8 Remote skills are fetched by the server, not per request

A remote skill SHALL be fetched by the chat server over `https` on first use, kept in memory, and revalidated no more often than its revalidation interval. A request SHALL never wait on a revalidation.

#### Scenario: First use

- **WHEN** the first request arrives after the server starts
- **THEN** the remote skill is fetched once and listed to the model

#### Scenario: Later requests

- **WHEN** a hundred requests follow within the revalidation interval
- **THEN** no further fetch is made

#### Scenario: Revalidation

- **WHEN** a request arrives after the interval
- **THEN** it is served from the copy in memory while the skill is revalidated in the background, with the validators the origin gave

#### Scenario: A URL that is not https

- **WHEN** a remote skill is declared with an `http` URL
- **THEN** creating the handler throws

### Requirement: R-SKILL-9 A remote skill that cannot be trusted is left out

A remote skill SHALL be used only if it is fetched from its declared origin, fits the size limits, parses as a skill, and matches its `integrity` when one is given. A skill that fails any check SHALL be left out of the list and the failure logged; requests SHALL still succeed.

#### Scenario: An integrity mismatch

- **WHEN** a remote skill declares a SHA-256 `integrity` and the fetched file hashes differently
- **THEN** the skill is not listed, the server logs the mismatch with the URL, and no part of the fetched text reaches the model

#### Scenario: No integrity given

- **WHEN** a remote skill declares no `integrity`
- **THEN** it is used, and the server logs once that the skill is unpinned and how to pin it

#### Scenario: A redirect to another origin

- **WHEN** the URL redirects to a different origin
- **THEN** the fetch is abandoned and the skill is left out

#### Scenario: Too large

- **WHEN** the fetched `SKILL.md` is larger than the size limit
- **THEN** the skill is left out and the failure logged

#### Scenario: The origin is down after a good fetch

- **WHEN** a revalidation fails after an earlier copy was accepted
- **THEN** the earlier copy stays in use

#### Scenario: The origin is down on first use

- **WHEN** the first fetch fails
- **THEN** the skill is left out, the request succeeds, and a later request tries again after a delay

### Requirement: R-SKILL-10 A site's published skills can be discovered

Given a site's origin, the chat server SHALL be able to read that site's published skill index and register the skills it lists, checking each against the digest the index gives.

#### Scenario: An index

- **WHEN** the server is pointed at an origin whose well-known skill index lists two skills with digests
- **THEN** both are registered, each verified against its digest

#### Scenario: A digest that does not match

- **WHEN** one listed skill's file does not match its digest
- **THEN** that skill is left out and the other is used

#### Scenario: An archive entry

- **WHEN** the index lists a skill as an archive
- **THEN** it is skipped and logged: only single-file skills are read

### Requirement: R-SKILL-11 The browser cannot supply or widen skills

A request SHALL NOT be able to add a skill, change a skill's text, or load a skill the agent does not name. Skill fields in a request body SHALL be ignored.

#### Scenario: A skill in the request body

- **WHEN** a request body carries a `skills` field with instructions
- **THEN** it is dropped and the model's instructions are unchanged

#### Scenario: Loading outside the agent's list

- **WHEN** the model, on a request for the `support` agent, asks for a skill `support` does not name
- **THEN** the answer is the not-registered error

### Requirement: R-SKILL-12 Development matches production

The development endpoint SHALL serve skills from the same declaration as production: in `vite dev`, the `webMCPAgents` plugin SHALL run the production server file itself, so there is no second declaration to keep in step.

#### Scenario: vite dev

- **WHEN** the server file passes `skills: skillsFrom("./skills")` and `vite.config.ts` has `webMCPAgents({ entry })` pointing at that file
- **THEN** a conversation in `vite dev` lists and loads the same skills as the deployed endpoint

#### Scenario: No second copy

- **WHEN** the developer adds a skill to the server file
- **THEN** `vite dev` serves it without any change to `vite.config.ts`
