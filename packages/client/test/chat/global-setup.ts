/**
 * Vitest global setup: compiles the chat's stylesheet (`src/chat/styles/chat.css`, gitignored) before any test runs, so the
 * browser tests import the real compiled CSS and `chat-css.test.ts` checks the file a build would ship.
 */
import { buildCss } from "../../scripts/build-css.mjs";

export default async function setup(): Promise<void> {
  await buildCss({ dist: false });
}
