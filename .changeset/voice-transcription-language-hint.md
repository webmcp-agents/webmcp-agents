---
"@webmcp-agents/server": patch
---

Voice mode's transcription takes the page's language as the likely one. A short English "yes" was transcribed as
Japanese "はい": with no language set, the provider guesses from a word or two. The transcription prompt now names the
page's language as a hint, so a short or unclear phrase is read in it, while a person who speaks another language is
still transcribed in theirs. An app that sets `inputAudioTranscription.language` or its own prompt is unchanged.
