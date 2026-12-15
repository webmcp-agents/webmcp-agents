/**
 * The skills one handler holds (D21, D24): every source checked when the handler is created (names, duplicates, the
 * 32-skill cap, the names agents use), remote ones fetched and cached here, per handler. A request asks for the skills
 * its agent may use (`resolve`); that waits only on a first fetch, never on a revalidation.
 */
import type { WebAgent } from "@webmcp-agents/core/agent";
import {
  type IndexRoom,
  RemoteEntry,
  RemoteIndexEntry,
  type RemoteSkill,
  type RemoteSkillIndex,
  type ResolvedSkill,
  type Schedule,
  type SkillLog,
} from "./remote";
import { MAX_SKILLS, type Skill } from "./skill";

/** Anything `createWebMCPAgentServer({ skills })` takes: skills in memory, a remote skill, a site's index. */
export type SkillSource = Skill | RemoteSkill | RemoteSkillIndex;

/** `skills` as given: sources, or lists of them (`skills: [skillsFrom("skills"), remoteSkill(url)]`). */
export type SkillSources = readonly (SkillSource | readonly SkillSource[])[];

/** The skills of one handler. */
export interface SkillRegistry {
  /**
   * Every name a source declares up front (local, inline, `remoteSkill`, `remoteSkills({ only })`): the only names an
   * agent's `skills` may use.
   */
  readonly known: ReadonlySet<string>;
  /**
   * The skills an agent may use, by name, available now: `scope` is the agent's `skills` (undefined: all). Waits for a
   * remote source's first fetch; schedules due revalidations with `schedule` and returns without waiting for them.
   */
  resolve(scope: readonly string[] | undefined, schedule: Schedule): Promise<Map<string, ResolvedSkill>>;
}

const isSource = (value: unknown): value is SkillSource =>
  typeof value === "object" &&
  value !== null &&
  ((value as SkillSource).kind === "skill" ||
    (value as SkillSource).kind === "remote-skill" ||
    (value as SkillSource).kind === "remote-skills");

/** Flatten `skills` and check each entry is a source. */
export function flattenSkillSources(skills: SkillSources): SkillSource[] {
  const out: SkillSource[] = [];
  for (const item of skills) {
    for (const source of Array.isArray(item) ? item : [item]) {
      if (!isSource(source)) {
        throw new TypeError(
          "createWebMCPAgentServer({ skills }): every entry must come from skillsFrom(), defineSkill(), remoteSkill() or remoteSkills().",
        );
      }
      out.push(source);
    }
  }
  return out;
}

/**
 * Check the sources and the agents' skill names; throws a `TypeError` naming the skill (or agent) and the rule: a name
 * used twice, more than 32 skills, an agent naming a skill no source declares up front, an agent naming skills when the
 * handler has none. A skill an index lists without `only` is not declared up front (it can't be known before the index
 * is read): an agent without a `skills` list may use it, an agent that names it fails here; name it in the index's `only`.
 * The 32-skill cap holds for the whole handler: indexes fill what the other sources leave, in the order given.
 */
