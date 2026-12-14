/**
 * The development check and the replaced-API warning for this package and the browser-built ones that use it (voice,
 * local-agent): this package builds `platform: "neutral"`, so `process.env.NODE_ENV` here is the app's.
 */
import { type Deprecation, warnDeprecated as warnOnce } from "@webmcp-agents/core/agent-server";

/** Bundlers replace `process.env.NODE_ENV` with a string; there is no `process` in a browser otherwise. */
declare const process: { env: { NODE_ENV?: string } };

/** True in development: literally `process.env.NODE_ENV`, replaced by the app's bundler. */
export function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV === "development";
  } catch {
    return false; // no bundler and no `process`
  }
}

/**
 * Names a replaced API once per page, in development only, with what to use instead and its migration anchor. For
 * the library's own packages (`@webmcp-agents/voice`, `@webmcp-agents/local-agent` build for the browser, where the
 * development check would be fixed at their build).
 */
export const warnDeprecated = (deprecation: Deprecation): void => warnOnce(isDevelopment(), deprecation);
