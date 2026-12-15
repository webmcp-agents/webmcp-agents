import ts from "typescript";
import { describe, expect, test } from "vitest";
import { unifiedDiff } from "./diff";
import { migrateFile } from "./files";
import { indexMap, MIGRATION_MAP, type MigrationRow } from "./map";
import { migratePackageJson } from "./package-json";
import { migrateSource } from "./source";

const index = indexMap();
const run = (code: string, file = "app.tsx") => migrateSource(ts, index, code, file);

const label = (r: MigrationRow) => `${r.from} ${r.name}`;
const moved = MIGRATION_MAP.rows.filter((r) => r.status !== "removed");
const removed = MIGRATION_MAP.rows.filter((r) => r.status === "removed");

describe("every row of the map", () => {
  test("the map is consistent", () => {
    expect(moved.length + removed.length).toBe(MIGRATION_MAP.rows.length);
    for (const r of moved) expect(r.to, label(r)).toMatch(/^@webmcp-agents\/(core|client|server)(\/|$)/);
    for (const r of MIGRATION_MAP.rows.filter((x) => x.status === "renamed")) expect(r.newName, label(r)).not.toBe(r.name);
    for (const r of removed) expect([r.use, r.docs].every(Boolean), label(r)).toBe(true);
    const keys = MIGRATION_MAP.rows.map(label);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test.each(moved.map((r) => [label(r), r] as const))("%s: the import and its use follow it", (_, row) => {
    const to = row.to as string;
    const name = row.newName ?? row.name;
    const code = row.type
      ? `import type { ${row.name} } from "${row.from}";\nexport type T = ${row.name};\n`
      : `import { ${row.name} } from "${row.from}";\nexport const v = ${row.name};\n`;
    const result = run(code, "app.ts");
    expect(result.notes).toEqual([]);
    expect(result.code).toBe(
      row.type
        ? `import type { ${name} } from "${to}";\nexport type T = ${name};\n`
        : `import { ${name} } from "${to}";\nexport const v = ${name};\n`,
    );
  });

  test.each(removed.map((r) => [label(r), r] as const))("%s: left as it is, and listed", (_, row) => {
    const code = `import ${row.type ? "type " : ""}{ ${row.name} } from "${row.from}";\n`;
    const result = run(code, "app.ts");
    expect(result.code).toBe(code);
    expect(result.notes).toEqual([{ line: 1, from: row.from, name: row.name, use: row.use, docs: `${MIGRATION_MAP.docs}#${row.docs}` }]);
  });
});

describe("declarations", () => {
  test("one declaration splits by new entry; a removed name stays with a note", () => {
    const result = run(
      'import { AgentChat, createChatHandler, onAgentRun, useAgentSession } from "@webmcp-agents/chat";\nimport { WebAgentsProvider } from "@webmcp-agents/react";\n',
    );
    expect(result.code).toBe(
      'import { createChatHandler, useAgentSession } from "@webmcp-agents/chat";\nimport { AgentChat } from "@webmcp-agents/client/chat";\nimport { onAgentRun } from "@webmcp-agents/client";\nimport { WebAgentsProvider } from "@webmcp-agents/client/react";\n',
    );
    expect(result.notes.map((n) => n.name)).toEqual(["createChatHandler", "useAgentSession"]);
  });

  test("declarations for one new entry merge, into an existing one when there is one", () => {
    const result = run(
      'import { useWebTool } from "@webmcp-agents/client/react";\nimport { WebAgentsProvider } from "@webmcp-agents/react";\nimport { usePathname } from "@webmcp-agents/react";\n',
    );
    expect(result.code).toBe('import { useWebTool, WebAgentsProvider, usePathname } from "@webmcp-agents/client/react";\n');
  });

  test("type-only declarations stay type-only; type specifiers keep their modifier", () => {
    const result = run(
      'import type { AgentChatProps } from "@webmcp-agents/chat";\nimport { AgentChat, type ChatTheme } from "@webmcp-agents/chat";\n',
    );
    expect(result.code).toBe(
      'import type { AgentChatProps } from "@webmcp-agents/client/chat";\nimport { AgentChat, type ChatTheme } from "@webmcp-agents/client/chat";\n',
    );
  });

  test("a long declaration is written on several lines", () => {
    const names = ["askChoice", "askConfirmation", "askForm", "showCard", "showDetails", "showList", "showNotice", "showTable"];
    const result = run(`import { ${names.join(", ")} } from "@webmcp-agents/chat/ui";\n`);
    expect(result.code).toBe(`import { ${names.join(", ")} } from "@webmcp-agents/client/ui";\n`);
    const longer = run(
      `import {\n  ${[...names, "createChatCatalog", "defineChatComponent", "safeUrl"].join(",\n  ")},\n} from "@webmcp-agents/chat/ui";\n`,
    );
    expect(longer.code).toBe(
      `import {\n  ${[...names, "createChatCatalog", "defineChatComponent", "safeUrl"].join(",\n  ")},\n} from "@webmcp-agents/client/ui";\n`,
    );
  });

  test("single quotes and no semicolons are kept", () => {
    expect(run("import { getTime } from '@webmcp-agents/tools'\n").code).toBe("import { getTime } from '@webmcp-agents/client/tools'\n");
  });

  test("re-exports move, and a renamed one keeps its public name", () => {
    const result = run('export { createCloudTranscriber, createCascadeVoice } from "@webmcp-agents/voice";\n');
    expect(result.code).toBe(
      'export { createServerTranscriber as createCloudTranscriber, createCascadeVoice } from "@webmcp-agents/client/voice";\n',
    );
  });

  test("the old kit's test goes to the client's when the file uses its runs or spans fixtures", () => {
    const code = (body: string) => `import { expect, test } from "@webmcp-agents/testing";\ntest("t", async (${body}) => {});\n`;
    expect(run(code("{ tools }")).code).toBe(
      'import { expect, test } from "@webmcp-agents/core/testing";\ntest("t", async ({ tools }) => {});\n',
    );
    expect(run(code("{ spans }")).code).toBe(
      'import { expect } from "@webmcp-agents/core/testing";\nimport { test } from "@webmcp-agents/client/testing";\ntest("t", async ({ spans }) => {});\n',
    );
  });
});

describe("renamed exports", () => {
  test("the file's uses are renamed, types included", () => {
    const result = run(
      'import { createCloudSpeaker, type CloudSpeakerOptions } from "@webmcp-agents/voice";\nconst o: CloudSpeakerOptions = {};\nexport const s = createCloudSpeaker(o);\nconst x = { createCloudSpeaker: 1 };\nx.createCloudSpeaker;\n',
    );
    expect(result.code).toBe(
      'import { createServerSpeaker, type ServerSpeakerOptions } from "@webmcp-agents/client/voice";\nconst o: ServerSpeakerOptions = {};\nexport const s = createServerSpeaker(o);\nconst x = { createCloudSpeaker: 1 };\nx.createCloudSpeaker;\n',
    );
  });

  test("an alias keeps the local name where renaming could clash", () => {
    const shorthand = run(
      'import { createCloudTranscriber } from "@webmcp-agents/voice";\nexport const engines = { createCloudTranscriber };\n',
    );
    expect(shorthand.code).toBe(
      'import { createServerTranscriber as createCloudTranscriber } from "@webmcp-agents/client/voice";\nexport const engines = { createCloudTranscriber };\n',
    );
    const taken = run(
      'import { createCloudTranscriber } from "@webmcp-agents/voice";\nconst createServerTranscriber = 1;\ncreateCloudTranscriber();\n',
    );
    expect(taken.code).toContain("import { createServerTranscriber as createCloudTranscriber }");
    const aliased = run('import { useAnswerGrace as grace } from "@webmcp-agents/react";\ngrace();\n');
    expect(aliased.code).toBe('import { useToolAnswer as grace } from "@webmcp-agents/client/react";\ngrace();\n');
  });
});

describe("whole entries", () => {
  test("side-effect, namespace, dynamic and mocked imports, module augmentation", () => {
    const result = run(
      [
        'import "@webmcp-agents/chat/chat.css";',
        'import "@webmcp-agents/polyfill/auto";',
        'import * as tools from "@webmcp-agents/tools";',
        'const d = await import("@webmcp-agents/devtools");',
        'vi.mock("@webmcp-agents/local-agent");',
        'type L = typeof import("@webmcp-agents/telemetry/react");',
        'declare module "@webmcp-agents/react" {}',
        "",
      ].join("\n"),
    );
    expect(result.code).toBe(
      [
        'import "@webmcp-agents/client/chat.css";',
        'import "@webmcp-agents/core/polyfill/auto";',
        'import * as tools from "@webmcp-agents/client/tools";',
        'const d = await import("@webmcp-agents/client/devtools");',
        'vi.mock("@webmcp-agents/client/local");',
        'type L = typeof import("@webmcp-agents/client/telemetry");',
        'declare module "@webmcp-agents/client/react" {}',
        "",
      ].join("\n"),
    );
    expect(result.notes.map((n) => n.name)).toEqual(["* as tools"]);
    expect(result.packages).toEqual(new Set(["@webmcp-agents/client", "@webmcp-agents/core"]));
  });

  test("a removed entry and a string naming an old entry are listed, not changed", () => {
    const code = 'import "@webmcp-agents/voice/elevenlabs";\nexport default { exclude: ["@webmcp-agents/voice"] };\n';
    const result = run(code, "vite.config.ts");
    expect(result.code).toBe(code);
    expect(result.notes.map((n) => [n.line, n.name])).toEqual([
      [1, "@webmcp-agents/voice/elevenlabs"],
      [2, '"@webmcp-agents/voice"'],
    ]);
  });

  test("files without old imports are untouched", () => {
    const code = 'import { defineWebTool } from "@webmcp-agents/core";\n';
    expect(run(code)).toMatchObject({ code, changed: false, notes: [] });
  });
});

describe("other file kinds", () => {
  test("an Astro frontmatter, an MDX page's imports", () => {
    const astro = migrateFile(ts, index, '---\nimport { getTime } from "@webmcp-agents/tools";\n---\n<p>{getTime}</p>\n', "page.astro");
    expect(astro.code).toBe('---\nimport { getTime } from "@webmcp-agents/client/tools";\n---\n<p>{getTime}</p>\n');
    const mdx = migrateFile(
      ts,
      index,
      '# Title\n\nimport { AgentChat } from "@webmcp-agents/chat";\n\n```ts\nimport { AgentChat } from "@webmcp-agents/chat";\n```\n',
      "page.mdx",
    );
    expect(mdx.code).toBe(
      '# Title\n\nimport { AgentChat } from "@webmcp-agents/client/chat";\n\n```ts\nimport { AgentChat } from "@webmcp-agents/chat";\n```\n',
    );
  });
});

describe("package.json", () => {
  const pkg = (deps: Record<string, string>, dev: Record<string, string> = {}) =>
    `${JSON.stringify({ name: "app", dependencies: deps, devDependencies: dev }, null, 2)}\n`;

  test("old packages become the new ones the code imports, in the same field", () => {
    const before = pkg(
      { "@webmcp-agents/chat": "^0.8.0", "@webmcp-agents/core": "^0.8.0", "@webmcp-agents/react": "^0.8.0", react: "^19.0.0" },
      { "@webmcp-agents/testing": "^0.8.0" },
    );
    const used = new Set(["@webmcp-agents/client", "@webmcp-agents/server", "@webmcp-agents/core"]);
    const result = migratePackageJson(index, before, used, "0.9.0");
    expect(JSON.parse(result.text)).toEqual({
      name: "app",
      dependencies: {
        "@webmcp-agents/client": "^0.9.0",
        "@webmcp-agents/core": "^0.9.0",
        "@webmcp-agents/server": "^0.9.0",
        react: "^19.0.0",
      },
      devDependencies: {},
    });
  });

  test("core, client and server already listed move to the release; newer, workspace and tag ranges stay", () => {
    const before = pkg(
      { "@webmcp-agents/chat": "^0.7.1", "@webmcp-agents/core": "^0.7.1", next: "16.0.0" },
      { "@webmcp-agents/client": "~0.8.2", "@webmcp-agents/server": "^0.9.3" },
    );
    const result = migratePackageJson(index, before, new Set(["@webmcp-agents/client"]), "0.9.1");
    expect(JSON.parse(result.text)).toEqual({
      name: "app",
      dependencies: { "@webmcp-agents/client": "^0.9.1", "@webmcp-agents/core": "^0.9.1", next: "16.0.0" },
      devDependencies: { "@webmcp-agents/client": "^0.9.1", "@webmcp-agents/server": "^0.9.3" },
    });
    expect(result.replaced).toContain("dependencies: @webmcp-agents/core ^0.7.1 → ^0.9.1");

    // an app that only had core still ends on the release
    const coreOnly = migratePackageJson(index, pkg({ "@webmcp-agents/core": "0.7.1" }), new Set(), "0.9.1");
    expect(JSON.parse(coreOnly.text).dependencies).toEqual({ "@webmcp-agents/core": "^0.9.1" });

    for (const range of ["workspace:^", "latest", "link:../core", "^0.9.1"]) {
      expect(migratePackageJson(index, pkg({ "@webmcp-agents/core": range }), new Set(), "0.9.1").changed).toBe(false);
    }
  });

  test("workspace ranges are kept; with no imports, the first replacement", () => {
    const result = migratePackageJson(index, pkg({ "@webmcp-agents/voice": "workspace:*" }), new Set(), "0.9.0");
    expect(JSON.parse(result.text).dependencies).toEqual({ "@webmcp-agents/client": "workspace:*" });
    expect(migratePackageJson(index, pkg({ react: "^19.0.0" }), new Set(), "0.9.0").changed).toBe(false);
  });
});

test("the dry run's diff", () => {
  expect(unifiedDiff("a.ts", "one\ntwo\nthree\n", "one\n2\nthree\n")).toBe(
    "--- a/a.ts\n+++ b/a.ts\n@@ -1,4 +1,4 @@\n one\n-two\n+2\n three\n ",
  );
  expect(unifiedDiff("a.ts", "same", "same")).toBe("");
});