export function createSkillRegistry(skills: SkillSources, agents: Iterable<WebAgent>, log: SkillLog): SkillRegistry {
  const sources = flattenSkillSources(skills);
  const local = new Map<string, ResolvedSkill>();
  const remote: RemoteEntry[] = [];
  const indexes: RemoteSkillIndex[] = [];
  const where = new Map<string, string>();
  const claim = (name: string, label: string): void => {
    const first = where.get(name);
    if (first) throw new TypeError(`Skill "${name}" is defined twice (${first} and ${label}): every skill needs its own name.`);
    where.set(name, label);
  };
  for (const source of sources) {
    if (source.kind === "skill") {
      claim(source.name, source.source);
      local.set(source.name, {
        name: source.name,
        description: source.description,
        content: source.content,
        files: source.files,
        source: source.source,
      });
    } else if (source.kind === "remote-skill") {
      claim(source.name, source.url);
      remote.push(new RemoteEntry(source.url, source.name, source.integrity, source.revalidate * 1000, source.fetch, log));
    } else {
      if (indexes.some((i) => i.url === source.url)) throw new TypeError(`remoteSkills(${JSON.stringify(source.origin)}) is given twice.`);
      indexes.push(source);
      for (const name of source.only ?? []) claim(name, source.url);
    }
  }
  const fixed = local.size + remote.length;
  if (where.size > MAX_SKILLS || fixed > MAX_SKILLS) {
    throw new TypeError(`createWebMCPAgentServer({ skills }): ${where.size} skills; a handler holds at most ${MAX_SKILLS}.`);
  }
  const fixedNames = [...local.keys(), ...remote.map((r) => r.name)];
  const indexEntries: RemoteIndexEntry[] = [];
  // an index gets what the fixed sources and the indexes before it leave: one cap, one set of names, per handler
  const roomFor = (at: number) => (): IndexRoom => {
    const earlier = indexEntries.slice(0, at).flatMap((i) => i.entries.map((e) => e.name));
    return { capacity: Math.max(0, MAX_SKILLS - fixed - earlier.length), taken: new Set([...fixedNames, ...earlier]) };
  };
  indexes.forEach((source, at) => {
    indexEntries.push(new RemoteIndexEntry(source, roomFor(at), log));
  });
  const known = new Set(where.keys());

  // ---------- the names agents use, checked now (R-SKILL-7) ----------
  for (const agent of agents) {
    for (const name of agent.skills ?? []) {
      if (known.has(name)) continue;
      if (!sources.length) {
        throw new TypeError(
          `WebAgent "${agent.id}" names the skill "${name}", but the handler has no skills: pass them with createWebMCPAgentServer({ skills }).`,
        );
      }
      const open = indexes.filter((i) => !i.only).map((i) => `remoteSkills(${JSON.stringify(i.origin)}, { only: [...] })`);
      throw new TypeError(
        `WebAgent "${agent.id}" names the skill "${name}", which is not registered. Skills: ${[...known].join(", ") || "none"}.` +
          (open.length ? ` A skill from a site's index is known up front only when the index names it: ${open.join(", ")}.` : ""),
      );
    }
  }

  return {
    known,
    async resolve(scope, schedule) {
      const now = Date.now();
      const waits: Promise<void>[] = [];
      for (const entry of remote)
        if (!scope || scope.includes(entry.name)) {
          const w = entry.touch(now, schedule);
          if (w) waits.push(w);
        }
      // indexes one after another: each one's room is what the ones before it left (a revalidation running later
      // may still shift that; the cap below holds whatever happens)
      const indexesRead = (async () => {
        for (const index of indexEntries) await index.touch(now, schedule);
      })();
      waits.push(indexesRead);
      await Promise.all(waits);
      // the index's entries: touched after the index itself (a first index load fetched them already)
      const later: Promise<void>[] = [];
      for (const index of indexEntries) {
        for (const entry of index.entries)
          if (!scope || scope.includes(entry.name)) {
            const w = entry.touch(Date.now(), schedule);
            if (w) later.push(w);
          }
      }
      if (later.length) await Promise.all(later);

      const all = new Map<string, ResolvedSkill>(local);
      for (const entry of remote) if (entry.skill) all.set(entry.name, entry.skill);
      // indexes in order, never past the cap: an earlier index that grew on revalidation squeezes the later ones
      for (const index of indexEntries) {
        for (const entry of index.entries) {
          if (all.size >= MAX_SKILLS) break;
          if (entry.skill && !all.has(entry.name)) all.set(entry.name, entry.skill);
        }
      }

      if (!scope) return all;
      const scoped = new Map<string, ResolvedSkill>();
      for (const name of scope) {
        const skill = all.get(name);
        if (skill) scoped.set(name, skill);
      }
      return scoped;
    },
  };
}
