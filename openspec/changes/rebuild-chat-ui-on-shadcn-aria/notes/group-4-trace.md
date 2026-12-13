# Group 4: thoughts, tool calls, sub-agents and confirmation

Branch `claude/chat-ui-trace-158c9b`. What the integrator needs, then the deviations.

## Files

- Components (add to the Biome D7 override's `includes`): `packages/chat/src/components/ToolCallCard.tsx`
  (`ToolCallCard`, the slot wrapper `ToolStep`, `ToolStepView`, `ConfirmPrompt`, `Result`, `TextBlock`, `NestedRun`),
  `packages/chat/src/components/Reasoning.tsx` (`Reasoning`, `ReasoningView`), `packages/chat/src/components/UICall.tsx`.
- Hooks: `src/hooks/use-tool-call-card.ts` (`useToolCallCard`; the konsistent rule wants the file named after
  `ToolCallCard`), `src/hooks/use-reasoning.ts` (`useReasoning`, `reasoningTitle`), `src/hooks/use-uicall.ts`.
- React-free helpers: `src/lib/tool-step.ts` (`toolLabel`, `delegateAnswer`, `stepTitle`, `isDeclined`, `inputText`,
  `resultText`, `maskedSegments`, `nestedSteps`, `findParked`, `toStep`…). `ToolCallCard.tsx` re-exports `toolLabel`
  and `delegateAnswer` (MessageList, read-aloud and tests import them from there); `session/confirm-controls.ts` now
  imports `toolLabel` from the lib (no cycle through the component).
- Tests: `test/tool-step.test.ts`, `test/use-tool-call-card.test.ts`, `test/use-reasoning.test.ts` (Node);
  `test/tool-call.browser.test.tsx`, `test/reasoning.browser.test.tsx` (browser). Updated: `v060-compat` (order list +
  `TRACE_PARTS` allowed), `confirm-in-chat` (one new test: Enter on Confirm + focus after; no selector had to change),
  `agent-session` (row titles), `no-hardcoded-strings` (a failed call in the walk, JSON args in `ALLOW`, primitive
  inner `data-slot` elements accepted inside a part).

## Wiring the integrator adds

`MessageList.tsx` (group 3's file): render the built-in thoughts row by default.

```tsx
import { Reasoning } from "./Reasoning";
// drop `const Reasoning = ctx.components.Reasoning;` (the component handles components.Reasoning itself)
const visible = visibleParts(message, true);
// in visibleParts: `if (p.type === "reasoning") return reasoning;` (an empty part while streaming is the "Thinking" line;
// the component renders nothing for an empty part that is not streaming)
) : p.type === "reasoning" ? (
  // biome-ignore lint/suspicious/noArrayIndexKey: parts of one message, only appended to
  <Reasoning key={i} text={p.text} streaming={streaming && i === visible.length - 1} />
```

`AgentChat.tsx` (group 3's file), UX T2: find a call parked inside a sub-agent and announce it by its label.

```tsx
import { findParked, toolLabel } from "../lib/tool-step";
const parked = findParked(last?.parts);
const announcement = parked ? t(parked.confirm ? "live.waitingToConfirm" : "live.waitingForYou", { tool: toolLabel(parked.name) }) : "";
```

Then `confirm-in-chat.browser.test.tsx`'s two announcement expectations become `toolLabel(name)` instead of `name`
(`"the wait is announced once, politely"` and `"a wait that is not a confirmation …"`). T13 (`subagent.working` /
`subagent.finished` in the announcer) is the shell's too: not done.

The sentinel test (`no-hardcoded-strings`) excludes `reasoning` from the parts that must render; once the line above
is in, the walk can include a reasoning part and drop that exclusion. It also expects `toolTrigger`, `toolIcon`,
`toolDetail`, `copyButton`, `toolError`, `subagentSteps`: all render in its walk now.

## Part mapping (D15)

`toolCard` = the collapsible (`data-state`, `data-status`, `data-agent`) > `toolHead` (a `<div>`) > `toolTrigger`
(the RAC button, `aria-expanded`) > the trace line: `toolIcon`, `toolName` (the title sentence), `toolState` (the old
chip word, `aria-hidden`: the title says it). Open: `toolDetail` > `toolPrompt` (`toolPromptText`, `showOnPage`,
`toolActions` > `toolConfirm`, `toolDecline`), the input code block (`copyButton`, `toolInput` on the `<pre>`), the
nested run (`subagent` > `subagentSteps`), the result code block (`toolError` on its frame when failed, `copyButton`,
`toolOutput` on the `<pre>`; or `components.ToolResult`). Thoughts: `reasoning` > `reasoningTrigger` >
`reasoningTitle`; `reasoningText`. `toolOutput` and `toolInput` sit on the `<pre>` so their `textContent` is the text
alone (the old tests read `.wa-chat__tool-result`'s text).

## Deviations

1. Confirm and Decline are plain native `<button>`s with `buttonVariants` classes (plus hover / active /
   focus-visible utilities), not the `Button` primitive. React Aria's `usePress` calls `preventDefault` on Enter and
   Space keydown/keyup for a `type="button"` (except Enter on macOS) and only calls `onPress`, so no trusted click
   reaches core's `click` listener: keyboard confirmation would silently break on Linux and Windows. D17's premise
   holds for the mouse only. The new confirm-in-chat test (Enter on the focused Confirm) guards it.
2. Titles use the foundation's `step.*` keys, not the older `trace.*` set (the `step` group covers every state).
3. Shared files touched, additive: `customize/types.ts`, `customize/en.ts`, `locales/ar.ts`, `locales/es.ts` gain
   `step.declined` ("You declined {tool}") and `tool.hidden` ("hidden"); `tool.showOnPage` changes value to "Show on
   page" (ar "أظهِر في الصفحة", es "Mostrar en la página"), per UX T3. `primitives/code-block.tsx`: the copy button's
   live region gets `data-slot="code-block-copy-status"` (so the sentinel can tell it is a primitive's own element).
4. Task 4.1's `components/steps.tsx` render function was not made: konsistent would demand a `use-steps.ts`, and the
   exported `Reasoning` already takes exactly what MessageList's branch has.
5. Declined is detected from core's decline sentence ("the user declined") in the call's error; a page that rewrote
   that text would see "was cancelled".
6. Masked values: only the redactor's default token `[REDACTED]` is drawn as dots; a page that configured another
   token sees it as is.

## UX rows not done

- T9 (short accessible names): `confirmProps` / `declineProps` carry `aria-label` "Confirm Place order: …", and
  confirm-in-chat asserts it, so the names stay; Confirm and Decline now also have `aria-describedby` → the question.
- T11's forced-colors border (`Highlight`) needs a rule in `tokens.css` (shared); the start accent bar is in.
- T1's "or to the composer if the run continues": focus always goes to the row's trigger.
- T2 / T13 live in `AgentChat.tsx` (see wiring above).
- Not verified in a browser: by the brief, only the typecheck ran. No test was run.
