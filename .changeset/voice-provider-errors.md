---
"@webmcp-agents/server": patch
"@webmcp-agents/client": patch
---

Voice says why when the AI provider refuses the server's key. Dictation, read-aloud and voice mode used to end with
"Voice failed" for any provider failure; the voice endpoints now answer a refused key as `provider_auth` (424), a
used-up account as `provider_limit` (429), and the page shows the chat's own text for them ("The AI provider rejected
the server's API key…"). This includes the realtime credential, whose failure the AI SDK reports by status only.
