/** The replaced-API warning for this package (core's shared helper), in development only. */
import { type Deprecation, warnDeprecated } from "@webmcp-agents/core/agent-server";

/** Bundlers replace `process.env.NODE_ENV` with a string; there is no `process` in a browser otherwise. */
declare const process: { env: { NODE_ENV?: string } };

/** True in development: literally `process.env.NODE_ENV`, which the app's bundler replaces (this package builds neutral). */
function isDevelopment(): boolean {
  try {
    return process.env.NODE_ENV === "development";
  } catch {
    return false; // no bundler and no `process`
  }
}

/** Names a replaced API once per page, in development. */
export const deprecated = (deprecation: Deprecation): void => warnDeprecated(isDevelopment(), deprecation);
