import { fileURLToPath } from "node:url";
import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// The built registry JSON (apps/docs/public/r) against shadcn's schemas: run `pnpm registry:build` first. A block test
// imports a block as an app would install it: the aliases are the ones its `@/…` and package imports resolve to there
// (the tsconfig's `paths`), and workspace packages load from source.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/components\/ui\/(.*)$/, replacement: at("../examples/ui/src/components/$1") },
      { find: /^@\/components\/web-agents\/(.*)$/, replacement: at("./default/$1/$1.tsx") },
      { find: /^cn$/, replacement: at("../examples/ui/node_modules/cn/dist/index.js") },
      { find: /^streamdown$/, replacement: at("../examples/nextjs/node_modules/streamdown/dist/index.js") },
      { find: /^lucide-react$/, replacement: at("../examples/ui/node_modules/lucide-react/dist/esm/lucide-react.mjs") },
      { find: /^react(\/.*)?$/, replacement: at("../examples/ui/node_modules/react$1") },
      { find: /^react-dom(\/.*)?$/, replacement: at("../examples/ui/node_modules/react-dom$1") },
      { find: /^@webmcp-agents\/client$/, replacement: at("../packages/client/src/index.ts") },
      { find: /^@webmcp-agents\/client\/chat$/, replacement: at("../packages/client/src/chat/index.ts") },
      { find: /^@webmcp-agents\/client\/testing$/, replacement: at("../packages/client/src/testing/index.ts") },
      { find: /^@webmcp-agents\/client\/ui$/, replacement: at("../packages/client/src/chat/ui/index.ts") },
    ],
  },
  ssr: { resolve: { conditions: ["@webmcp-agents/source", ...defaultServerConditions] } },
  test: { name: "registry", include: ["test/**/*.test.ts"], environment: "node" },
});
