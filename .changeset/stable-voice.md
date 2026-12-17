---
"@webmcp-agents/core": patch
"@webmcp-agents/client": patch
"@webmcp-agents/server": patch
---

Voice is stable: every turn is handled, or fails with a message the person sees.

- Voice mode (hosted realtime): the session's tool list follows the page after a navigation; a call with a parameter the tool does not have is refused with its real parameters; a spoken answer to an `ask_*` question no longer triggers a second reply; only words spoken after a question appeared answer it, and noise never does; questions still waiting when the session ends are cancelled; provider errors (rate limits, quota, a refused key) and untranscribed turns are shown; the server's transcription settings are no longer replaced by the page; a voice turn clears an earlier error, and Retry is hidden while voice mode runs; starting voice mode stops a typed reply still streaming; a failed first start ends with a message and can be retried; the agent can no longer hang up on its own after finishing a task (only after the person says goodbye); two replies in one turn (a confirm line, then the words after the click) are separate paragraphs instead of running together; a call waiting for the person (a confirmation, a chat question) no longer holds back the replies to other tools, so the agent answers a change of mind while an order waits for its click; an OpenAI account out of credit ends with `provider_limit` instead of a generic failure; why a session ended goes away at the next click or Escape instead of staying until voice mode starts again. Sub-agents' work is now reachable by voice: a hosted session cannot hand a task to a sub-agent, so it gets their tools and instructions itself (an orders sub-agent's list_orders, open_order).
- Dictation: each phrase request times out (`timeoutMs`, 20 s) and is retried once on a network or server error; a failed phrase no longer drops the phrases already sent; Send while dictating waits for the last words; a dictation that heard nothing says so (`voice_not_heard`); a thinking pause no longer splits a sentence; a microphone that stops or an audio context the browser keeps paused is an error, not silence; dictation stops read-aloud.
- Read-aloud: each sentence's request times out after 15 s, and a reused player resumes a suspended audio context.
- Chat: with the chat docked on the left, opening a Radix / shadcn / vaul dialog no longer moves the page twice as far right (the scroll lock copied the dock's margin into the body's padding).
- Server: transcription retries a failed provider call once.
- `localStorage["web-agents:voice-debug"] = "1"` records every voice event in `globalThis.__webAgentsVoiceLog` for bug reports.
