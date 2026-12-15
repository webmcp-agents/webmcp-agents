#!/usr/bin/env node
/**
 * The docs check: what `blume validate` cannot know about this site's conventions (docs/README.md, "How these docs
 * are written"). Run by the docs app's `test` script, so it is part of `pnpm check`.
 *
 *   1. A page written in <View> blocks has exactly the four framework views, in order.
 *   2. An installation page has the six step headings, in order, and its "Next" link carries its framework; neither it
 *      nor a file it includes mentions shadcn/ui or imports `@/components/ui/*` (installation is the framework only). A Build
 *      page has its parts: "A complete example" in views first, then "Try it", "Options you'll use most", and no "Next"
 *      card (Blume's pager links the next page; only the path's last page, which has none, ends with "## Next").
 *   3. A reference page on the template has the template's sections, in order (an allow-list names the pages not
 *      migrated yet; step C of the docs plan empties it).
 *   4. On a migrated page, a code block that shows a file carries its name, and a long one is an <include> of a
 *      compiled file under docs/_examples (an allow-list names guide pages not migrated yet; empty since step D).
 *   5. Retired teaching (toolname on a control, the provider's earlier props, ctx.context, agent.run, raw
 *      annotations) appears only where it is documented as the earlier form.
 *   6. Every property of an exported option type (read with the TypeScript compiler from packages/*\/src) has a row
 *      in its reference page's Options or Props table, for the pages on the template.
 *   7. docs/_examples: lines fit the page (72 columns), and a Next.js copy of a shared component is the shared file
 *      with `"use client"` on top.
 *   8. Every deprecation warning's anchor has its section on the migration page.
 *   9. Every anchor scripts/migration/map.json links has its section on the migration page.
 *  10. No page or example names a 0.8 package (`@webmcp-agents/react`, `chat`, `voice`, …) except the migration page.
 *  11. No <include> path holds `...`: the dev server's MDX step turns it into `…` before Blume reads the path, so an
 *      example of a catch-all route is named `catch-all` (`[...path].ts` stays the reader's name, in the meta title).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const docs = join(repo, "docs");
const examples = join(docs, "_examples");

// ---------- the conventions ----------

/** The view titles, in order: a saved choice only applies to a page whose views are titled exactly like this. */
const FRAMEWORKS = ["Vite", "Next.js", "TanStack Start", "Astro"];

/** The installation pages: route slug → the view title their "Next" link carries. */
const INSTALLATION = { vite: "Vite", nextjs: "Next.js", "tanstack-start": "TanStack Start", astro: "Astro" };
const INSTALL_STEPS = ["Create a project", "Install the packages", "Add the styles", "Add the provider", "Add your first tool", "Run it"];

/** The reference template: H2 sections in this order. Options for functions and hooks, Props for components, Input and Answer for the ready-made tools. */
const REFERENCE_SECTIONS = ["Import", "Example", "Options", "Props", "Input", "Answer", "Returns", "Notes", "See also"];
const REFERENCE_REQUIRED = ["Import", "Example", "See also"];
const REFERENCE_TABLE = ["Options", "Props", "Input"];

/** Reference pages not yet on the template. Empty since step C of .agents/plans/15-docs-framework-first.md: add a page here only while migrating a new one. */
const REFERENCE_NOT_MIGRATED = new Set([]);

/** Guide pages not yet rewritten in the new pattern. Empty since step D of .agents/plans/15-docs-framework-first.md: add a page here only while migrating a new one. */
const GUIDES_NOT_MIGRATED = new Set([]);

/** An inline fence in one of these languages with more lines than this must be an <include> of a compiled file. */
const CODE_LANGUAGES = new Set(["ts", "tsx", "js", "jsx", "mjs"]);
const EXCERPT_MAX_LINES = 12;
/** A fence in one of these languages that has an export or a directive, or is long, shows a file and needs its name (an import-only block is the Import section). */
const FILE_LANGUAGES = new Set([...CODE_LANGUAGES, "astro", "json", "css", "html"]);

