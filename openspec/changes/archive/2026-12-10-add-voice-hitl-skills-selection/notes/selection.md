# D18: does `::highlight(wa-quote)` belong in `chat.css`? (task 4.1)

## Outcome (desk check; the build check is deferred)

Keep the rule in `chat.css`. No `chat-highlight.css` export.

Lightning CSS 1.33.0 (the copy in `node_modules`, `node_modules/.pnpm/lightningcss@1.33.0`) parses the rule with no
error and **no warning**, with and without browser targets, and prints it unchanged:

```
::highlight(wa-quote){background-color:var(--wa-chat-color-quote-highlight,Mark);color:inherit}   warnings: 0
```

The control case, the `cursor-native.css` precedent, is what Turbopack refuses: an unknown pseudo-class
(`.x:tool-form-active`) parses with **one warning** ("Unknown pseudo class"), which Turbopack turns into a build error.
`::highlight()` is a pseudo-element Lightning CSS knows (it is in its selector grammar), so it does not take that path.

## How it was checked

A scratch script (not in the repo), run with Node from any folder:

```js
import { createRequire } from "node:module";
const require = createRequire("<repo>/node_modules/.pnpm/lightningcss@1.33.0/node_modules/lightningcss/");
const { transform } = require("lightningcss");
const css = `::highlight(wa-quote) { background-color: var(--wa-chat-color-quote-highlight, Mark); color: inherit; }`;
for (const targets of [undefined, { chrome: 105 << 16, safari: 17 << 16, firefox: 120 << 16 }]) {
  const out = transform({ filename: "chat.css", code: Buffer.from(css), minify: true, targets, errorRecovery: false });
  console.log(out.code.toString(), out.warnings.length);
}
```

## What the final pass must confirm

- `next build` of `examples/nextjs` with the rule in `chat.css` (the deferred check of task 4.1). Turbopack compiles CSS
  with the Lightning CSS built into Next's own native binary, not the npm package used above; Next.js 16.4.5's copy may
  be a different version. If `next build` fails on the rule: move it to `packages/chat/src/chat-highlight.css`, export
  it as `@webmcp-agents/chat/chat-highlight.css` (like core's `cursor-native.css`), and say in
  `docs/more/text-selection.mdx` that a page imports it for the mark (quoting works without it).
- Vite (the other examples) uses the same npm Lightning CSS only when configured to; by default it passes the rule
  through PostCSS untouched.

## The rule (added to `chat.css` in turn 2)

```css
/* The page text behind each pending quote chip (R-SEL-9). Page-level: the chat's own variables do not reach page
   elements, so the colour reads the token from :root when a page sets it there, else the system's Mark colour. */
::highlight(wa-quote) {
  background-color: var(--wa-chat-color-quote-highlight, Mark);
  color: inherit;
}
```
