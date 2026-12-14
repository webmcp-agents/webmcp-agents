Group 6 (catalog) hand-over, branch claude/chat-ui-catalog-8ee385.

Integrator:
- Biome no-hooks `includes`: packages/chat/src/ui/components/*.tsx (all nine files: shared, ask-choice, ask-confirmation, ask-form, show-list, show-card, show-table, show-details, show-notice).
- Shared files touched: src/primitives/checkbox.tsx (added CheckboxGroup export, additive); packages/testing/src/fake-user.ts (user.answer clicks the option's / yes-no field's <label>, since RAC keeps the input clipped out of hit testing).
- examples/ecommerce/e2e/ask-shipping.spec.ts (8.3): `getByRole("group", { name })` -> `getByRole("radiogroup", { name })`; `radio.check()` will hit the clipped RAC input: click the label text instead (or check({ force: true })).
- `.wa-chat__button` legacy rule (shared with ToolCallCard/DownloadCard) still applies to catalog buttons (min-block-size, padding) until those are rebuilt and the rule goes.
- The select popover in ask_form needs ChatPortal (group 3) to land inside .wa-chat.
- show_table is RAC's grid: no <caption>; the title is a <p> naming the table (aria-labelledby). Tests updated.
