---
description: "Every failure the chat can explain, as a code: what the person reads comes from the catalog by code, never from a server's English."
---

# Chat error codes

A failure reaches the chat as a code, and the chat shows the catalog's text for it (`errors[code]`), so a page in any
language explains every failure, and a 0.4.0 server (which sends fewer codes) still gets translated text. The English
`error` text travels too, for callers that are not the UI. A code the catalog does not have (or none) reaches the chat
as `unknown`, or `busy` for the server's `unavailable`.

## Import

```ts
import type { ChatErrorCode } from "@webmcp-agents/client/chat";
```

## Example

```ts
const { error } = useAgentChat({ messages: es, locale: "es" });
const code: ChatErrorCode | undefined = error?.code;
// error?.text is es.errors[code]: "rate_limited" for a 429,
// "unknown" for a server-only code such as "forbidden_origin"
```

## Options

`ChatErrorCode` is one of these codes, each a key of the messages' `errors`, and where each comes from:

| Code | When | English |
|---|---|---|
| `chat_disabled` | the endpoint has no model configured (503 `chat_disabled`) | "Chat isn't configured on this site." |
| `rate_limited` | 429, from the endpoint or the model provider | "You're sending messages too fast. Try again in a minute." |
| `daily_limit` | 503 with `reason: "daily_budget"`, or 429 with `Retry-After` over an hour | "This demo has reached its daily limit. Try again tomorrow, or try the on-device assistant." |
| `bad_request` | 400, 413, 415 | "The assistant couldn't read this conversation. Start a new chat." |
| `network` | `fetch` threw, or the stream broke | "Couldn't reach the assistant. Check your connection and try again." |
| `session` | 401 `session_required` after the retry | "Couldn't start a chat session. Reload the page and try again." |
| `unknown_model` | the page's `model` names no model in the server's manifest (sending is off, and the console lists the server's models), or the server answered 400 `model_not_allowed` | "This chat asks for a model the site doesn't offer." |
| `busy` | any other 503 (and the server's `unavailable`); a model provider's 5xx mid-stream | "The assistant is busy. Try again in a moment." |
| `provider_auth` | the model provider answered 401 or 403: it rejected the server's key (in the chat, and in dictation, read-aloud and voice mode, whose endpoints answer it as 424) | "The AI provider rejected the server's API key, so the assistant can't answer right now." |
| `model_unavailable` | the model provider does not offer the configured model: a 404, or a 400 "Unsupported model" / `model_not_found` (HUMAIN Node) | "The AI provider doesn't offer the model this site is set to use." |
| `provider_limit` | the model provider account hit a usage cap or ran out of credits (402, `insufficient_quota`, Node's `weekly_cap_exceeded`…) | "The AI provider account has reached its usage limit, so the assistant can't answer right now." |
| `request_too_large` | the model provider answered 413: the conversation is over its limits | "This conversation is too large for the AI provider. Start a new conversation or try again in a moment." |
| `max_steps` | the run reached its step limit before answering | "The assistant stopped at its step limit before finishing. Try again to let it continue." |
| `aborted` | the run was stopped (`agent.invoke`, `useWebAgent`) | "The agent run was aborted." |
| `run_failed` | the adapter threw | "The agent run failed." |
| `microphone_blocked` | the browser or the person refused the microphone | "Microphone access is blocked. Allow it in the browser's site settings, then try again." |
| `microphone_missing` | no microphone is connected | "No microphone was found. Connect one and try again." |
| `microphone_insecure` | the page is not a secure context (no https) | "Dictation needs a secure page (https)." |
| `microphone_failed` | any other capture failure | "The microphone couldn't start. Try again." |
| `voice_not_configured` | a voice endpoint has no provider key (503, or its GET says `enabled: false`) | "Voice isn't set up on this site." |
| `voice_language_unsupported` | the transcriber does not recognise the dictation's language | "Dictation doesn't support this language here." |
| `voice_needs_webgpu` | the speech model needs WebGPU (Voxtral Realtime) and the browser has none | "This speech model needs WebGPU, which this browser doesn't have." |
| `voice_unavailable` | the browser cannot run the voice engine at all | "Speech recognition isn't available in this browser." |
| `voice_mode_unavailable` | the server offers voice mode and the page cannot load its realtime provider's package | "Voice mode isn't available on this page." |
| `voice_limit` | a phrase was over the endpoint's limit (413) | "That was too long to transcribe at once. Pause between sentences." |
| `voice_not_heard` | a dictation ended without a single word (too quiet, too short, nothing recognised) | "I didn't catch anything. Speak a little louder or closer to the microphone." |
| `voice_failed` | any other voice failure (the provider, the model); a refused key or a used-up account is `provider_auth` / `provider_limit` | "Voice failed. Try again." |
| `speech_language` | no voice of the speaker speaks the reply's language (read-aloud) | "No voice here can read this language aloud." |
| `speech_too_long` | the speech endpoint refused a text over its limit (413) | "That passage is too long to read aloud at once." |
| `speech_failed` | read-aloud's synthesis failed (the voice would not load, no audio, audio that would not decode) | "The reply couldn't be read aloud. Try again." |
| `unknown` | anything else: another status, a model error with no category, no code | "Something went wrong. Try again." |

## Returns

The chat's `error.code` is always a `ChatErrorCode`: the code itself when the catalog has it; `unknown` or `busy` for a
server-only code; `unknown` for anything else.

## Notes

- **Server-only codes** (`forbidden`, `method_not_allowed`, `server_error`, `forbidden_origin`, `unavailable`) are not
  catalog keys: the person reads `unknown` (or `busy` for `unavailable`), since there is nothing different for them to
  do.
- **Derived on the page.** The server adapter reads the code from the status and the body, as 0.4.0 did, so a 0.4.0
  server needs no change.
- **A model error mid-stream** arrives as `Error [<code>]: <sentence>` (the agent server's
  [stream error](../../server/create-web-mcp-agent-server.md)): the code picks the catalog's text, the English sentence is
  `error.message`. A development server adds a second line, the provider's status and message (and `Did you mean
  <id>?` when the model is not offered), which the chat shows under the text as `error.detail`. An older server's
  text has no prefix: it reads as `unknown`.
- **Not the UI.** `agent.invoke` rejects with an `Error` whose `message` is the English text and whose `code` is the
  code; `useWebAgent`'s `error` has both; an abort is a standard `AbortError`.
- **`max_steps`** is the one new visible message of 0.5.0: before, a turn cut short by the step limit just stopped. Try
  again resumes it.
- The text for the model (a tool not on the page, the tool budget, a 500's message) is the
  [agent server's](../../server/create-web-mcp-agent-server.md) own, in English.

## See also

- [`ChatMessages`](./chat-messages.md), `errors`
- [`useAgentChat`](./use-agent-chat.md), `error.text`
- [Adapter types](../adapter-types.md), the `error` part
