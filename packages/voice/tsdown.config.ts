import { globSync } from "node:fs";
import { basename } from "node:path";
import { defineConfig } from "tsdown";

/**
 * Every Web Worker in the package: a file named `<name>.worker.ts` (the on-device transcriber's and speaker's), built
 * as `dist/<name>.worker.js`. Found by name, so a group that adds a worker adds only the file.
 */
const workers = Object.fromEntries(globSync("src/**/*.worker.ts").map((file) => [basename(file, ".ts"), file]));

/** `new URL("./<name>.worker.ts", import.meta.url)` in source (Vite bundles the worker in dev and in apps). */
const WORKER_SOURCE = /new URL\("\.\/([\w-]+)\.worker\.ts", import\.meta\.url\)/g;

export default defineConfig({
  // The four entries of D26, one per optional peer: only ./local reaches transformers.js and onnxruntime-web (and only
  // inside its workers), only ./elevenlabs reaches @elevenlabs/client. Folder indexes are re-exported by these files.
  entry: {
    index: "src/index.ts",
    local: "src/entries/local.ts",
    realtime: "src/entries/realtime.ts",
    elevenlabs: "src/entries/elevenlabs.ts",
    ...workers,
  },
  format: "esm",
  platform: "browser",
  dts: true,
  publint: true,
  plugins: [
    {
      // The build emits dist/<name>.worker.js beside the entry that starts it: point the URL there.
      name: "web-agents:worker-url",
      renderChunk(code) {
        if (!WORKER_SOURCE.test(code)) return null;
        WORKER_SOURCE.lastIndex = 0;
        return code.replace(WORKER_SOURCE, 'new URL("./$1.worker.js", import.meta.url)');
      },
    },
  ],
});
