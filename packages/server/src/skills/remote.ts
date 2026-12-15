/**
 * Remote skills (D24): a `SKILL.md` the chat server fetches itself, once, and keeps in memory.
 *
 *   - `https:` only; redirects followed by hand, within the same origin, at most three; 5 s for the whole fetch.
 *   - `SKILL.md` at most 64 KB; it must parse as a skill whose name is the one declared.
 *   - `integrity` (`sha256-<base64>`, `sha256:<hex>` or hex) is checked when given; without one, the server logs once
 *     the digest it computed and the line to paste.
 *   - Fetched on first use (that request waits, single flight), then revalidated in the background no more often than
 *     `revalidate` with the origin's `ETag` / `Last-Modified`. A request never waits on a revalidation; the work goes to
 *     the host's `waitUntil` where it has one. A failed revalidation keeps the last good copy; a failed first fetch is
 *     retried after 60 s.
 *   - A remote skill is its `SKILL.md` only: its relative files could not be pinned by one digest.
 *
 * `remoteSkill` / `remoteSkills` only describe a source (pure data, checked when called); the fetching and the cache
 * live in each handler (`RemoteEntry`, `RemoteIndexEntry`, used by the registry).
 */
import { checkName, MAX_SKILLS, parseSkillMarkdown, SKILL_NAME } from "./skill";

/** Longest `SKILL.md` (or skill index) a remote source may serve, in bytes. */
export const MAX_REMOTE_BYTES = 64 * 1024;
/** How long one fetch may take, redirects included, in ms. */
export const REMOTE_TIMEOUT_MS = 5000;
/** Redirects followed (same origin only). */
export const MAX_REDIRECTS = 3;
/** Default revalidation interval, in seconds. */
export const DEFAULT_REVALIDATE_S = 3600;
/** Shortest revalidation interval, in seconds. */
export const MIN_REVALIDATE_S = 60;
/** Wait before a failed first fetch is tried again, in ms. */
export const RETRY_MS = 60_000;
/** Where a site publishes its skills (`remoteSkills(origin)`). */
export const SKILL_INDEX_PATH = "/.well-known/agent-skills/index.json";

/** Options for `remoteSkill`. */
export interface RemoteSkillOptions {
  /**
   * The skill's name, checked against its frontmatter when fetched (a different name leaves the skill out). Agents name
   * it before it is fetched, so it must be known up front. Default: the folder in the URL (`…/<name>/SKILL.md`).
   */
  name?: string;
  /**
   * The SHA-256 of the `SKILL.md`, `sha256-<base64>` (as in Subresource Integrity) or hex. A file that hashes
   * differently is left out. Default none: the skill is used, and the server logs once the digest to pin.
   */
  integrity?: string;
  /** Seconds between revalidations (in the background, never delaying a request). Default 3600; at least 60. */
  revalidate?: number;
  /** The `fetch` to use (a proxy, a test's stub). Default: the global `fetch`, read at each fetch. */
  fetch?: typeof fetch;
}

/** A skill the chat server fetches from a URL (`remoteSkill`). Pass it to `createWebMCPAgentServer({ skills })`. */
export interface RemoteSkill {
  readonly kind: "remote-skill";
  /** The `SKILL.md` URL (`https:`). */
  readonly url: string;
  /** The skill's name (declared or read from the URL). */
  readonly name: string;
  /** The pinned digest, as given. */
  readonly integrity?: string;
  /** Seconds between revalidations. */
  readonly revalidate: number;
  /** The `fetch` to use; the global one when absent. */
  readonly fetch?: typeof fetch;
}

/** Options for `remoteSkills`. */
export interface RemoteSkillsOptions {
  /**
   * Take only these skills from the index. Agents can then name them before the index is read; without `only`, a
   * name an agent uses that no source declares is checked (and logged) once the index has been read. Default: all.
   */
  only?: readonly string[];
  /** Seconds between revalidations of the index and of each skill. Default 3600; at least 60. */
  revalidate?: number;
  /** The `fetch` to use. Default: the global `fetch`, read at each fetch. */
  fetch?: typeof fetch;
}