/** The retired teaching, and where it may still appear (as the earlier form it is). */
const RETIRED = [
  { pattern: /toolname=/, what: "`toolname` on a control", allow: (line) => /<form[\s>]|form\[|\bform\b/i.test(line) },
  { pattern: /\bpathname=/, what: "the provider's `pathname` prop" },
  { pattern: /\bglobal=/, what: "the provider's `global` prop" },
  { pattern: /\broutes=/, what: "the provider's `routes` prop" },
  { pattern: /\bcontext=\{/, what: "the provider's `context` prop" },
  { pattern: /ctx\.context/, what: "`ctx.context`", allow: (line) => /^\|\s*`context`/.test(line) },
  { pattern: /agent\.run\(/, what: "`agent.run(`" },
  { pattern: /annotations:\s*\{/, what: "raw `annotations`" },
];
const RETIRED_ALLOWED_PAGES = new Set([
  "more/declarative-forms.mdx",
  "more/polyfill.mdx",
  "reference/client/react/jsx-attributes.md",
  "reference/client/react/use-tool-answer.md",
  "reference/react/use-enable-tools.md",
  "reference/react/use-enabled-tools.md",
  "reference/client/call-model-context-tool.md",
  "reference/core/polyfill/polyfill-model-context.md",
]);
/** A line that names the earlier form itself ("declarative", "earlier", "legacy") is about it, not teaching it. */
const RETIRED_SELF_DESCRIBING = /declarative|earlier|legacy|deprecated/i;

/**
 * Exported option types and the reference page whose Options or Props table must list every property. Checked for
 * the pages on the template; step C adds a row here for every page it migrates.
 */
const OPTION_TYPES = [
  { type: "WebToolConfig", file: "packages/core/src/web-tool.ts", page: "reference/core/define-web-tool.md" },
  { type: "ToModelContextToolOptions", file: "packages/core/src/web-tool.ts", page: "reference/core/to-model-context-tool.md" },
  { type: "RedactOptions", file: "packages/core/src/redact/redactor.ts", page: "reference/core/redact/create-redactor.md" },
  { type: "ToolCallView", file: "packages/client/src/chat/redact.ts", page: "reference/client/redact-tool-call.md" },
  { type: "WebAgentsOptions", file: "packages/core/src/web-agents.ts", page: "reference/core/create-web-agents.md" },
  { type: "AgentVisualsOptions", file: "packages/core/src/visuals.ts", page: "reference/core/install-agent-visuals.md" },
  { type: "ToolLocator", file: "packages/core/src/locate.ts", page: "reference/core/locate.md" },
  { type: "UseWebToolOptions", file: "packages/client/src/react/use-web-tool.ts", page: "reference/client/react/use-web-tool.md" },
  { type: "WebAgentsProviderProps", file: "packages/client/src/react/provider.tsx", page: "reference/client/react/web-agents-provider.md" },
  { type: "WebAgentConfig", file: "packages/core/src/agent/web-agent.ts", page: "reference/core/agent/define-web-agent.md" },
  { type: "WebAgentInvokeOptions", file: "packages/core/src/agent/web-agent.ts", page: "reference/core/agent/define-web-agent.md" },
  { type: "AgentChatProps", file: "packages/client/src/chat/components/AgentChat.tsx", page: "reference/client/chat/agent-chat.md" },
  { type: "DgaThemeOptions", file: "packages/client/src/chat/themes/dga.ts", page: "reference/client/chat/dga.md" },
  { type: "TextSelectionOptions", file: "packages/client/src/chat/selection/types.ts", page: "reference/client/chat/agent-chat.md" },
  { type: "ChatComponentConfig", file: "packages/client/src/chat/ui/types.ts", page: "reference/client/ui/define-chat-component.md" },
  {
    type: "AgentServerOptions",
    file: "packages/server/src/agent-server.ts",
    page: "reference/server/create-web-mcp-agent-server.md",
  },
  {
    type: "AgentServerVoiceOptions",
    file: "packages/server/src/agent-server.ts",
    page: "reference/server/create-web-mcp-agent-server.md",
  },
  {
    type: "AgentServerSessionOptions",
    file: "packages/server/src/challenge.ts",
    page: "reference/server/create-web-mcp-agent-server.md",
  },
  { type: "AgentServerLimits", file: "packages/server/src/limits.ts", page: "reference/server/create-web-mcp-agent-server.md" },
  { type: "LimitStore", file: "packages/server/src/limits.ts", page: "reference/server/limit-store.md" },
  { type: "ServerToolConfig", file: "packages/server/src/server-tools.ts", page: "reference/server/define-server-tool.md" },
  { type: "ServerToolContext", file: "packages/server/src/server-tools.ts", page: "reference/server/define-server-tool.md" },
  { type: "WebMCPAgentsOptions", file: "packages/server/src/vite/index.ts", page: "reference/server/web-mcp-agents.md" },
  { type: "UseWebAgentOptions", file: "packages/client/src/chat/session/use-web-agent.ts", page: "reference/client/chat/use-web-agent.md" },
  { type: "LocalLLMOptions", file: "packages/client/src/local/index.ts", page: "reference/client/local/create-local-llm.md" },
  { type: "OpenMicrophoneOptions", file: "packages/client/src/voice/audio/capture.ts", page: "reference/client/voice/open-microphone.md" },
  { type: "PlaybackOptions", file: "packages/client/src/voice/audio/playback.ts", page: "reference/client/voice/create-playback.md" },
  { type: "VoiceDetectorOptions", file: "packages/client/src/voice/vad/detector.ts", page: "reference/client/voice/voice-detector.md" },
  {
    type: "LocalTranscriberOptions",
    file: "packages/client/src/voice/local/transcriber/transcriber.ts",
    page: "reference/client/voice/create-local-transcriber.md",
  },
  {
    type: "BrowserTranscriberOptions",
    file: "packages/client/src/voice/browser/transcriber.ts",
    page: "reference/client/voice/create-browser-transcriber.md",
  },
  {
    type: "ServerTranscriberOptions",
    file: "packages/client/src/voice/server/transcriber/transcriber.ts",
    page: "reference/client/voice/create-server-transcriber.md",
  },
  {
    type: "LocalSpeakerOptions",
    file: "packages/client/src/voice/local/speaker/local-speaker.ts",
    page: "reference/client/voice/create-local-speaker.md",
  },
  {
    type: "ServerSpeakerOptions",
    file: "packages/client/src/voice/server/speaker/server-speaker.ts",
    page: "reference/client/voice/create-server-speaker.md",
  },
  {
    type: "CascadeVoiceOptions",
    file: "packages/client/src/voice/cascade/cascade.ts",
    page: "reference/client/voice/create-cascade-voice.md",
  },
  { type: "GetTimeOptions", file: "packages/client/src/tools/get-time.ts", page: "reference/client/tools/get-time.md" },
  { type: "GetLocationOptions", file: "packages/client/src/tools/get-location.ts", page: "reference/client/tools/get-location.md" },
  { type: "GetPageOptions", file: "packages/client/src/tools/get-page.ts", page: "reference/client/tools/get-page.md" },
  { type: "GoToOptions", file: "packages/client/src/tools/go-to.ts", page: "reference/client/tools/go-to.md" },
  { type: "GoBackOptions", file: "packages/client/src/tools/go-back.ts", page: "reference/client/tools/go-back.md" },
  { type: "ScrollToOptions", file: "packages/client/src/tools/scroll-to.ts", page: "reference/client/tools/scroll-to.md" },
  { type: "SetThemeOptions", file: "packages/client/src/tools/set-theme.ts", page: "reference/client/tools/set-theme.md" },
  { type: "ToolRegistryOptions", file: "packages/core/src/registry.ts", page: "reference/core/create-tool-registry.md" },
  { type: "DeferReleaseOptions", file: "packages/core/src/deferred.ts", page: "reference/core/defer-release.md" },
  { type: "ExecuteToolOptions", file: "packages/core/src/execute.ts", page: "reference/core/execute-tool.md" },
  { type: "SpotlightOptions", file: "packages/core/src/cursor.ts", page: "reference/core/install-agent-visuals.md" },
  { type: "YieldOptions", file: "packages/core/src/user-yield.ts", page: "reference/core/install-agent-visuals.md" },
  {
    type: "DevtoolsStoreOptions",
    file: "packages/client/src/devtools/store.ts",
    page: "reference/client/devtools/create-devtools-store.md",
  },
  {
    type: "SchemaFormProps",
    file: "packages/client/src/devtools/schema-form/schema-form.tsx",
    page: "reference/client/devtools/schema-form.md",
  },
  { type: "CallToolOptions", file: "packages/client/src/chat/tools.ts", page: "reference/client/call-model-context-tool.md" },
  { type: "SkillDefinition", file: "packages/server/src/skills/skill.ts", page: "reference/server/define-skill.md" },
  { type: "SkillsFromOptions", file: "packages/server/src/skills/from-dir.ts", page: "reference/server/skills-from.md" },
  { type: "RemoteSkillsOptions", file: "packages/server/src/skills/remote.ts", page: "reference/server/remote-skills.md" },
  {
    type: "UseAgentChatOptions",
    file: "packages/client/src/chat/session/use-agent-chat.ts",
    page: "reference/client/chat/use-agent-chat.md",
  },
  { type: "ChatCustomization", file: "packages/client/src/chat/customize/types.ts", page: "reference/client/chat/agent-chat.md" },
  { type: "ChatTheme", file: "packages/client/src/chat/customize/types.ts", page: "reference/client/chat/chat-theme.md" },
  { type: "ChatComponents", file: "packages/client/src/chat/customize/types.ts", page: "reference/client/chat/chat-components.md" },
  { type: "RenderChatOptions", file: "packages/client/src/testing/render-chat.ts", page: "reference/client/testing/render-chat.md" },
  {
    type: "NoHardcodedTextOptions",
    file: "packages/core/src/testing/matchers/to-have-no-hardcoded-text.ts",
    page: "reference/core/testing/to-have-no-hardcoded-text.md",
  },
  { type: "AgentAdapter", file: "packages/core/src/internal/types.ts", page: "reference/client/adapter-types.md" },
  { type: "ModelChoice", file: "packages/core/src/internal/types.ts", page: "reference/client/adapter-types.md" },
  { type: "AgentRunRequest", file: "packages/core/src/internal/types.ts", page: "reference/client/adapter-types.md" },
  { type: "OnAgentRunOptions", file: "packages/client/src/chat/session/run-events.ts", page: "reference/client/on-agent-run.md" },
  { type: "RunRef", file: "packages/core/src/internal/run-types.ts", page: "reference/client/on-agent-run.md" },
  { type: "RunLog", file: "packages/core/src/testing/run-record.ts", page: "reference/client/testing/runs.md" },
  { type: "MockAdapterOptions", file: "packages/client/src/testing/mock-adapter.ts", page: "reference/client/testing/mock-adapter.md" },
  { type: "ToolDescriptor", file: "packages/core/src/internal/types.ts", page: "reference/client/adapter-types.md" },
  { type: "GoToInput", file: "packages/client/src/tools/go-to.ts", page: "reference/client/tools/go-to.md" },
  { type: "ScrollToInput", file: "packages/client/src/tools/scroll-to.ts", page: "reference/client/tools/scroll-to.md" },
  { type: "SetThemeInput", file: "packages/client/src/tools/set-theme.ts", page: "reference/client/tools/set-theme.md" },
  { type: "WeekInfo", file: "packages/client/src/tools/calendar.ts", page: "reference/client/tools/calendar.md" },
  { type: "RecordedSpan", file: "packages/core/src/testing/telemetry/index.ts", page: "reference/core/testing/telemetry.md" },
  { type: "WebAgentsProjectOptions", file: "packages/core/src/testing/vitest.ts", page: "reference/core/testing/web-agents-project.md" },
  { type: "ToolsFixture", file: "packages/core/src/testing/test.ts", page: "reference/core/testing/tools.md" },
  { type: "EventLog", file: "packages/core/src/testing/helpers/events.ts", page: "reference/core/testing/events.md" },
  { type: "FakeUser", file: "packages/core/src/testing/fake-user.ts", page: "reference/core/testing/user.md" },
  { type: "CallToolOptions", file: "packages/core/src/testing/helpers/tools.ts", page: "reference/core/testing/call-tool.md" },
  { type: "MockToolDefinition", file: "packages/core/src/testing/helpers/tools.ts", page: "reference/core/testing/mock-tool.md" },
  { type: "ToolFormOptions", file: "packages/core/src/testing/helpers/forms.ts", page: "reference/core/testing/helpers.md" },
  { type: "EchoFormOptions", file: "packages/core/src/testing/helpers/forms.ts", page: "reference/core/testing/helpers.md" },
  { type: "UntilOptions", file: "packages/core/src/testing/helpers/wait.ts", page: "reference/core/testing/helpers.md" },
  {
    type: "MockChatServerOptions",
    file: "packages/server/src/testing/mock-chat-server.ts",
    page: "reference/server/testing/mock-chat-server.md",
  },
  { type: "ChatRequestOptions", file: "packages/server/src/testing/request.ts", page: "reference/server/testing/server-requests.md" },
  { type: "OpenAppOptions", file: "packages/core/src/testing/playwright/index.ts", page: "reference/core/testing/playwright.md" },
  { type: "LocalProvider", file: "packages/client/src/local/types.ts", page: "reference/client/local/provider-types.md" },
  { type: "GenerateRequest", file: "packages/client/src/local/types.ts", page: "reference/client/local/provider-types.md" },
  { type: "GenerateResult", file: "packages/client/src/local/types.ts", page: "reference/client/local/provider-types.md" },
  { type: "ChatTurn", file: "packages/client/src/local/types.ts", page: "reference/client/local/provider-types.md" },
  { type: "CompactTool", file: "packages/client/src/local/types.ts", page: "reference/client/local/provider-types.md" },
  { type: "UseDictationOptions", file: "packages/client/src/chat/voice/use-dictation.ts", page: "reference/client/chat/use-dictation.md" },
  { type: "MicButtonProps", file: "packages/client/src/chat/hooks/use-mic-button.ts", page: "reference/client/chat/mic-button.md" },
  {
    type: "UseReadAloudOptions",
    file: "packages/client/src/chat/voice/read-aloud/use-read-aloud.ts",
    page: "reference/client/chat/use-read-aloud.md",
  },
  { type: "ReadAloudProps", file: "packages/client/src/chat/hooks/use-read-aloud.ts", page: "reference/client/chat/read-aloud.md" },
  {
    type: "UseVoiceModeOptions",
    file: "packages/client/src/chat/voice/voice-mode/use-voice-mode.ts",
    page: "reference/client/chat/use-voice-mode.md",
  },
  { type: "OpenVoiceOptions", file: "packages/client/src/chat/session/voice-bridge.ts", page: "reference/client/chat/use-voice-mode.md" },
  {
    type: "VoiceControlProps",
    file: "packages/client/src/chat/hooks/use-voice-control.ts",
    page: "reference/client/chat/voice-control.md",
  },
  { type: "QuoteButtonProps", file: "packages/client/src/chat/components/QuoteButton.tsx", page: "reference/client/chat/quote-button.md" },
  { type: "QuoteChipProps", file: "packages/client/src/chat/hooks/use-quote-chip.ts", page: "reference/client/chat/quote-chip.md" },
  { type: "QuoteChipsProps", file: "packages/client/src/chat/components/QuoteChip.tsx", page: "reference/client/chat/quote-chip.md" },
];

/** docs/_examples: the widest line a docs code block shows without a sideways scroll on a desktop viewport. */
const EXAMPLE_MAX_COLUMNS = 72;

// ---------- helpers ----------

const problems = [];
const fail = (page, message) => problems.push(`${page}: ${message}`);

/** Every file under `dir` (recursively) whose name passes `keep`, skipping folders that start with `_` or `.` and media. */
function walk(dir, keep, skipUnderscore = true) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith(".") || entry === "node_modules" || entry === "media") continue;
    if (skipUnderscore && entry.startsWith("_")) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walk(path, keep, skipUnderscore));
    else if (keep(entry)) out.push(path);
  }
  return out;
}

