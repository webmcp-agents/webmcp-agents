import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatHandler } from "../src/server/handler";
import { remoteSkill, remoteSkills, RETRY_MS, SKILL_INDEX_PATH } from "../src/server/skills/remote";
import { defineSkill } from "../src/server/skills/skill";
import { chatRequest, mockModel, mockSkillOrigin, readChatStream, skillMarkdown, text } from "@webmcp-agents/testing/server";

let n = 0;
/** A path no other test used: the unpinned warning is said once per URL per process. */
const fresh = (name = "returns-policy") => `/t${++n}/${name}/SKILL.md`;
const BODY = "REMOTE-BODY-4e1f: returns within 30 days.";
const md = (name = "returns-policy", body = BODY) => skillMarkdown(name, "Returns and refunds.", body);

/** Send one request; resolve with what the model was told. */
async function ask(handler: (req: Request) => Promise<Response>, model: ReturnType<typeof mockModel>): Promise<string> {
  const before = model.calls.length;
  const res = await handler(chatRequest({ messages: ["hi"] }));
  expect(res.status).toBe(200);
  await readChatStream(res);
  return JSON.stringify(model.calls[before]!.prompt);
}

type Spy = { mock: { calls: unknown[][] } };
let warn: Spy;
let error: Spy;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const logged = (spy: Spy): string[] => spy.mock.calls.map((c) => String(c[0]));

describe("remoteSkill: fetched by the server, not per request (R-SKILL-8)", () => {
  it("fetches once on first use, lists the skill, and makes no other fetch across 100 requests", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({
      model,
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, integrity: await origin.integrity(md()) })],
    });
    const [first, second] = await Promise.all([ask(handler, model), ask(handler, model)]); // single flight
    expect(first).toContain("- returns-policy: Returns and refunds.");
    expect(second).toContain("- returns-policy: ");
    for (let i = 0; i < 98; i++) await ask(handler, model);
    expect(origin.requests).toHaveLength(1);
    expect(origin.requests[0]!.redirect).toBe("manual");
  });

  it("revalidates after the interval in the background, with the origin's validators, serving the copy in memory", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    const pending: Promise<unknown>[] = [];
    const handler = createChatHandler({
      model,
      waitUntil: (p) => pending.push(p),
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, revalidate: 120 })],
    });
    await ask(handler, model);
    const etag = (await origin.fetch(origin.url(path))).headers.get("etag");
    origin.requests.length = 0;
    vi.setSystemTime(Date.now() + 121_000);
    origin.set(path, "hang"); // the revalidation never answers: the request must not wait for it
    const prompt = await ask(handler, model);
    expect(prompt).toContain("- returns-policy: ");
    expect(pending).toHaveLength(1);
    expect(origin.requests).toHaveLength(1);
    expect(origin.requests[0]!.headers["if-none-match"]).toBe(etag);
    // the next request starts no second revalidation while one is in flight
    await ask(handler, model);
    expect(origin.requests).toHaveLength(1);
  });

  it("a 304 keeps the copy; a changed file replaces it", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    const pending: Promise<unknown>[] = [];
    const handler = createChatHandler({
      model,
      waitUntil: (p) => pending.push(p),
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, revalidate: 60 })],
    });
    await ask(handler, model);
    vi.setSystemTime(Date.now() + 61_000);
    await ask(handler, model);
    await Promise.all(pending);
    expect(origin.requests).toHaveLength(2);
    origin.set(path, skillMarkdown("returns-policy", "Returns, updated.", "NEW"));
    vi.setSystemTime(Date.now() + 61_000);
    await ask(handler, model);
    await Promise.all(pending);
    expect(await ask(handler, model)).toContain("- returns-policy: Returns, updated.");
  });
});

