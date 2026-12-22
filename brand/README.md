# Brand

The mark is the letters W and A and the agent cursor, read left to right: **W A ▸**.

- The W and the A share one stroke. A thin slit runs down that stroke, so each letter stays whole and the two never
  merge into a zigzag.
- The A has a bar, so the last peak can only be an A.
- The cursor is the arrow the library draws on a page (`ARROW_PATH` in `packages/core/src/cursor.ts`). It stands on the
  baseline and leans on the A's leg across the same slit that parts the W and the A.
- Every stroke leans 23°, the angle of the cursor's own edges, which is why the cursor sits flush against the A.

## Files

| File | What it is | Use it for |
|---|---|---|
| `mark-light.svg`, `mark-dark.svg` | the mark alone, 135.07 × 48.91 | anywhere the name is already written next to it |
| `logo-light.svg`, `logo-dark.svg` | the mark and the name on one line | READMEs, slides, press |
| `icon.svg` | the small-size cut on a rounded dark tile, 32 × 32 | favicons |
| `avatar.svg` | the mark on a full-bleed dark square, 512 × 512 | app icons and avatars (the platform rounds the corners) |
| `github-avatar.svg`, `github-avatar.png` | the mark in ink on a paper square, 512 × 512 | the GitHub organization's picture |
| `social-preview.svg`, `github-social-preview.png` | the logo and the pitch in ink on paper, 1280 × 640 | the repository's social preview |
| `og.svg` | the site's social card, 1200 × 630 | `apps/docs/public/metadata/og.png` |

`light` and `dark` name the background a file is for: `-light` is dark ink for a light page, `-dark` is light ink for a
dark page.

## Colours and type

| | |
|---|---|
| Ink | `#171717` |
| Paper | `#fafafa` |
| Night (tiles and cards) | `#0a0a0a` |
| Muted text on night | `#a3a3a3` |

The name is set in IBM Plex Sans 600, the site's typeface: "WebMCP" in full colour and "Agents" at 55% opacity. In
every SVG here the letters are outlines, so no file needs the font. On the landing page the cursor alone takes the
agent colour (`--agent` in `apps/docs/landing.css`); everywhere else the mark is one colour.

## Small sizes

The mark is nearly three times as wide as it is tall, so below about 48 px it does not fit a square. `icon.svg` is the
cut for that: the W on one line and the A with its cursor on the next. There the W is a plain W, without the slit.

## Rules

- Keep clear space of at least the A's bar height (a fifth of the mark's height) on every side.
- One colour at a time: ink on paper, or paper on night. Do not outline it, tilt it, or put a shadow under it.
- Do not move the cursor, drop the slit, or redraw the letters in a typeface.
- Do not go under 16 px tall for the mark; use `icon.svg` instead.

## Where the site uses it

| On the site | File | Made from |
|---|---|---|
| landing header and footer | `apps/docs/components/ui/opendesigns-logo.tsx` | the paths in `mark-*.svg` |
| docs header, docs social cards | `apps/docs/public/logo.svg` | `mark-*.svg` with `fill="currentColor"` |
| `favicon.svg`, `favicon.ico` (16, 32, 48), `favicon-16x16.png`, `-32x32`, `-96x96` | `apps/docs/public/`, `apps/docs/public/metadata/`, `examples/nextjs/app/favicon.ico` | `icon.svg` |
| `apple-touch-icon.png` (180), `android-chrome-192x192.png`, `-512x512` | `apps/docs/public/`, `apps/docs/public/metadata/` | `avatar.svg` |
| `og.png` | `apps/docs/public/metadata/` | `og.svg` |

A PNG is a raster of the SVG named beside it at the size in its name. To change the mark, change the SVGs and the two
path constants in `opendesigns-logo.tsx` together, then render the PNGs again with any SVG renderer.

## GitHub

GitHub's pictures are the light version, ink on paper, and are uploaded by hand; nothing in the repository sets them.

- Organization picture: `github-avatar.png` (Organization settings, Profile picture).
- Repository card: `github-social-preview.png` (Repository settings, Social preview).