const pages = walk(docs, (name) => /\.mdx?$/.test(name))
  .filter((path) => path !== join(docs, "README.md")) // for GitHub only, excluded from the site
  .map((path) => ({
    path,
    rel: relative(docs, path),
    text: readFileSync(path, "utf8"),
  }));

/** The page's lines with fenced code blocks blanked (so a `## heading` inside a fence is not a heading). */
function proseLines(text) {
  const lines = text.split("\n");
  let fence = null;
  return lines.map((line) => {
    const open = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length) fence = null;
      return "";
    }
    if (open) {
      fence = open[1];
      return "";
    }
    return line;
  });
}

/** `## ` headings in order, with their line numbers. */
const h2s = (text) =>
  proseLines(text)
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => /^## /.test(line))
    .map(({ line, i }) => ({ title: line.slice(3).trim(), line: i + 1 }));

/** Every fenced code block: language, meta string, body lines, line number. */
function fences(text) {
  const out = [];
  const lines = text.split("\n");
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(`{3,}|~{3,})(\S*)\s*(.*)$/);
    if (!open) {
      if (m && m[1].length >= 3 && (m[2] || m[3] !== "")) open = { marker: m[1], lang: m[2], meta: m[3].trim(), start: i + 1, body: [] };
      else if (m && m[1].length >= 3) open = { marker: m[1], lang: "", meta: "", start: i + 1, body: [] };
      continue;
    }
    if (m && m[1][0] === open.marker[0] && m[1].length >= open.marker.length && m[2] === "" && m[3] === "") {
      out.push(open);
      open = null;
    } else open.body.push(lines[i]);
  }
  return out;
}

/** `<include …>target</include>` statements, with their meta. */
const includes = (text) =>
  [...text.matchAll(/<include([^>]*)>\s*([^<\s]+)\s*<\/include>/g)].map((m) => ({
    attrs: m[1],
    target: m[2],
    meta:
      m[1]
        .match(/meta=(?:'([^']*)'|"([^"]*)")/)
        ?.slice(1)
        .find(Boolean) ?? "",
  }));

const hasTitle = (meta) =>
  /title=/.test(meta) || /^[^{\s"'=]+\.[a-z0-9]+(\s|$)/.test(meta) || /^[\w./-]+\.[a-z0-9]+\b/.test(meta.split(/\s+/)[0] ?? "");

// ---------- 1. views ----------

for (const page of pages) {
  const titles = [...page.text.matchAll(/<View\s+title="([^"]+)"/g)].map((m) => m[1]);
  if (titles.length === 0) continue;
  const distinct = [...new Set(titles)];
  if (distinct.join("|") !== FRAMEWORKS.join("|"))
    fail(page.rel, `views are [${distinct.join(", ")}]; every page with views has exactly [${FRAMEWORKS.join(", ")}], in that order`);
  // Each group of four is one block of the page: the titles cycle through the four, in order.
  for (let i = 0; i < titles.length; i++) {
    if (titles[i] !== FRAMEWORKS[i % FRAMEWORKS.length]) {
      fail(page.rel, `view #${i + 1} is "${titles[i]}"; each block of views runs ${FRAMEWORKS.join(", ")}`);
      break;
    }
  }
}

