---
"@webmcp-agents/core": patch
"@webmcp-agents/client": patch
"@webmcp-agents/server": patch
---

Realtime voice mode no longer stops after each tool. A question shown in the chat (`ask_choice` and the other `ask_*` components) is now answered by what the person says out loud; before, it waited for a click for ever, the AI SDK never asked the model to go on after a later tool, and the agent went quiet until the person spoke again. The engine also asks for the follow-up itself when a tool answers after its reply has ended. The agent can now hang up: hosted sessions get a third bridge tool, `end_call`, and voice mode ends (`reason: "agent"`) once the goodbye has been said.
