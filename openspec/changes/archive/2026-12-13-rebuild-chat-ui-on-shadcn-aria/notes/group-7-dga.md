Group 7 (DGA preset): branch claude/chat-ui-dga-c933a8. Files: packages/chat/src/themes/dga.ts, test/theme-dga.test.ts,
test/theme-dga-contrast.test.ts, test/theme-dga.browser.test.tsx, scripts/check-build.mjs (DGA block after the /ui check),
knip.json (src/themes/*.ts entry), docs/more/chat-theme-dga.mdx, docs/reference/chat/dga.md (+ README row),
docs/more/chat-theming.mdx ("Write your own theme"), docs/_examples/chat/{theme-dga.tsx,theme-dga-extend.ts,own-theme.ts}.

For the integrator (other groups' files):
- Composer.tsx puts `wa:data-focus-within:field-ring` on the InputGroup, which also has `data-focus-within:input-underline`;
  both write box-shadow, so one hides the other. Under DGA the 2 px underline must show (browser test asserts it).
  Fix: combine them in one utility, or drop field-ring when size.inputUnderline > 0.
- InputGroupButton adds `wa:shadow-none`, which may beat focus-ring's box-shadow (the 1 px gap); the browser test asserts the gap on Send.
- Send/Stop use `wa:rounded-pill`: under DGA they are circles, DGA buttons are 4 px. Use rounded-control, or a token.
- DGA's underline animates by clip-path from the centre (0.2 s); the chat can only transition its colour.
- apps/docs/scripts/check-docs.mjs OPTION_TYPES has no DgaThemeOptions row (not my file).
- No contrast helper existed; the contrast test carries its own WCAG luminance function.