describe("a remote skill that cannot be trusted is left out (R-SKILL-9)", () => {
  it("an integrity mismatch: not listed, logged with the URL, no fetched text reaches the model", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md("returns-policy", "TAMPERED-TEXT-77") });
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({
      model,
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, integrity: await origin.integrity(md()) })],
    });
    const prompt = await ask(handler, model);
    expect(prompt).not.toContain("returns-policy");
    expect(prompt).not.toContain("TAMPERED-TEXT-77");
    expect(logged(error).some((l) => l.includes(origin.url(path)) && l.includes("not the pinned"))).toBe(true);
    expect(model.calls[0]!.tools).toEqual([]);
  });

  it("no integrity: used, and the server logs once that it is unpinned and the line to pin it", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    const sri = await origin.integrity(md());
    const handler = createChatHandler({ model, skills: [remoteSkill(origin.url(path), { fetch: origin.fetch })] });
    expect(await ask(handler, model)).toContain("- returns-policy: ");
    await ask(handler, model);
    const lines = logged(warn).filter((l) => l.includes("is not pinned"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(origin.url(path));
    expect(lines[0]).toContain(`integrity: "${sri}"`);
  });

  it("a hex digest pins too", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const sri = await origin.integrity(md());
    const hex = [...atob(sri.slice(7))].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({ model, skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, integrity: hex })] });
    expect(await ask(handler, model)).toContain("- returns-policy: ");
  });

  it("a redirect to another origin is abandoned; one within the origin is followed", async () => {
    const away = fresh();
    const within = fresh();
    const target = fresh();
    const origin = mockSkillOrigin({
      [away]: { status: 302, headers: { location: "https://evil.test/returns-policy/SKILL.md" } },
      [within]: { status: 301, headers: { location: target } },
      [target]: md(),
    });
    const model = mockModel([text("ok")]);
    const left = createChatHandler({ model, skills: [remoteSkill(origin.url(away), { fetch: origin.fetch })] });
    expect(await ask(left, model)).not.toContain("returns-policy");
    expect(logged(error).some((l) => l.includes("redirected to another origin (https://evil.test)"))).toBe(true);
    expect(origin.requests.some((r) => r.url.startsWith("https://evil.test"))).toBe(false);
    const kept = createChatHandler({ model, skills: [remoteSkill(origin.url(within), { fetch: origin.fetch, name: "returns-policy" })] });
    expect(await ask(kept, model)).toContain("- returns-policy: ");
  });

  it("too large: left out and logged", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md("returns-policy", "x".repeat(70 * 1024)) });
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({ model, skills: [remoteSkill(origin.url(path), { fetch: origin.fetch })] });
    expect(await ask(handler, model)).not.toContain("returns-policy");
    expect(logged(error).some((l) => l.includes("larger than 64 KB"))).toBe(true);
  });

  it("a file whose name is not the declared one is left out", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md("sizing") });
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({ model, skills: [remoteSkill(origin.url(path), { fetch: origin.fetch })] });
    expect(await ask(handler, model)).not.toContain("sizing");
    expect(logged(error).some((l) => l.includes('its name is "sizing", not "returns-policy"'))).toBe(true);
  });

  it("the origin down after a good fetch: the earlier copy stays in use", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    const pending: Promise<unknown>[] = [];
    const handler = createChatHandler({
      model,
      waitUntil: (p) => pending.push(p),
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, revalidate: 60 })],
    });
    await ask(handler, model);
    origin.set(path, { status: 503 });
    vi.setSystemTime(Date.now() + 61_000);
    await ask(handler, model);
    await Promise.all(pending);
    expect(await ask(handler, model)).toContain("- returns-policy: ");
    expect(logged(warn).some((l) => l.includes("could not be revalidated") && l.includes("stays in use"))).toBe(true);
  });

  it("a failed revalidation waits a whole interval before the next try, not 60 s", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    const pending: Promise<unknown>[] = [];
    const handler = createChatHandler({
      model,
      waitUntil: (p) => pending.push(p),
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch, revalidate: 600 })],
    });
    await ask(handler, model);
    origin.set(path, { status: 503 });
    vi.setSystemTime(Date.now() + 601_000);
    await ask(handler, model); // the revalidation, in the background: it fails
    await Promise.all(pending);
    expect(origin.requests).toHaveLength(2);
    for (const step of [61_000, 61_000, 400_000]) {
      vi.setSystemTime(Date.now() + step); // 522 s after the failure in all
      await ask(handler, model);
      await Promise.all(pending);
    }
    expect(origin.requests).toHaveLength(2);
    expect(logged(warn).filter((l) => l.includes("could not be revalidated"))).toHaveLength(1);
    vi.setSystemTime(Date.now() + 80_000); // past 600 s
    await ask(handler, model);
    await Promise.all(pending);
    expect(origin.requests).toHaveLength(3);
    expect(await ask(handler, model)).toContain("- returns-policy: ");
  });

  it("the origin down on first use: left out, the request succeeds, a later request tries again after 60 s", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: "network-error" });
    const model = mockModel([text("ok")]);
    const pending: Promise<unknown>[] = [];
    const handler = createChatHandler({
      model,
      waitUntil: (p) => pending.push(p),
      skills: [remoteSkill(origin.url(path), { fetch: origin.fetch })],
    });
    expect(await ask(handler, model)).not.toContain("returns-policy");
    await ask(handler, model);
    expect(origin.requests).toHaveLength(1); // no retry before the delay
    origin.set(path, md());
    vi.setSystemTime(Date.now() + RETRY_MS + 1);
    await ask(handler, model); // starts the retry in the background
    await Promise.all(pending);
    expect(origin.requests).toHaveLength(2);
    expect(await ask(handler, model)).toContain("- returns-policy: ");
  });

  it("a remote skill has no files: read_skill_file is not offered for it", async () => {
    const path = fresh();
    const origin = mockSkillOrigin({ [path]: md() });
    const model = mockModel([text("ok")]);
    await ask(createChatHandler({ model, skills: [remoteSkill(origin.url(path), { fetch: origin.fetch })] }), model);
    expect(model.calls[0]!.tools.map((t) => t.name)).toEqual(["load_skill"]);
  });
});

