# Spec Delta

## MODIFIED Requirements

### Requirement: R-TOOL-1 The check fails on dead code and on a broken convention
`pnpm check` SHALL fail on an unused file, an unused export, an unused dependency, and on a broken structural
convention, with `knip.json` and `konsistent.json` describing the three packages (`core`, `client`, `server`) and
their entries. A real finding SHALL be fixed or removed; it SHALL NOT be silenced by an ignore entry.

#### Scenario: A locale file that does not export itself
- **WHEN** a chat locale file `fr.ts` is added and does not export `fr`
- **THEN** `pnpm konsistent` exits non-zero and names the file and the missing export

#### Scenario: An export nothing uses
- **WHEN** a package source file gains an export that no entry, test or other workspace imports
- **THEN** `pnpm knip` exits non-zero and names the file and the export

#### Scenario: A dependency nothing imports
- **WHEN** a `package.json` lists a dependency that no file of that workspace imports
- **THEN** `pnpm knip` exits non-zero and names the package and the dependency

#### Scenario: A package missing a required file
- **WHEN** a directory under `packages/` has no `README.md`, `tsdown.config.ts`, `vitest.config.ts` or `src/index.ts`
- **THEN** `pnpm konsistent` exits non-zero and names the directory and the missing file

#### Scenario: An entry knip does not know
- **WHEN** a package gains an entry in its `exports` that `knip.json` does not list
- **THEN** `pnpm knip` reports that entry's exports as unused

#### Scenario: A clean tree
- **WHEN** `pnpm check` runs on the repository with no finding
- **THEN** both tools exit zero and the remaining checks (Biome, typecheck, test, build, size, registry) run

#### Scenario: An invalid configuration
- **WHEN** `konsistent.json` holds a rule type or a placeholder helper the tool does not know
- **THEN** `konsistent validate` exits non-zero and names the rule, and `pnpm check` does not pass
