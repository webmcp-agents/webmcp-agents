# Group 2: Human in the loop (handoff)

## 1. Tasks

- 2.1 done: core accepts a trusted click on a `data-web-agents-confirm` / `data-web-agents-decline` marker inside
  `[data-web-agents-ui]` naming the waiting tool; exports only the two attribute names (from the index); a marker
  click never sets `userClickedAt`. Tests in `packages/core/src/confirm.browser.test.ts` (confirm, decline, scripted
  `click()` + dispatched click, marker outside library UI, marker for another tool, Enter and Space, decline by
  keyboard, a Confirm click does not let `supersedeWaiting` cancel another waiting call).
- 2.2 done: the gate's `park` carries `confirm: true`; `waitingForUser` (confirm test) and a paused declarative form
  (`visuals.browser.test.ts`) assert it absent. `visuals.ts`'s `log` copy of the gate's park carries it too.
- 2.3 done: `CONFIRM_SHOWN_TIMEOUT_MS` (120 s). Fake-timer tests: shown, not shown, hidden panel, marker for another
  tool / outside UI, panel closed after 10 s; a real-timer test for typing / wheel inside library UI vs a page click.
- 2.4 done: nothing new was needed in `visuals.ts` beyond the log field: the gate resolving already plays the press
  (`agentCursor.click()` only animates, dispatches nothing) and a rejection already unparks. Two browser tests in
  `visuals.browser.test.ts` (execute once + page handler 0; decline: not run, cursor leaves).
- 2.5 deferred (size budget; the added core code is ~40 lines in `confirm.ts`, all in the main entry).
- 2.6 done: card buttons, `confirmProps`/`declineProps` on `ToolCard` and `useAgentChat().toolPhase()`, strings in
  en/ar/es, parts in `CHAT_PARTS`, live announcement. Tests: new `test/confirm-in-chat.browser.test.tsx`, plus the
  sentinel test (`test/no-hardcoded-strings.browser.test.tsx`) now drives a real gated park so the new parts and
  strings are covered.
- 2.7 done: the confirmation line of `DEFAULT_SYSTEM_PROMPT` reworded; there was no snapshot test, so a new
  `test/system-prompt.test.ts` pins the line with an inline snapshot. `docs/reference/chat/system-prompt.md` updated.
- 2.8 partly: block edited (`registry/default/agent-tool/agent-tool.tsx`). Copy to `examples/nextjs` skipped (brief);
  `registry.json` needs `button` (pending edit below).
- 2.9 done: `user.confirmInChat(tool)`, `user.declineInChat(tool)`; kit test in `packages/testing/test/kit.browser.test.tsx`.
- 2.10 done: see files. Docs check not run.
- 2.11 written, not run: `examples/ecommerce/e2e/confirm-in-chat.spec.ts`.
- 2.12 deferred (orchestrator).

Nothing was run except the three typechecks (section 5).

## 2. Files

Created: `packages/chat/src/session/confirm-controls.ts`, `packages/chat/test/confirm-in-chat.browser.test.tsx`,
`packages/chat/test/system-prompt.test.ts`, `docs/more/ask-the-person.mdx`, `docs/reference/core/confirm-attributes.md`,
`docs/_examples/shared/reference/core/confirm-attributes.ts`, `docs/_examples/chat/confirm-tool-card.tsx`,
`docs/_examples/testing/confirm-in-chat.browser.test.tsx`, `examples/ecommerce/e2e/confirm-in-chat.spec.ts`, this note.