describe("remoteSkills: a site's published index (R-SKILL-10)", () => {
  const index = (skills: unknown[]) => JSON.stringify({ $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json", skills });
  const hexOf = async (origin: ReturnType<typeof mockSkillOrigin>, body: string) =>
    [...atob((await origin.integrity(body)).slice(7))].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");

  it("registers the skills it lists, each verified against its digest", async () => {
    const origin = mockSkillOrigin({}, { origin: "https://docs-a.test" });
    const a = md("returns-policy");
    const b = skillMarkdown("sizing", "Sizing charts.", "SIZES");
    origin.set("/.well-known/agent-skills/returns-policy/SKILL.md", a);
    origin.set("/.well-known/agent-skills/sizing/SKILL.md", b);
    origin.set(
      SKILL_INDEX_PATH,
      index([
        {
          name: "returns-policy",
          type: "skill-md",
          url: "/.well-known/agent-skills/returns-policy/SKILL.md",
          digest: `sha256:${await hexOf(origin, a)}`,
        },
        { name: "sizing", type: "skill-md", url: "sizing/SKILL.md", digest: `sha256:${await hexOf(origin, b)}` },
      ]),
    );
    const model = mockModel([text("ok")]);
    const prompt = await ask(createChatHandler({ model, skills: [remoteSkills(origin.origin, { fetch: origin.fetch })] }), model);
    expect(prompt).toContain("- returns-policy: ");
    expect(prompt).toContain("- sizing: ");
    expect(origin.requests.map((r) => new URL(r.url).pathname)).toEqual([
      SKILL_INDEX_PATH,
      "/.well-known/agent-skills/returns-policy/SKILL.md",
      "/.well-known/agent-skills/sizing/SKILL.md",
    ]);
  });

  it("leaves out a skill whose file does not match its digest, and uses the other", async () => {
    const origin = mockSkillOrigin({}, { origin: "https://docs-b.test" });
    const a = md("returns-policy");
    origin.set("/s/returns-policy/SKILL.md", a);
    origin.set("/s/sizing/SKILL.md", skillMarkdown("sizing", "Sizing.", "CHANGED-SIZES"));
    origin.set(
      SKILL_INDEX_PATH,
      index([
        { name: "returns-policy", url: "/s/returns-policy/SKILL.md", digest: `sha256:${await hexOf(origin, a)}` },
        { name: "sizing", url: "/s/sizing/SKILL.md", digest: `sha256:${"0".repeat(64)}` },
      ]),
    );
    const model = mockModel([text("ok")]);
    const prompt = await ask(createChatHandler({ model, skills: [remoteSkills(origin.origin, { fetch: origin.fetch })] }), model);
    expect(prompt).toContain("- returns-policy: ");
    expect(prompt).not.toContain("sizing");
    expect(logged(error).some((l) => l.includes("/s/sizing/SKILL.md") && l.includes("not the pinned"))).toBe(true);
  });

  it("holds 32 skills per handler, all indexes together: the first index fills, the second gets what is left", async () => {
    const sites = [mockSkillOrigin({}, { origin: "https://many-a.test" }), mockSkillOrigin({}, { origin: "https://many-b.test" })];
    for (const [k, origin] of sites.entries()) {
      const entries = [];
      for (let i = 0; i < 32; i++) {
        const name = `site${k}-skill${i}`;
        const body = skillMarkdown(name, `Skill ${i}.`, `BODY ${i}`);
        origin.set(`/s/${name}/SKILL.md`, body);
        entries.push({ name, url: `/s/${name}/SKILL.md`, digest: `sha256:${await hexOf(origin, body)}` });
      }
      origin.set(SKILL_INDEX_PATH, index(entries));
    }
    const local = defineSkill({ name: "local-one", description: "Local.", content: "L" });
    const model = mockModel([text("ok")]);
    const handler = createChatHandler({
      model,
      skills: [local, ...sites.map((o) => remoteSkills(o.origin, { fetch: o.fetch }))],
    });
    const prompt = await ask(handler, model);
    const listed = prompt.match(/- (local-one|site\d-skill\d+): /g) ?? [];
    expect(listed).toHaveLength(32);
    expect(prompt).toContain("- local-one: ");
    expect(prompt).toContain("- site0-skill30: ");
    expect(prompt).not.toContain("- site0-skill31: ");
    expect(prompt).not.toContain("- site1-");
    // the second index fetched none of its skills: there was no room for them
    expect(sites[1]!.requests.map((r) => new URL(r.url).pathname)).toEqual([SKILL_INDEX_PATH]);
    expect(logged(warn).some((l) => l.includes("many-b.test") && l.includes("more skills than the handler holds"))).toBe(true);
  });

  it("an index that failed to revalidate keeps its skills and waits a whole interval", async () => {
    const origin = mockSkillOrigin({}, { origin: "https://docs-d.test" });
    const a = md("returns-policy");
    origin.set("/s/returns-policy/SKILL.md", a);
    origin.set(
      SKILL_INDEX_PATH,
      index([{ name: "returns-policy", url: "/s/returns-policy/SKILL.md", digest: `sha256:${await hexOf(origin, a)}` }]),
    );
    const model = mockModel([text("ok")]);
    const pending: Promise<unknown>[] = [];
    const handler = createChatHandler({
      model,
      waitUntil: (p) => pending.push(p),
      skills: [remoteSkills(origin.origin, { fetch: origin.fetch, revalidate: 600 })],
    });
    await ask(handler, model);
    origin.set(SKILL_INDEX_PATH, { status: 503 });
    vi.setSystemTime(Date.now() + 601_000);
    await ask(handler, model);
    await Promise.all(pending);
    const indexFetches = () => origin.requests.filter((r) => r.url.endsWith(SKILL_INDEX_PATH)).length;
    expect(indexFetches()).toBe(2);
    vi.setSystemTime(Date.now() + 120_000);
    expect(await ask(handler, model)).toContain("- returns-policy: ");
    await Promise.all(pending);
    expect(indexFetches()).toBe(2);
  });

  it("skips and logs an archive entry: only single-file skills are read", async () => {
    const origin = mockSkillOrigin({}, { origin: "https://docs-c.test" });
    const a = md("returns-policy");
    origin.set("/s/returns-policy/SKILL.md", a);
    origin.set(
      SKILL_INDEX_PATH,
      index([
        { name: "returns-policy", url: "/s/returns-policy/SKILL.md", digest: `sha256:${await hexOf(origin, a)}` },
        { name: "big-skill", type: "archive", url: "/s/big-skill.zip", digest: `sha256:${"1".repeat(64)}` },
      ]),
    );
    const model = mockModel([text("ok")]);
    const prompt = await ask(createChatHandler({ model, skills: [remoteSkills(origin.origin, { fetch: origin.fetch })] }), model);
    expect(prompt).toContain("- returns-policy: ");
    expect(prompt).not.toContain("big-skill");
    expect(logged(warn).some((l) => l.includes('"big-skill" as an archive: skipped'))).toBe(true);
    expect(origin.requests.some((r) => r.url.endsWith(".zip"))).toBe(false);
  });
});
