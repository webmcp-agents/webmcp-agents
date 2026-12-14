/**
 * `@webmcp-agents/voice`, the chat's optional peer for the engines the agent server offers (D13): loaded by literal
 * `import()` so a bundler sees it, only once the manifest enables a voice feature. Voice depends on the chat, so its
 * types are not read here (an app without it must still type-check the chat's `.d.ts`): the callers cast to the shape
 * they use. A page that has not installed it gets a module that throws when loaded (an optional peer).
 */

/** The voice package's root: the server's transcriber and speaker. */
export const importVoice = (): Promise<unknown> =>
  // biome-ignore lint/suspicious/noTsIgnore: optional peer: unresolved where it is not installed; `@ts-expect-error` would fail where it is
  // @ts-ignore
  import("@webmcp-agents/voice");

/** The voice package's realtime entry: the engine voice mode runs on. */
export const importVoiceRealtime = (): Promise<unknown> =>
  // biome-ignore lint/suspicious/noTsIgnore: as above
  // @ts-ignore
  import("@webmcp-agents/voice/realtime");