Changed: `packages/core/src/{confirm.ts, events.ts, visuals.ts, index.ts, confirm.browser.test.ts, visuals.browser.test.ts}`;
`packages/chat/src/{agent.ts, chat.css, components/AgentChat.tsx, components/ToolCallCard.tsx, customize/en.ts,
customize/parts.ts, customize/types.ts, locales/ar.ts, locales/es.ts, server/system-prompt.ts, session/reducer.ts,
session/run-agent.ts, session/use-agent-chat.ts, session/use-agent-session.ts}`,
`packages/chat/test/no-hardcoded-strings.browser.test.tsx`; `packages/testing/src/{fake-user.ts, test.ts}`,
`packages/testing/test/kit.browser.test.tsx`; `registry/default/agent-tool/agent-tool.tsx`;
docs: `build/confirm-before-it-runs.mdx`, `concepts/tool-lifecycle.mdx`, `more/meta.ts`, `more/shadcn-chat-blocks.mdx`,
`reference/core/{README.md, confirmation-unavailable-error.md, define-web-tool.md, on-agent-event.md, ui-host-attr.md,
waiting-for-user.md}`, `reference/react/use-web-tool.md`, `reference/testing/user.md`,
`reference/chat/{agent-chat.md, chat-components.md, chat-messages.md, chat-parts.md, system-prompt.md, use-agent-chat.md}`,
`_examples/shared/reference/chat/use-agent-chat.tsx`, `_examples/testing/app/checkout.tsx` (description wording);
`examples/ecommerce/src/webmcp-agents/hooks/use-checkout.ts` (description + header comment).

## 3. Public surface (exact)

### Attributes (core, `packages/core/src/confirm.ts`, exported from `@webmcp-agents/core`)

```ts
export const CONFIRM_ATTR = "data-web-agents-confirm";   // value: the waiting tool's id
export const DECLINE_ATTR = "data-web-agents-decline";   // value: the waiting tool's id
```

Accepted only when: `e.isTrusted`, a `click` (window capture listener of the gate), the first marker in
`composedPath()` has a `[data-web-agents-ui]` element at or above it in the path, and its value === the waiting tool
id. A marker carrying both attributes declines. A marker click (any tool, in or out of UI) never sets `userClickedAt`
and never counts as "moved on" (pointerdown ignored). Decline rejects with
`WebToolError("cancelled", '"<tool>" was waiting for the user\'s confirmation; the user declined. Do not call it again unless they ask.')`.
No click is dispatched on the page control; the chat click is not swallowed.

### `park` event

```ts
| { type: "park"; tool: string; prompt: string; confirm?: true }   // confirm: only from the gate
```

### Timeouts (`confirm.ts`, not exported from the index)

`CONFIRM_TIMEOUT_MS = 10_000` (unchanged), `CONFIRM_SHOWN_TIMEOUT_MS = 120_000` (new). At 10 s, and every 300 ms
(`RECHECK_MS`) after, the gate keeps waiting while a visible (`checkVisibility({ visibilityProperty: true })`)
`[data-web-agents-ui] [data-web-agents-confirm]` with value === tool exists, up to 120 s from the start; otherwise it
rejects `needs_user` "… within <elapsed rounded> s". Elapsed is measured with `Date.now()` (fake-timer friendly).

### `confirmProps` / `declineProps` (chat)

```ts
// packages/chat/src/session/confirm-controls.ts
export interface ConfirmProps { type: "button"; "data-web-agents-confirm": string; "aria-label": string }
export interface DeclineProps { type: "button"; "data-web-agents-decline": string; "aria-label": string }
export interface ConfirmControls { confirmProps: ConfirmProps; declineProps: DeclineProps }
export function confirmControls(part: ToolPart, t: Translate): ConfirmControls | undefined
```

Present only for a part with `state === "awaiting-confirmation" && part.confirm`. Value = `part.name`;
aria-labels = `t("tool.confirmLabel" | "tool.declineLabel", { tool: toolLabel(part.name), prompt: part.prompt ?? t("tool.confirmOnPage") })`.
Where they come from:
- `ChatComponents["ToolCard"]` props gain `confirmProps?: ConfirmProps; declineProps?: DeclineProps` (spread by
  `ToolCallCard` as `{...controls}`).
- `useAgentChat().toolPhase(part)` → `ToolPhase` gains `confirmProps?` / `declineProps?`.
- `WebAgentStep` gains `confirm?: true`; the tool part gains `confirm?: true` (pending edit, types.ts);
  reducer `toolPhase` action gains `confirm?: true` (kept only with `awaiting-confirmation`; cleared on
  done / error / cancelled).

