#!/usr/bin/env node
/**
 * Local npm releases with Changesets — no CI job publishes.
 *
 *   pnpm release [patch|minor|major]   version + gate + publish + push (the whole thing)
 *   pnpm release:version [bump]        bump versions + CHANGELOGs from the pending changesets, commit
 *   pnpm release:publish               gate, publish what is not on npm yet, tag, push (re-run it after a failed publish)
 *   pnpm release:push                  land the release commit on main and push its tags (re-run it after a failed push)
 *   pnpm release:snapshot [tag]        publish a throwaway prerelease (default tag `next`), leaves no commit
 *   pnpm release:status                what the pending changesets would release
 *
 * Auto version: with a bump argument and no changeset written by hand, a changeset is generated from the commit
 * subjects since the last release tag. The public packages are `fixed` (.changeset/config.json), so one bump moves
 * all of them to the same version.
 *
 * Publishing: each package is packed by pnpm (it rewrites `workspace:` versions) and published by npm. pnpm's own
 * publish turns npm's 2FA challenge into "E404 Not Found - PUT", with or without --otp; npm opens the browser
 * (`--auth-type=web`) or takes --otp. npm answers 202 and makes the version live a few minutes later.
 *
 * Pushing: the "Protect main" ruleset (since 2026-11-24) refuses direct pushes to main and requires a pull request
 * with 0 approvals. The script tries a direct push first (it works again if the ruleset gets a bypass), then pushes
 * `release/v<version>`, opens a PR and merges it with a merge commit (squash or rebase would leave the tagged commit
 * off main), and fast-forwards the local main. Needs `gh auth login`.
 *
 * Flags: --dry-run (change nothing, show the plan and the tarballs), --skip-checks (no biome/typecheck/test/build gate),
 * --no-push, --allow-branch (release from a branch other than main), --otp=<code> (npm 2FA; otherwise the browser),
 * --message="…" (the generated changeset's summary).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const BUMPS = ["patch", "minor", "major"];
const MAIN = "main";
/** Extra advice printed with any failure while the tree is half-way through a release. */
let onFail;

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const option = (name) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const positional = argv.filter((a) => !a.startsWith("--"));
const command = ["version", "publish", "push", "snapshot", "status", "all"].includes(positional[0]) ? positional.shift() : "all";
const bump = positional.find((a) => BUMPS.includes(a));
const dryRun = flag("dry-run");

const unknown = positional.filter((a) => !BUMPS.includes(a) && command !== "snapshot");
if (unknown.length) fail(`Unknown argument: ${unknown.join(" ")}. Use patch, minor or major.`);