/** A site's published skills (`remoteSkills`): its well-known index, read by the chat server. */
export interface RemoteSkillIndex {
  readonly kind: "remote-skills";
  /** The site's origin (`https://shop.example`). */
  readonly origin: string;
  /** The index URL: `<origin>/.well-known/agent-skills/index.json`. */
  readonly url: string;
  /** The names to take, when limited. */
  readonly only?: readonly string[];
  /** Seconds between revalidations. */
  readonly revalidate: number;
  /** The `fetch` to use; the global one when absent. */
  readonly fetch?: typeof fetch;
}

/** A parsed digest: the SHA-256 as lowercase hex. */
type Digest = { hex: string };

const HEX64 = /^[0-9a-f]{64}$/i;

/** `sha256-<base64>`, `sha256:<hex>` or 64 hex digits → the hex digest; undefined when it is none of them. */
export function parseDigest(value: string): Digest | undefined {
  const v = value.trim();
  if (HEX64.test(v)) return { hex: v.toLowerCase() };
  if (v.toLowerCase().startsWith("sha256:") && HEX64.test(v.slice(7))) return { hex: v.slice(7).toLowerCase() };
  if (v.toLowerCase().startsWith("sha256-")) {
    try {
      const bytes = Uint8Array.from(atob(v.slice(7)), (c) => c.charCodeAt(0));
      if (bytes.length === 32) return { hex: [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** The SHA-256 of `bytes`, as hex and as an SRI string. */
export async function sha256(bytes: Uint8Array): Promise<{ hex: string; sri: string }> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return {
    hex: [...digest].map((b) => b.toString(16).padStart(2, "0")).join(""),
    sri: `sha256-${btoa(String.fromCharCode(...digest))}`,
  };
}

function checkRevalidate(value: number | undefined, label: string): number {
  if (value === undefined) return DEFAULT_REVALIDATE_S;
  if (typeof value !== "number" || !Number.isFinite(value) || value < MIN_REVALIDATE_S) {
    throw new TypeError(`${label}: revalidate is in seconds and at least ${MIN_REVALIDATE_S}, got ${JSON.stringify(value)}.`);
  }
  return value;
}

function httpsUrl(value: string | URL, label: string): URL {
  let url: URL;
  try {
    url = new URL(String(value));
  } catch {
    throw new TypeError(`${label}: ${JSON.stringify(String(value))} is not a URL.`);
  }
  if (url.protocol !== "https:") throw new TypeError(`${label}: only https URLs are fetched, got ${url.protocol}//.`);
  if (url.username || url.password) throw new TypeError(`${label}: a URL with credentials is refused.`);
  return url;
}

/**
 * A skill the chat server fetches from `url` (a `SKILL.md` over `https`), on first use, then keeps in memory and
 * revalidates in the background. Pin it with `integrity`: a changed file is then refused rather than used. Throws a
 * `TypeError` for a URL that is not `https`, a name that is missing or malformed, or a malformed `integrity`.
 *
 * @example
 * remoteSkill("https://skills.example.com/returns-policy/SKILL.md", { integrity: "sha256-…" });
 */
export function remoteSkill(url: string | URL, options: RemoteSkillOptions = {}): RemoteSkill {
  const label = `remoteSkill(${JSON.stringify(String(url))})`;
  const parsed = httpsUrl(url, label);
  const segments = parsed.pathname.split("/").filter(Boolean);
  const fromUrl = segments.at(-1) === "SKILL.md" ? segments.at(-2) : undefined;
  const name = options.name ?? (fromUrl ? decodeURIComponent(fromUrl) : undefined);
  if (!name) throw new TypeError(`${label}: pass { name }: the URL does not end in /<name>/SKILL.md.`);
  checkName(name, label);
  if (options.integrity !== undefined && !parseDigest(options.integrity)) {
    throw new TypeError(`${label}: integrity must be "sha256-<base64>" or a SHA-256 in hex, got ${JSON.stringify(options.integrity)}.`);
  }
  return Object.freeze({
    kind: "remote-skill",
    url: parsed.href,
    name,
    ...(options.integrity !== undefined && { integrity: options.integrity }),
    revalidate: checkRevalidate(options.revalidate, label),
    ...(options.fetch && { fetch: options.fetch }),
  });
}

/**
 * The skills a site publishes at `<origin>/.well-known/agent-skills/index.json`, read by the chat server: each listed
 * `SKILL.md` is fetched and checked against the digest the index gives (a mismatch leaves that skill out). Archive
 * entries are skipped: only single-file skills are read. Throws a `TypeError` for an origin that is not `https`.
 *
 * @example
 * createWebMCPAgentServer({ agents, skills: [remoteSkills("https://docs.example.com", { only: ["returns-policy"] })] });
 */
export function remoteSkills(origin: string | URL, options: RemoteSkillsOptions = {}): RemoteSkillIndex {
  const label = `remoteSkills(${JSON.stringify(String(origin))})`;
  const parsed = httpsUrl(origin, label);
  for (const name of options.only ?? []) checkName(name, label);
  return Object.freeze({
    kind: "remote-skills",
    origin: parsed.origin,
    url: new URL(SKILL_INDEX_PATH, parsed.origin).href,
    ...(options.only && { only: Object.freeze([...options.only]) }),
    revalidate: checkRevalidate(options.revalidate, label),
    ...(options.fetch && { fetch: options.fetch }),
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The per-handler cache
// ---------------------------------------------------------------------------------------------------------------------

/** A skill as the registry holds it: from memory or from a URL (no files). */
export interface ResolvedSkill {
  name: string;
  description: string;
  content: string;
  /** Reference files by path; `undefined` for a remote skill (it has none). */
  files?: Readonly<Record<string, string>>;
  /** The `SKILL.md` path, the definition, or the URL. */
  source: string;
}

/** How the cache logs: the handler's logger (prefixed, redacted). */
export type SkillLog = (level: "warn" | "error", line: string) => void;

/** Hands background work to the host (`waitUntil`) or lets it run. */
export type Schedule = (work: Promise<unknown>) => void;

/** Why a fetch was refused: the words after "left out:". */
class SkillFetchError extends Error {}

interface Fetched {
  bytes: Uint8Array;
  etag?: string;
  lastModified?: string;
}

async function readCapped(res: Response, limit: number): Promise<Uint8Array> {
  if (Number(res.headers.get("content-length") ?? 0) > limit) {
    await res.body?.cancel().catch(() => {});
    throw new SkillFetchError(`it is larger than ${limit / 1024} KB`);
  }
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new SkillFetchError(`it is larger than ${limit / 1024} KB`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return bytes;
}

/**
 * GET `url`, following redirects only within its origin. `undefined` for a 304 (the copy is still current). Throws a
 * `SkillFetchError` with the reason.
 */
async function fetchSameOrigin(
  url: string,
  fetchImpl: typeof fetch | undefined,
  headers: Record<string, string>,
): Promise<Fetched | undefined> {
  const doFetch = fetchImpl ?? globalThis.fetch;
  const origin = new URL(url).origin;
  const signal = AbortSignal.timeout(REMOTE_TIMEOUT_MS);
  let current = url;
  try {
    for (let hop = 0; ; hop++) {
      const res = await doFetch(current, { headers, redirect: "manual", signal });
      if (res.status === 304) return undefined;
      if (res.type === "opaqueredirect") throw new SkillFetchError("it redirected, and the target could not be checked");
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const location = res.headers.get("location");
        if (!location) throw new SkillFetchError(`it answered ${res.status} without a Location`);
        const next = new URL(location, current);
        if (next.origin !== origin) throw new SkillFetchError(`it redirected to another origin (${next.origin})`);
        if (hop >= MAX_REDIRECTS) throw new SkillFetchError(`it redirected more than ${MAX_REDIRECTS} times`);
        current = next.href;
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new SkillFetchError(`it answered HTTP ${res.status}`);
      }
      const bytes = await readCapped(res, MAX_REMOTE_BYTES);
      return {
        bytes,
        ...(res.headers.get("etag") && { etag: res.headers.get("etag")! }),
        ...(res.headers.get("last-modified") && { lastModified: res.headers.get("last-modified")! }),
      };
    }
  } catch (err) {
    if (err instanceof SkillFetchError) throw err;
    if (signal.aborted) throw new SkillFetchError(`it took longer than ${REMOTE_TIMEOUT_MS / 1000} s`);
    throw new SkillFetchError(`the fetch failed (${(err as Error)?.message ?? String(err)})`);
  }
}

/** Unpinned skills already reported, per process: the log says it once per URL. */
const reportedUnpinned = new Set<string>();

/** One remote `SKILL.md` in one handler: its last good copy, its validators and its fetch state. */
export class RemoteEntry {
  /** The last good copy; undefined until a fetch succeeds. */
  skill?: ResolvedSkill;
  /** When the last fetch attempt with a copy in hand ended (success or not): the next revalidation counts from it. */
  private fetchedAt = 0;
  /** When the copy in use was fetched (or last confirmed by a 304). */
  private copiedAt = 0;
  private etag?: string;
  private lastModified?: string;
  /** The first fetch: requests wait on it (single flight). */
  private first?: Promise<void>;
  /** A background fetch (a retry or a revalidation) in flight. */
  private background?: Promise<void>;
  private retryAt = 0;
  private lastFailure?: string;
  private readonly digest?: Digest;

  constructor(
    readonly url: string,
    readonly name: string,
    readonly integrity: string | undefined,
    private readonly revalidateMs: number,
    private readonly fetchImpl: typeof fetch | undefined,
    private readonly log: SkillLog,
    /** Index entries say where the digest came from in the log. */
    private readonly pinnedBy = "integrity",
  ) {
    this.digest = integrity === undefined ? undefined : parseDigest(integrity);
  }

  /**
   * Called by each request: start the first fetch (and return it, to be awaited), or schedule a retry / a
   * revalidation in the background when due. Returns a promise only while the first fetch runs.
   */
  touch(now: number, schedule: Schedule): Promise<void> | undefined {
    if (!this.first) {
      this.first = this.load(now);
      return this.first;
    }
    if (this.background) return undefined;
    // the first fetch still running: wait with it (one fetch for every waiting request)
    if (!this.skill && this.retryAt === 0) return this.first;
    const due = this.skill ? now - this.fetchedAt >= this.revalidateMs : now >= this.retryAt;
    if (!due) return undefined;
    const work = this.load(now).finally(() => {
      this.background = undefined;
    });
    this.background = work;
    schedule(work);
    return undefined;
  }

  private async load(now: number): Promise<void> {
    const revalidating = Boolean(this.skill);
    try {
      const headers: Record<string, string> = { accept: "text/markdown, text/plain;q=0.9, */*;q=0.1" };
      if (revalidating && this.etag) headers["if-none-match"] = this.etag;
      if (revalidating && this.lastModified) headers["if-modified-since"] = this.lastModified;
      const fetched = await fetchSameOrigin(this.url, this.fetchImpl, headers);
      if (!fetched) {
        if (!this.skill) throw new SkillFetchError("it answered 304 to a first fetch");
        this.fetchedAt = this.copiedAt = Date.now();
        return;
      }
      const hash = await sha256(fetched.bytes);
      if (this.digest && hash.hex !== this.digest.hex) {
        throw new SkillFetchError(`its SHA-256 is ${hash.sri}, not the pinned ${this.integrity} (${this.pinnedBy})`);
      }
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(fetched.bytes);
      } catch {
        throw new SkillFetchError("it is not UTF-8 text");
      }
      let parsed: ReturnType<typeof parseSkillMarkdown>;
      try {
        parsed = parseSkillMarkdown(text, this.url);
      } catch (err) {
        throw new SkillFetchError((err as Error).message.replace(/^Skill \S+: /, ""));
      }
      if (parsed.name !== this.name) throw new SkillFetchError(`its name is "${parsed.name}", not "${this.name}"`);
      this.skill = { name: parsed.name, description: parsed.description, content: parsed.content, source: this.url };
      this.fetchedAt = this.copiedAt = Date.now();
      this.etag = fetched.etag;
      this.lastModified = fetched.lastModified;
      this.retryAt = 0;
      this.lastFailure = undefined;
      if (!this.digest && !reportedUnpinned.has(this.url)) {
        reportedUnpinned.add(this.url);
        this.log(
          "warn",
          `Remote skill ${this.url} is not pinned: its text can change without a deploy. Pin it: remoteSkill(${JSON.stringify(this.url)}, { integrity: "${hash.sri}" }).`,
        );
      }
    } catch (err) {
      const reason = err instanceof SkillFetchError ? err.message : `it failed (${(err as Error)?.message ?? String(err)})`;
      if (this.skill) {
        // the last good copy stays; the next try waits a whole revalidation interval (R-SKILL-8), like a success
        this.fetchedAt = Date.now();
        this.log(
          "warn",
          `Remote skill ${this.url} could not be revalidated: ${reason}. The copy fetched ${new Date(this.copiedAt).toISOString()} stays in use.`,
        );
      } else {
        this.retryAt = Math.max(now, Date.now()) + RETRY_MS;
        // one line per new reason: a skill down for an hour does not log every minute
        if (this.lastFailure !== reason)
          this.log("error", `Remote skill ${this.url} left out: ${reason}. Retrying in ${RETRY_MS / 1000} s.`);
        this.lastFailure = reason;
      }
    }
  }
}

/** What an index may add when it loads: see `RemoteIndexEntry`'s `room`. */
export interface IndexRoom {
  capacity: number;
  taken: ReadonlySet<string>;
}

/** One entry of a skill index. */
interface IndexEntry {
  name: string;
  url: string;
  digest: string;
}

/** A site's skill index in one handler: its entries (each a `RemoteEntry` pinned by the index's digest). */
export class RemoteIndexEntry {
  entries: RemoteEntry[] = [];
  private fetchedAt = 0;
  private etag?: string;
  private lastModified?: string;
  private first?: Promise<void>;
  private background?: Promise<void>;
  private retryAt = 0;
  private readonly reported = new Set<string>();
  private readonly revalidateMs: number;

  constructor(
    readonly source: RemoteSkillIndex,
    /**
     * Asked on each load: how many skills this index may hold (the handler's cap minus every other source, earlier
     * indexes included) and the names other sources hold, which the index never replaces.
     */
    private readonly room: () => IndexRoom,
    private readonly log: SkillLog,
  ) {
    this.revalidateMs = source.revalidate * 1000;
  }

  /** Like `RemoteEntry.touch`, for the index; its skills are touched by the registry. */
  touch(now: number, schedule: Schedule): Promise<void> | undefined {
    if (!this.first) {
      this.first = this.load(now, schedule);
      return this.first;
    }
    if (this.background) return undefined;
    if (this.fetchedAt === 0 && this.retryAt === 0) return this.first;
    const due = this.fetchedAt ? now - this.fetchedAt >= this.revalidateMs : now >= this.retryAt;
    if (!due) return undefined;
    const work = this.load(now, schedule).finally(() => {
      this.background = undefined;
    });
    this.background = work;
    schedule(work);
    return undefined;
  }

  private once(key: string, level: "warn" | "error", line: string): void {
    if (this.reported.has(key)) return;
    this.reported.add(key);
    this.log(level, line);
  }

  private async load(now: number, schedule: Schedule): Promise<void> {
    const url = this.source.url;
    try {
      const headers: Record<string, string> = { accept: "application/json" };
      if (this.fetchedAt && this.etag) headers["if-none-match"] = this.etag;
      if (this.fetchedAt && this.lastModified) headers["if-modified-since"] = this.lastModified;
      const fetched = await fetchSameOrigin(url, this.source.fetch, headers);
      if (!fetched) {
        if (!this.fetchedAt) throw new SkillFetchError("it answered 304 to a first fetch");
        this.fetchedAt = Date.now();
        return;
      }
      let data: unknown;
      try {
        data = JSON.parse(new TextDecoder().decode(fetched.bytes));
      } catch {
        throw new SkillFetchError("it is not JSON");
      }
      const list = (data as { skills?: unknown } | null)?.skills;
      if (!Array.isArray(list)) throw new SkillFetchError('it has no "skills" list');
      const wanted = this.source.only ? new Set(this.source.only) : undefined;
      const { capacity, taken } = this.room();
      const accepted: IndexEntry[] = [];
      for (const raw of list) {
        const item = (raw ?? {}) as Record<string, unknown>;
        const name = typeof item.name === "string" ? item.name : "";
        if (!SKILL_NAME.test(name)) {
          this.once(`name:${name}`, "warn", `Skill index ${url} lists an entry with the invalid name ${JSON.stringify(name)}: skipped.`);
          continue;
        }
        if (wanted && !wanted.has(name)) continue;
        const target = typeof item.url === "string" ? item.url : "";
        const type = typeof item.type === "string" ? item.type : "skill-md";
        if (type === "archive" || /\.(zip|tar|tgz|tar\.gz)$/i.test(target)) {
          this.once(
            `archive:${name}`,
            "warn",
            `Skill index ${url} lists "${name}" as an archive: skipped (only single-file skills are read).`,
          );
          continue;
        }
        if (type !== "skill-md") {
          this.once(`type:${name}`, "warn", `Skill index ${url} lists "${name}" with the unknown type ${JSON.stringify(type)}: skipped.`);
          continue;
        }
        let href: URL;
        try {
          href = new URL(target, url);
        } catch {
          this.once(`url:${name}`, "warn", `Skill index ${url} lists "${name}" with an invalid url: skipped.`);
          continue;
        }
        if (href.origin !== this.source.origin) {
          this.once(`origin:${name}`, "warn", `Skill index ${url} lists "${name}" on another origin (${href.origin}): skipped.`);
          continue;
        }
        const digest = typeof item.digest === "string" ? item.digest : "";
        if (!parseDigest(digest)) {
          this.once(`digest:${name}`, "warn", `Skill index ${url} lists "${name}" without a valid sha256 digest: skipped.`);
          continue;
        }
        if (taken.has(name)) {
          this.once(`taken:${name}`, "warn", `Skill index ${url} lists "${name}", a name another skill source already has: skipped.`);
          continue;
        }
        if (accepted.some((e) => e.name === name)) continue;
        if (accepted.length >= Math.min(capacity, MAX_SKILLS)) {
          this.once(
            `cap:${name}`,
            "warn",
            `Skill index ${url} lists more skills than the handler holds (${MAX_SKILLS}): "${name}" and later ones skipped.`,
          );
          break;
        }
        accepted.push({ name, url: href.href, digest });
      }
      // keep an entry (and its cached copy) when the index still lists it unchanged
      const previous = new Map(this.entries.map((e) => [`${e.name}\n${e.url}\n${e.integrity}`, e]));
      this.entries = accepted.map(
        (e) =>
          previous.get(`${e.name}\n${e.url}\n${e.digest}`) ??
          new RemoteEntry(e.url, e.name, e.digest, this.revalidateMs, this.source.fetch, this.log, `the digest in ${url}`),
      );
      this.fetchedAt = Date.now();
      this.etag = fetched.etag;
      this.lastModified = fetched.lastModified;
      this.retryAt = 0;
      // new entries fetch now, within this load: the first request gets them, a revalidation fetches them in background
      await Promise.all(this.entries.map((e) => e.touch(Date.now(), schedule)));
    } catch (err) {
      const reason = err instanceof SkillFetchError ? err.message : `it failed (${(err as Error)?.message ?? String(err)})`;
      if (this.fetchedAt) {
        // the entries stay; the next try waits a whole revalidation interval (R-SKILL-8)
        this.fetchedAt = Date.now();
        this.log("warn", `Skill index ${url} could not be revalidated: ${reason}. Its skills stay as they were.`);
      } else {
        this.retryAt = Math.max(now, Date.now()) + RETRY_MS;
        this.log("error", `Skill index ${url} could not be read: ${reason}. Its skills are left out; retrying in ${RETRY_MS / 1000} s.`);
      }
    }
  }
}