// ---------- 2. installation pages ----------

for (const [slug, framework] of Object.entries(INSTALLATION)) {
  const page = pages.find((p) => p.rel === `(get-started)/installation/${slug}.mdx`);
  if (!page) {
    fail(`(get-started)/installation/${slug}.mdx`, "missing");
    continue;
  }
  const steps = h2s(page.text)
    .map((h) => h.title)
    .filter((t) => t !== "Next");
  if (steps.join("|") !== INSTALL_STEPS.join("|"))
    fail(page.rel, `steps are [${steps.join(", ")}]; every installation page has [${INSTALL_STEPS.join(", ")}]`);
  const next = page.text.match(/href="\/build\/define-a-tool\?view=([^"]+)"/);
  if (!next) fail(page.rel, 'the "Next" card must link /build/define-a-tool?view=<framework>');
  else if (decodeURIComponent(next[1].replace(/\+/g, " ")) !== framework)
    fail(page.rel, `the "Next" link carries view "${next[1]}", expected "${framework}"`);
  if (!page.text.includes(`<RememberFramework name="${framework}" />`)) fail(page.rel, `missing <RememberFramework name="${framework}" />`);
}
// Installation is about the framework only: shadcn/ui is optional, introduced once on Define a tool.
for (const page of pages.filter((p) => p.rel.startsWith("(get-started)/installation/"))) {
  if (/shadcn/i.test(page.text)) fail(page.rel, "an installation page never mentions shadcn/ui (Define a tool introduces it)");
  for (const inc of includes(page.text)) {
    const path = join(docs, inc.target);
    if (!inc.target.startsWith("/_examples/") || !existsSync(path)) continue;
    const code = readFileSync(path, "utf8");
    if (/shadcn|@\/components\/ui\//.test(code))
      fail(page.rel, `<include> of ${inc.target}: an installation example uses plain elements, not shadcn/ui`);
  }
}
{
  const page = pages.find((p) => p.rel === "(get-started)/installation/no-framework.mdx");
  if (page) {
    const steps = h2s(page.text)
      .map((h) => h.title)
      .filter((t) => t !== "Next");
    if (steps.join("|") !== INSTALL_STEPS.join("|"))
      fail(page.rel, `steps are [${steps.join(", ")}]; every installation page has [${INSTALL_STEPS.join(", ")}]`);
  } else fail("(get-started)/installation/no-framework.mdx", "missing");
}

// ---------- 2b. Build pages ----------

/** A Build page's five parts: the definition (prose before the first heading), then these H2s around its own sections. */
const BUILD_FIRST = "A complete example";
const BUILD_LAST = ["Try it", "Options you'll use most"];
/** The path's last page: its pager leaves the path, so it ends with "## Next" and the places to go from here. */
const BUILD_END = "build/devtools.mdx";

for (const page of pages.filter((p) => p.rel.startsWith("build/") && !GUIDES_NOT_MIGRATED.has(p.rel))) {
  const all = h2s(page.text).map((h) => h.title);
  const last = page.rel === BUILD_END;
  if (last && all.at(-1) !== "Next") fail(page.rel, 'the last page of the path ends with "## Next": where to go from here');
  if (!last && all.includes("Next"))
    fail(page.rel, 'no "## Next" on a Build page: Blume\'s Previous / Next pager already links the next page of the path');
  const sections = last ? all.slice(0, -1) : all;
  if (sections[0] !== BUILD_FIRST) fail(page.rel, `a Build page starts with "## ${BUILD_FIRST}"; it starts with "## ${sections[0]}"`);
  if (sections.slice(-BUILD_LAST.length).join("|") !== BUILD_LAST.join("|"))
    fail(
      page.rel,
      `a Build page ends with ${BUILD_LAST.map((t) => `"## ${t}"`).join(", ")}; it ends with ${sections.slice(-3).join(", ")}`,
    );
  if (!/<View\s+title=/.test(page.text)) fail(page.rel, "a Build page shows its complete example in the four framework views");
}

// ---------- 3. reference template ----------

const referencePages = pages.filter((p) => p.rel.startsWith("reference/"));
for (const page of referencePages) {
  if (REFERENCE_NOT_MIGRATED.has(page.rel)) {
    continue;
  }
  // A README is a package's index (a table of its APIs), not an API page.
  if (/(^|\/)README\.md$/.test(page.rel)) continue;
  const sections = h2s(page.text).map((h) => h.title);
  const unknown = sections.filter((s) => !REFERENCE_SECTIONS.includes(s));
  if (unknown.length) fail(page.rel, `sections not in the template: ${unknown.join(", ")}`);
  const order = sections.map((s) => REFERENCE_SECTIONS.indexOf(s)).filter((i) => i >= 0);
  if (order.some((v, i) => i > 0 && v <= order[i - 1]))
    fail(page.rel, `sections out of order: ${sections.join(" > ")}; the template is ${REFERENCE_SECTIONS.join(" > ")}`);
  for (const required of REFERENCE_REQUIRED) if (!sections.includes(required)) fail(page.rel, `missing "## ${required}"`);
  if (!sections.some((s) => REFERENCE_TABLE.includes(s))) fail(page.rel, `missing an Options, Props or Input section`);
  if (!/^# /m.test(page.text)) fail(page.rel, "missing the # title");
}
for (const rel of REFERENCE_NOT_MIGRATED)
  if (!pages.some((p) => p.rel === rel)) fail(rel, "in REFERENCE_NOT_MIGRATED but not a page: remove it from the list");
for (const rel of GUIDES_NOT_MIGRATED)
  if (!pages.some((p) => p.rel === rel)) fail(rel, "in GUIDES_NOT_MIGRATED but not a page: remove it from the list");

// ---------- 4. code blocks on migrated pages ----------

for (const page of pages) {
  if (REFERENCE_NOT_MIGRATED.has(page.rel) || GUIDES_NOT_MIGRATED.has(page.rel)) continue;
  for (const fence of fences(page.text)) {
    if (fence.lang === "package-install") continue;
    const isFile =
      FILE_LANGUAGES.has(fence.lang) &&
      (fence.body.some((l) => /^(export |"use client")/.test(l)) || fence.body.length > EXCERPT_MAX_LINES);
    if (isFile && !hasTitle(fence.meta))
      fail(page.rel, `line ${fence.start}: a ${fence.lang} block that shows a file needs its file name after the language`);
    if (CODE_LANGUAGES.has(fence.lang) && fence.body.length > EXCERPT_MAX_LINES)
      fail(
        page.rel,
        `line ${fence.start}: a ${fence.lang} block of ${fence.body.length} lines is a file, not an excerpt: put it in docs/_examples and <include> it`,
      );
  }
  for (const inc of includes(page.text)) {
    if (!inc.target.startsWith("/_examples/") && !inc.target.startsWith("/_partials/"))
      fail(page.rel, `<include> of ${inc.target}: include files from /_examples (code) or /_partials (prose)`);
    if (inc.target.startsWith("/_examples/") && !hasTitle(inc.meta))
      fail(page.rel, `<include> of ${inc.target} needs meta='title="<file name as the reader has it>"'`);
    if (!existsSync(join(docs, inc.target))) fail(page.rel, `<include> target ${inc.target} does not exist`);
    if (inc.target.includes("..."))
      fail(
        page.rel,
        `<include> of ${inc.target}: no \`...\` in an include path (the dev server renders "Include error"); name the example file catch-all`,
      );
  }
}

// ---------- 5. retired teaching ----------

for (const page of pages) {
  if (RETIRED_ALLOWED_PAGES.has(page.rel)) continue;
  const lines = page.text.split("\n");
  let earlierForm = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = line.match(/^#{2,4} (.*)/);
    if (heading) earlierForm = /earlier form|legacy|declarative/i.test(heading[1]);
    if (earlierForm) continue;
    if (RETIRED_SELF_DESCRIBING.test(line)) continue;
    for (const { pattern, what, allow } of RETIRED) {
      if (pattern.test(line) && !allow?.(line))
        fail(
          page.rel,
          `line ${i + 1}: ${what} is the earlier form; teach it only on more/declarative-forms or under an "Earlier form" heading`,
        );
    }
  }
}

// ---------- 6. option types against the reference tables ----------

const tsconfig = ts.readConfigFile(join(repo, "tsconfig.base.json"), ts.sys.readFile);
const base = ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, repo).options;

/** The property names of an exported type, inherited ones included. */
function propertiesOf(file, typeName) {
  const program = ts.createProgram([join(repo, file)], { ...base, noEmit: true, skipLibCheck: true });
  const source = program.getSourceFile(join(repo, file));
  const checker = program.getTypeChecker();
  let found;
  source.forEachChild((node) => {
    if ((ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) && node.name.text === typeName) found = node;
  });
  if (!found) return null;
  const type = checker.getTypeAtLocation(found.name);
  return checker.getPropertiesOfType(type).map((p) => p.getName());
}

/** The names in the first column of the tables under `## Options`, `## Props` or `## Input`. */
function documentedOptions(text) {
  const lines = proseLines(text);
  const names = new Set();
  let inTable = false;
  for (const line of lines) {
    if (/^## /.test(line)) inTable = REFERENCE_TABLE.includes(line.slice(3).trim());
    if (!inTable) continue;
    const cell = line.match(/^\|\s*`([^`]+)`/);
    if (cell)
      names.add(
        cell[1]
          .replace(/^options?\./, "")
          .replace(/[?()]/g, "")
          .split(/[\s(]/)[0],
      );
  }
  return names;
}

for (const { type, file, page: rel } of OPTION_TYPES) {
  if (REFERENCE_NOT_MIGRATED.has(rel)) continue;
  const page = pages.find((p) => p.rel === rel);
  if (!page) {
    fail(rel, `OPTION_TYPES names it for ${type} but it is not a page`);
    continue;
  }
  const props = propertiesOf(file, type);
  if (!props) {
    fail(rel, `${type} is not exported from ${file}: fix OPTION_TYPES in check-docs.mjs`);
    continue;
  }
  const documented = documentedOptions(page.text);
  for (const prop of props) if (!documented.has(prop)) fail(rel, `${type}.${prop} has no row in the Options/Props table`);
}

// ---------- 7. the examples ----------

const exampleFiles = walk(examples, (name) => /\.(tsx?|mjs)$/.test(name), false);
for (const path of exampleFiles) {
  const lines = readFileSync(path, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (line.length > EXAMPLE_MAX_COLUMNS)
      fail(relative(docs, path), `line ${i + 1} is ${line.length} columns; the docs show ${EXAMPLE_MAX_COLUMNS} without a sideways scroll`);
  });
  const rel = relative(examples, path);
  if (rel.startsWith("nextjs/")) {
    const shared = join(examples, "shared", rel.slice("nextjs/".length));
    if (existsSync(shared)) {
      const expected = `"use client";\n\n${readFileSync(shared, "utf8")}`;
      if (readFileSync(path, "utf8") !== expected)
        fail(relative(docs, path), `differs from shared/${rel.slice("nextjs/".length)} + "use client": keep the two identical`);
    }
  }
}

// ---------- 8. every deprecation warning's anchor has its migration section ----------

/** The migration page every development warning links to (`MIGRATION_DOCS` in core's agent-server/deprecation.ts). */
const MIGRATION = "more/migration.mdx";
{
  const page = pages.find((p) => p.rel === MIGRATION);
  const pinned = new Set(page ? [...page.text.matchAll(/^#{2,4} .*\[#([\w-]+)\]\s*$/gm)].map((m) => m[1]) : []);
  if (!page) fail(MIGRATION, "missing: every deprecation warning links a section of it");
  const sources = walk(join(repo, "packages"), (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name), false).filter(
    (path) => path.includes(`${join("src", "")}`) && !path.includes("node_modules") && !path.includes(`${join("", "dist", "")}`),
  );
  for (const path of sources) {
    for (const m of readFileSync(path, "utf8").matchAll(/\banchor:\s*"([\w-]+)"/g))
      if (!pinned.has(m[1])) fail(MIGRATION, `${relative(repo, path)} warns with anchor "${m[1]}": add a heading ending in [#${m[1]}]`);
  }
}

// ---------- 9. every migration anchor the map links has its section ----------

// scripts/migration/map.json (D23): a removed row's `docs` is an anchor of the migration page; the generated table
// links it, and so does the codemod's list of what needs a hand.
{
  const page = pages.find((p) => p.rel === MIGRATION);
  const pinned = new Set(page ? [...page.text.matchAll(/^#{2,4} .*\[#([\w-]+)\]\s*$/gm)].map((m) => m[1]) : []);
  const map = JSON.parse(readFileSync(join(repo, "scripts/migration/map.json"), "utf8"));
  const anchors = new Set(map.rows.filter((row) => row.docs).map((row) => row.docs));
  for (const anchor of anchors)
    if (!pinned.has(anchor)) fail(MIGRATION, `scripts/migration/map.json links #${anchor}: add a heading ending in [#${anchor}]`);
}

// ---------- 10. no page names a 0.8 package ----------

/** The packages 0.9.0 replaced with core, client and server. */
const OLD_PACKAGE = /@webmcp-agents\/(react|chat|voice|local-agent|telemetry|devtools|tools|testing|polyfill|vercel-api)(?![\w-])/;
/** Where a 0.8 package may be named: the migration page (the table is its partial, under _partials). */
const OLD_PACKAGE_PAGES = new Set([MIGRATION]);
for (const page of pages) {
  if (OLD_PACKAGE_PAGES.has(page.rel)) continue;
  page.text.split("\n").forEach((line, i) => {
    // the telemetry scope names are values the spans carry, not packages to install
    if (OLD_PACKAGE.test(line) && !/SCOPE_NAME/.test(line))
      fail(page.rel, `line ${i + 1}: names ${line.match(OLD_PACKAGE)[0]}, a 0.8 package; name its 0.9 entry (see more/migration)`);
  });
}
for (const path of exampleFiles) {
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (OLD_PACKAGE.test(line)) fail(relative(docs, path), `line ${i + 1}: imports or names a 0.8 package`);
    });
}

// ---------- report ----------

if (problems.length) {
  console.error(`docs check: ${problems.length} problem(s)\n`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`docs check: ${pages.length} pages, ${exampleFiles.length} example files, no problems`);
