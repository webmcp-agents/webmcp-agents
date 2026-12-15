/**
 * @webmcp-agents/core/testing/internal: the kit's shared parts that `@webmcp-agents/client/testing` and
 * `@webmcp-agents/server/testing` build on (the script steps, ids, optional peers, run records, the leak guard).
 * Nothing here imports Vitest, so a Playwright spec may load `/server/testing`. Not a test API: tests import `@webmcp-agents/core/testing`, `/client/testing` or `/server/testing`.
 */
export { beginTest, deferCleanup, endTest, once } from "./guard";
export { nextId } from "./ids";
export { isMissingModule, missingPeerMessage, type PeerOptions, requirePeer } from "./peer";
export { isRunLog, RUN_LOG, RUN_RECORD, type RunLog, type RunLogOptions } from "./run-record";
export * from "./script";
export { SENTINEL, sentinelOf } from "./sentinel";
