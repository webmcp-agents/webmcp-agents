# Compatibility: a v0.7 conversation opened by a v0.6.0 chat (task 1.7)

A desk check of v0.6.0 (`1de0481`), read from `git show HEAD:packages/chat/src/...`, for the rollback case in the
Migration Plan: a tab whose `sessionStorage["web-agents:chat"]` was written by a v0.7 page, reloaded after the app is
pinned back to 0.6.0. Not run in a browser.

## How v0.6.0 restores a conversation

`useAgentSession` → `load(key)` (`session/use-agent-session.ts:79`): `JSON.parse` of the stored array, no shape check,
then `sessionReducer({ messages, status: "idle" }, { type: "stop" })`. `stop` cancels the calls in `OPEN`, which in
v0.6.0 is `["running", "awaiting-confirmation"]` (`session/reducer.ts:51`). Every other part is kept as stored.

## A `quote` part

- Restore: succeeds. The part is kept as is.
- `<AgentChat>`: `MessageList.visibleParts` keeps it (it only filters text, reasoning and tool parts), and the render
  map returns `null` for a type it does not know. The quote is invisible; the person's text shows as before.
- `useAgentChat` (custom UIs): `toUIPart` (`adapter/wire.ts`) has no case for it and falls into the tool branch, so
  the quote becomes a `dynamic-tool` part with no `toolName` or `toolCallId`, in `output-error` with
  `Error [interrupted]: …`. A custom UI shows a broken tool card per quote.
- The next message: the cloud adapter sends the whole history; the v0.6.0 schema is a closed union over
  `text | reasoning | tool`, so the request is refused with 400 and the chat shows the `bad_request` error. Every
  later turn fails the same way until the conversation no longer holds the quote: **New chat**, or closing the tab.
  Restore to before the quoted message also clears it.

## An `awaiting-answer` tool state

Only stored when the page went away while a catalog component waited (v0.7 itself turns it into a dismissed call on
load).

- Restore: succeeds, but `stop` does not cancel it (not in v0.6.0's `OPEN`), so the part stays `awaiting-answer`.
- `<AgentChat>`: `ToolCallCard` reads `STATUS[call.state]` (`components/ToolCallCard.tsx:93`), which is `undefined`
  for this state, then `status.data` → **TypeError during render**. The chat has no error boundary, so the error goes
  to the app's nearest boundary; with none, React unmounts the app's root. The page stays broken on every reload of
  that tab until its sessionStorage is cleared (closing the tab does it; New chat cannot be reached).
- `useAgentChat`: `toUIPart` writes it as `output-error` (`Error [interrupted]: …`) and `toolPhase` returns the raw
  state, so a custom UI sees an unknown phase but does not crash.
- The next message (where the UI survives): 400 from the v0.6.0 schema (unknown state), as for a quote.

## For the release notes

- Rolling back to 0.6.x: a tab with a conversation that holds a quote keeps failing to send ("bad request") until
  the person starts a New chat or closes the tab.
- A tab reloaded on 0.6.x while a chat question (catalog component) was waiting crashes the chat, and with it the
  page when the app has no error boundary, until the tab is closed. Advise apps that roll back to also change the
  chat's `storageKey`, which leaves the old conversation unread.

## Possible mitigation (not done in group 1; for the orchestrator / group 3)

v0.7 could store an `awaiting-answer` call as it would show after a reload (the persistence effect in
`useAgentSession` writes `state.messages` as they are, running calls included). Writing waiting calls as `cancelled`
would make the rollback crash impossible, but R-UI-6 wants the model told the call was *interrupted*, not cancelled
by the person, so it needs a marker v0.6.0 ignores (e.g. keep `state: "cancelled"` plus an `interrupted: true`
field the v0.7 reader turns back into a dismissed component). Group 3 owns that decision.
