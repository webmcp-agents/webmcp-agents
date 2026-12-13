# Group 3 (shell, messages, composer): hand-over

Commit 08f2f6e on claude/chat-ui-shell-9440e5 (not pushed). Typecheck of packages/chat passes; no test suite was run.

Biome `includes` (no-state-hooks override): AgentChat.tsx, dock.tsx, MessageList.tsx, Text.tsx, Suggestions.tsx,
AdapterSwitcher.tsx, ModelPicker.tsx, DownloadCard.tsx, Working.tsx (Composer.tsx already listed).

Shared files touched (additive): customize/types.ts, customize/en.ts, locales/ar.ts, locales/es.ts
(conversation.youSaid / assistantSaid, UX M1); primitives/progress.tsx (`indicatorProps`, so `progressBar` is written).

Hook names follow konsistent's chat-component-has-hook: the shell hook is hooks/use-agent-chat.ts (`useChatShell`),
not use-chat-shell.ts as tasks.md 3.1 says.

Integrator:
- Panel, launcher, dock, resize, sheet and composer layout rules stay in src/chat.css (calc/min/@starting-style/media
  queries); they need a home.
- `.wa-chat__bubble` rules are gone; group 4's nested bubble keeps `.wa-chat__tool .wa-chat__nested .wa-chat__bubble`.
  `.wa-chat__button`, `.wa-chat__link`, `.wa-chat__sr` kept (shared).
- v060-compat vs no-hardcoded-strings: new parts `workingSpinner`, `tooltip` render only while working / on hover.
- hooks/use-message-list.ts imports `delegateAnswer` from components/ToolCallCard (group 4).
- Voice control is not offered while the adapter is unavailable; the textarea is readOnly + aria-disabled, never
  disabled; Send is aria-disabled (Playwright won't click it while so).

UX rows not done: S2 (F6), S3 (44 px coarse target: needs a token), S5 (sheet peek), S6, S7, S9, S14, M6, M12 (string or
slot-prop changes), C3 (Send + voice side by side changes documented behaviour).
