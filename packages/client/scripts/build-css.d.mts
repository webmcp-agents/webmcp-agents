/** Types of build-css.mjs, for the tests that call it (test/global-setup.ts). */

/** Options of `buildCss`. */
export interface BuildCssOptions {
  /** Also write dist/chat.css. Default true; the tests write only src/styles/chat.css. */
  dist?: boolean;
}

/** Compiles the chat's stylesheet; throws listing every problem (an @layer, a rule outside the chat, page keyframes). */
export function buildCss(options?: BuildCssOptions): Promise<{ css: string; files: string[] }>;