// ---------- helpers ----------
function log(message) {
  console.log(`\n\x1b[1m▸ ${message}\x1b[0m`);
}
function fail(message) {
  console.error(`\n\x1b[31m✖ ${message}\x1b[0m`);
  if (onFail) console.error(`  ${onFail}`);
  process.exit(1);
}
/** Runs a command with inherited stdio; exits the script when it fails. */
function run(cmd, args, env = {}) {
  console.log(`  $ ${cmd} ${args.join(" ")}`);
  const result = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  if (result.status !== 0) fail(`${cmd} ${args.join(" ")} exited with ${result.status}`);
}
/** Like run, but a failure is only reported (`changeset status` exits 1 when changed packages have no changeset). */
function runSoft(cmd, args) {
  console.log(`  $ ${cmd} ${args.join(" ")}`);
  spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
}
/** Runs a command and returns its trimmed stdout, or undefined when it fails. */
function read(cmd, args) {
  try {
    return execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

/** Runs a command, its output captured: `{ ok, out }` (stdout + stderr). For steps whose failure has a fallback. */
function attempt(cmd, args) {
  console.log(`  $ ${cmd} ${args.join(" ")}`);
  const result = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8" });
  const out = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  if (out) console.log(out.replace(/^/gm, "    "));
  return { ok: result.status === 0, out };
}

/** The public packages, each with its folder, dependencies first (a package is published after the ones it needs). */
function publicPackages() {
  const pkgs = readdirSync(join(ROOT, "packages"))
    .map((dir) => ({ dir: join(ROOT, "packages", dir), file: join(ROOT, "packages", dir, "package.json") }))
    .filter(({ file }) => existsSync(file))
    .map(({ dir, file }) => ({ ...JSON.parse(readFileSync(file, "utf8")), dir }))
    .filter((pkg) => !pkg.private);
  const byName = new Map(pkgs.map((pkg) => [pkg.name, pkg]));
  const ordered = [];
  const seen = new Set();
  const visit = (pkg) => {
    if (seen.has(pkg)) return;
    seen.add(pkg);
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
      const inner = byName.get(dep);
      if (inner && inner !== pkg) visit(inner);
    }
    ordered.push(pkg);
  };
  for (const pkg of pkgs) visit(pkg);
  return ordered;
}

function releaseVersion() {
  return JSON.parse(readFileSync(join(ROOT, "packages/core/package.json"), "utf8")).version;
}

function pendingChangesets() {
  return readdirSync(join(ROOT, ".changeset")).filter((f) => f.endsWith(".md") && f !== "README.md");
}

/** @changesets/changelog-github looks up PRs and authors; it needs a token. `gh` has one when logged in. */
function changelogEnv() {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: a local script, not a Turbo task
  if (process.env.GITHUB_TOKEN) return {};
  const token = read("gh", ["auth", "token"]);
  if (!token) fail("The changelog needs a GitHub token: set GITHUB_TOKEN or run `gh auth login`.");
  return { GITHUB_TOKEN: token };
}

// ---------- preflight ----------
function preflight({ npm }) {
  log("Preflight");
  const branch = read("git", ["branch", "--show-current"]);
  if (branch !== MAIN && !flag("allow-branch")) {
    const message = `On "${branch}", releases go from "${MAIN}" (pass --allow-branch to override).`;
    if (dryRun) console.log(`  warning: ${message}`);
    else fail(message);
  }
  if (!dryRun && read("git", ["status", "--porcelain"])) {
    fail("The working tree has changes: commit or stash them first.");
  }
  if (!dryRun && !flag("no-push") && read("git", ["fetch", "--quiet", "origin", branch]) !== undefined) {
    const behind = read("git", ["rev-list", "--count", `HEAD..origin/${branch}`]);
    if (behind && behind !== "0") fail(`${behind} commit(s) behind origin/${branch}: pull first.`);
  }
  if (npm) {
    const user = read("npm", ["whoami"]);
    if (user) console.log(`  npm user: ${user}`);
    else if (dryRun) console.log("  npm: not logged in (fine for a dry run; run `npm login` before publishing)");
    else fail("Not logged in to npm: run `npm login`.");
  }
  console.log(`  branch: ${branch}, packages: ${publicPackages().length} public`);
}

// ---------- auto changeset ----------
/** Writes a changeset for the given bump; the summary is --message or the commit subjects since the last release. */
function writeAutoChangeset(level) {
  const lastTag = read("git", ["describe", "--tags", "--abbrev=0", "--match", "@webmcp-agents/core@*"]);
  const range = lastTag ? [`${lastTag}..HEAD`] : ["-n", "30"];
  const subjects = (read("git", ["log", "--no-merges", "--format=%s", ...range, "--", "packages"]) ?? "")
    .split("\n")
    .filter((s) => s && !s.startsWith("chore: version packages"));
  const summary = option("message") ?? (subjects.length ? subjects.map((s) => `- ${s}`).join("\n") : `A ${level} release.`);

  // fixed group: naming core bumps every public package
  const body = `---\n"@webmcp-agents/core": ${level}\n---\n\n${summary}\n`;
  const file = join(ROOT, ".changeset", `release-${Date.now()}.md`);
  if (dryRun) {
    console.log(`  would write .changeset/${file.split("/").pop()}:\n${body.replace(/^/gm, "    ")}`);
    return;
  }
  writeFileSync(file, body);
  console.log(`  wrote .changeset/${file.split("/").pop()} (${level}, since ${lastTag ?? "the last 30 commits"})`);
}

function ensureChangesets() {
  const pending = pendingChangesets();
  if (bump) {
    log(`Auto changeset: ${bump}`);
    writeAutoChangeset(bump);
  } else if (!pending.length) {
    fail("No pending changesets. Write one with `pnpm changeset`, or pass a bump: `pnpm release patch|minor|major`.");
  } else {
    console.log(`  ${pending.length} pending changeset(s)`);
  }
}

// ---------- steps ----------
function gate() {
  if (flag("skip-checks")) return console.log("\n  (gate skipped: --skip-checks)");
  log("Gate: biome, typecheck, tests, build, size, publint + attw");
  run("pnpm", ["exec", "biome", "ci", "."]);
  // Two runs on purpose: Turbo's default runs every package's tasks at once (~10), so seven Vitest browser
  // projects each start Chromium beside the builds, the machine swaps, and tests fail on timeouts, not bugs.
  // Builds and type-checks share two slots; the test suites go one package at a time.
  run("pnpm", ["turbo", "run", "typecheck", "build", "size", "check-exports", "--filter=./packages/*", "--concurrency=2"]);
  run("pnpm", ["turbo", "run", "test", "--filter=./packages/*", "--concurrency=1"]);
}

/** Bumps versions and writes the CHANGELOGs from the pending changesets (uncommitted). */
function bumpVersions() {
  log("Version packages");
  run("pnpm", ["changeset", "version"], changelogEnv());
  run("pnpm", ["install", "--lockfile-only", "--ignore-scripts"]);
  run("pnpm", ["exec", "biome", "format", "--write", ...readdirSync(join(ROOT, "packages")).map((d) => `packages/${d}/package.json`)]);
}

function commitVersions() {
  const next = releaseVersion();
  log(`Commit v${next}`);
  run("git", ["add", "-A"]);
  run("git", ["commit", "-m", `chore: version packages (v${next})`]);
}

function showPlan() {
  log("Plan (dry run)");
  runSoft("pnpm", ["changeset", "status", "--verbose"]);
}

/**
 * Packs each public package with pnpm and publishes the tarball with npm, dependencies first, skipping versions
 * already on npm. `distTag` is npm's dist-tag (`latest`, or a snapshot's).
 */
function npmPublish(distTag = "latest") {
  const dir = mkdtempSync(join(tmpdir(), "web-agents-release-"));
  const otp = option("otp");
  try {
    for (const pkg of publicPackages()) {
      if (read("npm", ["view", `${pkg.name}@${pkg.version}`, "version"])) {
        console.log(`  ${pkg.name}@${pkg.version} is already on npm: skipped`);
        continue;
      }
      run("pnpm", ["--dir", pkg.dir, "pack", "--pack-destination", dir]);
      const tarball = join(dir, `${pkg.name.replace(/^@/, "").replace("/", "-")}-${pkg.version}.tgz`);
      const auth = otp ? ["--otp", otp] : ["--auth-type=web"];
      // provenance needs a CI OIDC token; a laptop publish has none
      run("npm", ["publish", tarball, "--access", "public", "--tag", distTag, ...auth], { NPM_CONFIG_PROVENANCE: "false" });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** One annotated tag per public package, `<name>@<version>`, as Changesets names them; existing tags are kept. */
function tagRelease() {
  log("Tag");
  for (const pkg of publicPackages()) {
    const tag = `${pkg.name}@${pkg.version}`;
    if (read("git", ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}`])) console.log(`  ${tag} exists`);
    else run("git", ["tag", "-a", tag, "-m", tag]);
  }
}

/**
 * Pushes the release tags, then lands HEAD on main: directly when the branch rules allow it, else through
 * `release/v<version>` and a pull request this script merges (merge commit, so the tagged commit is on main).
 */
function land() {
  const version = releaseVersion();
  const tags = publicPackages().map((pkg) => `refs/tags/${pkg.name}@${pkg.version}`);
  log("Push the tags");
  run("git", ["push", "origin", ...tags]);

  log(`Land v${version} on ${MAIN}`);
  if (attempt("git", ["push", "origin", `HEAD:refs/heads/${MAIN}`]).ok) return;

  // "Protect main" requires a pull request (0 approvals): open one and merge it
  if (!read("gh", ["auth", "token"])) {
    fail(`${MAIN} needs a pull request and gh is not logged in: run \`gh auth login\`, then \`pnpm release:push\`.`);
  }
  const branch = `release/v${version}`;
  console.log(`  ${MAIN} takes pull requests only: landing it through ${branch}`);
  run("git", ["push", "--force-with-lease", "origin", `HEAD:refs/heads/${branch}`]);
  const existing = read("gh", ["pr", "view", branch, "--json", "url,state", "--jq", 'select(.state == "OPEN") | .url']);
  const url =
    existing ||
    read("gh", [
      "pr",
      "create",
      "--base",
      MAIN,
      "--head",
      branch,
      "--title",
      `chore: version packages (v${version})`,
      "--body",
      `Release v${version}: versions and CHANGELOGs, already published to npm and tagged. Opened and merged by \`scripts/release.mjs\` (${MAIN} takes pull requests only).`,
    ]);
  if (!url) fail(`Could not open a pull request for ${branch}: open it on GitHub and merge it with a merge commit.`);
  console.log(`  pull request: ${url}`);
  if (!attempt("gh", ["pr", "merge", url, "--merge", "--delete-branch"]).ok) {
    fail(`Could not merge ${url} (a check or review it waits for?): merge it with a merge commit, then \`git pull\`.`);
  }
  run("git", ["pull", "--ff-only", "origin", MAIN]);
}

/** Publishes every public package whose version is not on npm yet, tags the release, and lands it on main. */
function publishPackages() {
  if (dryRun) {
    log("Publish (dry run): the tarballs, at today's versions (a dry run does not apply the bump above)");
    for (const pkg of publicPackages()) {
      const published = read("npm", ["view", `${pkg.name}@${pkg.version}`, "version"]);
      console.log(`  ${pkg.name}@${pkg.version} ${published ? "(already on npm, would be skipped)" : "(new)"}`);
    }
    run("pnpm", ["--filter", "./packages/*", "publish", "--dry-run", "--no-git-checks"]);
    return;
  }

  log("Publish to npm");
  npmPublish();
  tagRelease();

  if (flag("no-push")) console.log("\n  Not pushed (--no-push): run `pnpm release:push` when ready.");
  else land();
}

/** `pnpm release:push`: lands a published, tagged release on main (after a push or merge that failed). */
function push() {
  preflight({ npm: false });
  if (dryRun) {
    log("Push (dry run)");
    console.log(`  would push the v${releaseVersion()} tags, then land HEAD on ${MAIN} (directly, else release/v${releaseVersion()} + PR)`);
    return;
  }
  tagRelease();
  land();
}

/** `pnpm release:version`: bump + commit, no gate, no publish. */
function version() {
  preflight({ npm: false });
  ensureChangesets();
  if (dryRun) return showPlan();
  bumpVersions();
  commitVersions();
}

/** `pnpm release:publish`: what `release:version` committed (or a publish that failed half-way). */
function publish() {
  preflight({ npm: true });
  if (pendingChangesets().length && !dryRun) {
    fail("Changesets are still pending: run `pnpm release:version` first (or `pnpm release`).");
  }
  gate();
  publishPackages();
}

/** `pnpm release`: bump, gate the bumped tree, and only then commit and publish. */
function release() {
  preflight({ npm: true });
  ensureChangesets();
  if (dryRun) {
    showPlan();
    gate();
    return publishPackages();
  }
  bumpVersions();
  onFail = "The version bump is not committed. Undo it with `git restore --staged --worktree . && git clean -fd .changeset`.";
  gate();
  onFail = undefined;
  commitVersions();
  publishPackages();
}

function snapshot() {
  const tag = positional.find((a) => !BUMPS.includes(a)) ?? "next";
  if (tag === "latest") fail("A snapshot never goes to the `latest` tag.");
  preflight({ npm: true });
  if (!pendingChangesets().length && !bump) {
    log("Auto changeset: patch (snapshot)");
    writeAutoChangeset("patch");
  } else ensureChangesets();

  if (dryRun) {
    log(`Plan (dry run): snapshot to the "${tag}" tag`);
    runSoft("pnpm", ["changeset", "status", "--verbose"]);
    return;
  }

  try {
    log(`Snapshot versions (${tag})`);
    run("pnpm", ["changeset", "version", "--snapshot", tag], changelogEnv());
    gate();
    log(`Publish to npm under "${tag}"`);
    npmPublish(tag);
  } finally {
    // the tree was clean before: put it back (versions, CHANGELOGs, consumed and generated changesets)
    log("Restore the working tree");
    run("git", ["restore", "--staged", "--worktree", "--", "."]);
    run("git", ["clean", "-fdq", "--", ".changeset"]);
  }
}

// ---------- main ----------
if (dryRun) console.log("\x1b[33mDry run: nothing is written, committed, published or pushed.\x1b[0m");

switch (command) {
  case "status":
    runSoft("pnpm", ["changeset", "status", "--verbose"]);
    break;
  case "version":
    version();
    break;
  case "publish":
    publish();
    break;
  case "push":
    push();
    break;
  case "snapshot":
    snapshot();
    break;
  default:
    release();
}

if (!dryRun && command !== "status") console.log("\n\x1b[32m✔ Done\x1b[0m");