A custom chat must put `data-web-agents-ui` on its root (documented; the registry `agent-chat` block already has it).

### Strings (`ChatMessages`)

| key | type | en | ar | es |
|---|---|---|---|---|
| `tool.confirm` | string | Confirm | تأكيد | Confirmar |
| `tool.decline` | string | Decline | رفض | Rechazar |
| `tool.confirmLabel` | `Message<{ tool; prompt }>` | Confirm {tool}: {prompt} | تأكيد {tool}: {prompt} | Confirmar {tool}: {prompt} |
| `tool.declineLabel` | `Message<{ tool; prompt }>` | Decline {tool}: {prompt} | رفض {tool}: {prompt} | Rechazar {tool}: {prompt} |
| `live.waitingToConfirm` | `Message<{ tool }>` | Waiting for you: {tool}. Confirm or decline here or on the page. | بانتظارك: {tool}. أكّد أو ارفض هنا أو على الصفحة. | Esperándote: {tool}. Confirma o rechaza aquí o en la página. |

Changed value: `trace.confirmTitle` en "Waiting for your confirmation" (was "Confirm on the page"), ar "بانتظار تأكيدك",
es "Esperando tu confirmación" (the registry block's title now sits above buttons).
`<AgentChat>` announces `live.waitingToConfirm` for a gated park, `live.waitingForYou` for any other.

### Parts (`CHAT_PARTS`, after `showOnPage`)

`toolActions` (row, class `wa-chat__confirm-actions`), `toolConfirm`, `toolDecline` (class `wa-chat__button`,
Confirm has `data-primary`). CSS: `.wa-chat__confirm` gains `flex-wrap: wrap`; new `.wa-chat__confirm-actions`. No new tokens.

### Testing kit (`FakeUser`, the `user` fixture)

```ts
confirmInChat(tool: string): Promise<void>;
declineInChat(tool: string): Promise<void>;
```

Waits up to 2 s for a visible marker button inside library UI, then a `userEvent.click` (trusted); else throws
`user.confirmInChat("<tool>"): the chat shows no Confirm for "<tool>" …`.

### System prompt line

`- Some tools pause for the user to confirm (orders, payments, bookings, deletions). The user confirms or declines on the page or in this chat; you can't confirm for them. If a result says it is still waiting or needs the user, tell them to confirm on the page or in the chat; never claim it succeeded. If they declined, don't call it again unless they ask.`

## 4. Choices and deviations

- Constant names `CONFIRM_ATTR` / `DECLINE_ATTR` (design.md named none), after `UI_HOST_ATTR`.
- The spec says a marker in the page's own markup "keeps waiting". v0.6.0 would treat a trusted page click as "clicked
  elsewhere" and cancel; so any marker click (in or out of UI) is excluded from the walk-away rule and from
  `userClickedAt`. A page control that itself carries a marker still confirms as a page click.
- 120 s rule rechecks every 300 ms past 10 s, so closing the panel mid-wait gives up within ~300 ms (not only at the
  10 s mark). The error says the real elapsed seconds.
- Card buttons go away when the call's state leaves `awaiting-confirmation`, i.e. when the result arrives. After a
  page confirm with a slow `execute`, they stay until then (clicking them does nothing: the gate is done). No new core
  event was added for "gate resolved".
- `confirmProps` types live in `session/confirm-controls.ts` (not types.ts, which group 6 owns).
- A new parts trio (`toolActions`, `toolConfirm`, `toolDecline`) instead of two, so the button row is targetable.
- The live region gets a new string rather than rewording `waitingForYou`, which still covers non-gate waits.
- `docs/more/ask-the-person.mdx`: second section is `## Answer a question in the chat`, a two-line stub for group 3.
- The e2e mocks `/api/chat` with `page.route` (GET ready, POST a hand-written UI message SSE stream), so it needs no key.

## 5. Unverified or fragile

- No test run. Typechecks: core, chat and testing fail only on (a) the pending `confirm?: true` field on the tool
  part (5 sites: AgentChat.tsx, ToolCallCard.tsx, confirm-controls.ts, reducer.ts, run-agent.ts) and (b) group 6's
  `server/models.ts` (`@ai-sdk/elevenlabs`, `@ai-sdk/deepgram` not installed yet). Nothing else.
- `confirm.browser.test.ts` fake-timer tests fake `Date` plus timers and switch back to real timers mid-test in the
  "40 s" case; the keyboard test relies on Enter / Space on a focused `<button>` producing a trusted click via
  Playwright.
- `no-hardcoded-strings.browser.test.tsx`: the run now calls a real `pay_now` gate (page button "Pay now") and clicks
  `toolConfirm`; ALLOW gained "Pay now", `Click "Pay now" to confirm`, "Paid.". It must still see every CHAT_PARTS
  entry; the new three are rendered there.
- RTL test in `confirm-in-chat.browser.test.tsx` asserts Confirm sits right of Decline.
- E2E: the SSE shape (`start` / `start-step` / `tool-input-available` / … / `[DONE]`) matches `adapter/wire.ts`
  `sseChunks` + `readParts`; on Pixel 7 the open panel may cover the page button, which is fine (never clicked). If
  the chat starts open on mobile the spec skips the launcher click. The ecommerce chat may need a session: the route
  mock answers every POST, so a `session_required` path never triggers.
- `docs/_examples/testing/confirm-in-chat.browser.test.tsx` uses `mount` + `renderChat` together, and
  `mockAdapter([toolCall("place_order"), text(…)])`.
- `generate-partials.mjs` must run: `docs/reference/testing/user.md` changed (testing-reference partial).
- `docs/examples/nextjs.mdx:90` says checkout "parks: "Confirm on the page"" (the old block title). Not my file.

## 6. Dependencies

None.

## 7. Pending edits in others' files

1. `packages/chat/src/types.ts` (group 6), in `AgentPart`'s `type: "tool"` member, right after `prompt?: string;`:

   ```ts
         /**
          * While `awaiting-confirmation`: core's confirm gate is the one waiting (its `park` said `confirm: true`), so the
          * chat offers Confirm and Decline (`confirmProps` / `declineProps`). Absent for any other wait.
          */
         confirm?: true;
   ```

2. `packages/chat/src/index.ts` (group 6), next to the `useAgentChat` type exports:

   ```ts
   export type { ConfirmControls, ConfirmProps, DeclineProps } from "./session/confirm-controls";
   ```

3. `registry/registry.json`, the `agent-tool` item: `"registryDependencies": ["trace", "code-block", "item", "button"]`.

4. Copy the block: `cp registry/default/agent-tool/agent-tool.tsx examples/nextjs/components/web-agents/` (deferred by brief).

5. `docs/examples/nextjs.mdx` line 90: `which parks: "Confirm on the page"` → `which parks with Confirm and Decline on its
   card`, and `Click **Place order**.` → `Click **Confirm** in the chat, or **Place order** on the page.`
   (optional: describes the old block title).

6. `apps/docs/scripts/check-docs.mjs` `OPTION_TYPES`: none needed (no new option bag).

## Fix pass (tests)

- core `confirm.browser.test.ts` "keeps waiting while the person types…": test bug. `setup().box` is the fixture's wrapper, so the textarea and scroller sat outside `[data-web-agents-ui]` and the click counted as "clicked elsewhere". They now go inside the UI element. The gate is unchanged.
- chat `reducer.ts` `tool-result`: a result whose `isError` text is a cancellation (`isCancelled`) is now state "cancelled", not "done". The cloud adapter and wire already send `tool-error` here, so production was right. The kit's `mockAdapter` and custom adapters send `tool-result`, so their declined cards read "done" (R-HITL-3).
- chat `confirm-in-chat.browser.test.tsx`: the expected aria-labels now come from `toolLabel(name)`, since the unique id is read as words ("Place order 1"). Registrations are undone in `afterEach`, so a failing test leaks nothing.
- docs-examples "the person declines in the chat" passes only after `@webmcp-agents/chat` is rebuilt: it reads `dist`.
