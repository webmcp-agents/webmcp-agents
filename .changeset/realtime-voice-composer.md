---
"@webmcp-agents/chat": patch
"@webmcp-agents/voice": patch
"@webmcp-agents/devtools": patch
---

Realtime voice keeps going after a tool call: when a stray reply (noise, a cough) held the response slot, the follow-up is retried once it closes, and tool calls no longer wait for the person's transcript. Replies stay in the person's language, the transcription prompt keeps one script and ignores noise.

The chat's voice row is a call: an orb whose wave follows the microphone while listening and the agent's voice while speaking (`outputLevel`), a mute control and an End button; the text box and dictation hide while a session runs. The composer shows the voice button when empty and Send once there is text. Model-written text in bubbles and the `ui` catalog takes its own direction per paragraph, so Arabic reads right to left on an English page.

On a phone, the open chat sheet sets `--wa-chat-inset-bottom` on `<html>` (the composer's height from the bottom), and the devtools launcher keeps above it instead of covering the composer's main button.
