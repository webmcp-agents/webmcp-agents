# Bundle size (task 8.4)

Measured by `packages/chat/scripts/size.mjs` (`pnpm --filter @webmcp-agents/chat size`, after `build`): the built
entry and every chunk it imports statically, minified by Vite and gzipped (level 9), with npm dependencies and peers
left out (React, `ai`, `zod`, `yaml`, core). The primitives' libraries are inlined into `dist` (design D2), so they
count. v0.7.1 was built from its tag (`git archive @webmcp-agents/chat@0.7.1`, its own tsdown config, the
workspace's node_modules) and measured by the same script with `--dist <dir> --report`.

`ui.js` is never imported without the main entry, so it is reported as what it adds on top of it. Measured after the
consumer check's fix (React's own `useSyncExternalStore` in place of the CommonJS shim, see `consumer-check.md`).

| Entry | v0.7.1 | This change | Difference | Budget |
| --- | --- | --- | --- | --- |
| `dist/index.js` | 52.63 KB (53 897 B) | 146.46 KB (149 976 B) | +93.83 KB | 147.75 KB |
| `dist/ui.js`, on top of `index.js` | 7.69 KB (7 871 B) | 41.36 KB (42 350 B) | +33.67 KB | 41.5 KB |

`dist/chat.css` goes from 59.7 KB to 93.6 KB (unminified; the tokens, layout and the compiled utilities).

## What the growth is

From the unminified `dist` (sizes before minification, so only their proportions mean anything):

- The shared primitives chunk (index and ui): tailwind-merge (~94 KB raw, the largest single piece), React Aria's
  interactions (~71 KB), utils (~65 KB), overlays (~47 KB), selection (~36 KB), collections (~29 KB), focus (~27 KB),
  its localized strings (`intl`, ~21 KB + ~15 KB), the ListBox / Select / Popover / RadioGroup components.
- The main entry adds Tooltip and Disclosure (thoughts, tool rows) and TextArea / Group (the composer).
- `ui.js` adds React Aria's Table and grid (`show_table`, ~42 KB + ~29 KB + ~18 KB raw), Checkbox, and the table's
  localized strings (`intl`, ~62 KB raw).

## Follow-ups worth measuring (not done here)

- React Aria ships its strings for every locale it supports; its `optimize-locales-plugin` can keep only the chat's
  (en, ar, es) at build time. The cost: an app that wraps the chat in another locale gets React Aria's English for the
  few strings React Aria itself says (a popover's hidden "Dismiss", a table's sort announcements).
- tailwind-merge only merges an app's `classNames` with the built-in classes; a smaller merge (or none, documenting
  that an app's class is added after ours) would drop the largest single piece.
- `show_table` on React Aria's `Table` (grid navigation, selection) costs most of `ui.js`; a plain `<table>` in a
  focusable scroll region would meet K2 for a read-only table.
