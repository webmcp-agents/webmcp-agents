/**
 * Agent skills in tests: steps that load a skill or read one of its files (the server answers them within the same
 * request), and a stubbed origin to serve remote skills from, with no network.
 *
 *   const model = mockModel([loadSkill("returns-policy"), text("Returns are free for 30 days.")]);
 *   const origin = mockSkillOrigin({ "/returns-policy/SKILL.md": skillMarkdown("returns-policy", "…", "…") });
 *   createWebMCPAgentServer({ models: { default: model }, skills: [remoteSkill(origin.url("/returns-policy/SKILL.md"), { fetch: origin.fetch })] });
 */
import { type Step, toolCall } from "@webmcp-agents/core/testing/internal";

/** A step that loads the skill `name` (`load_skill`): the server answers it and the model's next step follows. */
export const loadSkill = (name: string, options: { id?: string } = {}): Step => toolCall("load_skill", { name }, options);

/** A step that reads `path` of the skill `name` (`read_skill_file`), answered by the server. */
export const readSkillFile = (name: string, path: string, options: { id?: string } = {}): Step =>
  toolCall("read_skill_file", { name, path }, options);

/** A `SKILL.md`: frontmatter with `name` and `description`, then `content`. `extra` adds frontmatter lines (`allowed-tools: …`). */
export function skillMarkdown(name: string, description: string, content: string, extra: Record<string, string> = {}): string {
  const lines = [`name: ${name}`, `description: ${JSON.stringify(description)}`, ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`)];
  return `---\n${lines.join("\n")}\n---\n\n${content}\n`;
}

/** What a path of the stubbed origin answers: text (200), or a status with optional headers and body. */
export type SkillOriginAnswer =
  | string
  | { status: number; body?: string; headers?: Record<string, string> }
  /** The connection fails (`fetch` rejects). */
  | "network-error"
  /** The answer never comes (the server's 5 s timeout fires). */
  | "hang";

/** One request the stubbed origin received. */
export interface SkillOriginRequest {
  url: string;
  /** Request headers, lowercase (`if-none-match`, `if-modified-since`). */
  headers: Record<string, string>;
  /** `redirect` the server asked for (`manual`: it follows redirects itself). */
  redirect?: RequestRedirect;
}

/** A fake `https` origin serving skills, for `remoteSkill(url, { fetch })` / `remoteSkills(origin, { fetch })`. */
export interface MockSkillOrigin {
  /** The origin, `https://skills.test` by default. */
  readonly origin: string;
  /** Give it to `remoteSkill(…, { fetch })`. */
  readonly fetch: typeof fetch;
  /** Every request, in order: count fetches, read the validators sent. */
  readonly requests: SkillOriginRequest[];
  /** `origin + path`. */
  url(path: string): string;
  /** Change what `path` answers from now on. */
  set(path: string, answer: SkillOriginAnswer): void;
  /** The `sha256-<base64>` of `text`, to pin it with `integrity`. */
  integrity(text: string): Promise<string>;
}

/**
 * A stubbed origin for remote skills: each path answers its text with an `ETag` (and a `304` when the server sends that
 * ETag back), or the status, `network-error` or `hang` you set. Unknown paths answer 404. Every request is recorded.
 *
 * @example
 * const origin = mockSkillOrigin({ "/returns-policy/SKILL.md": skillMarkdown("returns-policy", "Returns.", "30 days.") });
 * const skill = remoteSkill(origin.url("/returns-policy/SKILL.md"), { fetch: origin.fetch });
 * // … 100 requests …
 * expect(origin.requests).toHaveLength(1);
 */
export function mockSkillOrigin(paths: Record<string, SkillOriginAnswer> = {}, options: { origin?: string } = {}): MockSkillOrigin {
  const origin = new URL(options.origin ?? "https://skills.test").origin;
  const answers = new Map(Object.entries(paths));
  const requests: SkillOriginRequest[] = [];
  const etagOf = (text: string): string => {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
    return `"${(h >>> 0).toString(16)}-${text.length}"`;
  };
  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const headers = Object.fromEntries(new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)));
    requests.push({ url: url.href, headers, ...(init?.redirect && { redirect: init.redirect }) });
    const answer = url.origin === origin ? answers.get(url.pathname) : undefined;
    if (answer === "network-error") throw new TypeError("fetch failed");
    if (answer === "hang") {
      return new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        signal?.addEventListener("abort", () => reject(signal.reason ?? new DOMException("Aborted", "AbortError")), { once: true });
      });
    }
    if (answer === undefined) return new Response("Not found", { status: 404 });
    if (typeof answer === "string") {
      const etag = etagOf(answer);
      if (headers["if-none-match"] === etag) return new Response(null, { status: 304, headers: { etag } });
      return new Response(answer, { status: 200, headers: { "content-type": "text/markdown; charset=utf-8", etag } });
    }
    return new Response(answer.body ?? null, { status: answer.status, headers: answer.headers });
  }) as typeof fetch;
  return {
    origin,
    fetch: fakeFetch,
    requests,
    url: (path) => new URL(path, origin).href,
    set(path, answer) {
      answers.set(path, answer);
    },
    async integrity(text) {
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
      return `sha256-${btoa(String.fromCharCode(...digest))}`;
    },
  };
}
