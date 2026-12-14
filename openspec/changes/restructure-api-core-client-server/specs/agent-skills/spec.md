# Spec Delta

## MODIFIED Requirements

### Requirement: R-SKILL-12 Development matches production

The development endpoint SHALL serve skills from the same declaration as production: in `vite dev`, the `webMCPAgents` plugin SHALL run the production server file itself, so there is no second declaration to keep in step.

#### Scenario: vite dev

- **WHEN** the server file passes `skills: skillsFrom("./skills")` and `vite.config.ts` has `webMCPAgents({ entry })` pointing at that file
- **THEN** a conversation in `vite dev` lists and loads the same skills as the deployed endpoint

#### Scenario: No second copy

- **WHEN** the developer adds a skill to the server file
- **THEN** `vite dev` serves it without any change to `vite.config.ts`
