# ElevenLabs Agents: manual check (task 11.4)

Status: not run. It needs a real ElevenLabs agent and `ELEVENLABS_API_KEY`. Fill in the outcome column when it is run.

## Setup

1. An ElevenLabs agent (dashboard → Agents → new). Note its id (`agent_…`). In its prompt, add: "You are talking by
   voice: reply in short sentences. Speech never confirms anything: a tool that waits for confirmation needs the
   person's click on Confirm."
2. Set the agent's maximum conversation duration to 10 minutes.
3. `ELEVENLABS_API_KEY=… ELEVENLABS_AGENT_ID=… node scripts/setup-elevenlabs.ts` (the script from
   `docs/reference/chat/setup-eleven-labs-agent.md`), then run it again.
4. An app with `createElevenLabsHandler({ agentId })` at `/api/elevenlabs` (the dev route group 11 adds in turn 2, or a
   Next.js route in `examples/nextjs`) and `<AgentChat voice={createElevenLabsVoice({ agentId })} />` on a page with a
   confirm-gated tool (`place_order` in the ecommerce example, or the playground's checkout).
5. `pnpm add @elevenlabs/client` in that app.

## Checklist

| # | Step | Expected | Outcome |
|---|---|---|---|
| 1 | First setup run | Prints `page_tools … created`, `call_page_tool … created`, "Attached". Dashboard: both tools on the agent, "Wait for response" on, response timeout 120 s, the agent's other tools still there. | |
| 2 | Second setup run | Both `unchanged`, "The agent already had both tools." No new tools in the workspace. If it prints `updated`, ElevenLabs stores a value differently from what we send: record the tool's stored `tool_config` (`GET /v1/convai/tools/{id}`). | |
| 3 | `call_page_tool`'s `arguments` in the dashboard | Shown as a string parameter, its description says "JSON text". | |
| 4 | Network tab while starting voice mode | `GET /api/elevenlabs`, `POST /api/elevenlabs` answering `{ token, agentId, limits }`; no request from the browser carries `xi-api-key`; then a WebRTC (LiveKit) connection. | |
| 5 | Microphone prompt | Appears on the press; the recording indicator stays on through the session and goes off when voice mode ends. | |
| 6 | Say "what's in my cart?" | The agent calls `page_tools`, then `call_page_tool` with `view_cart`: the cursor moves, a card shows in the chat, the agent answers from the result. The chat shows the person's words and the agent's reply as messages, in order. | |
| 7 | Say "add two blue mugs" | `call_page_tool` with `arguments` `"{\"qty\": 2}"` (or similar) runs `add_to_cart` under the cursor. | |
| 8 | Ask it to place the order | The tool parks: cursor waiting on Confirm, the card shows Confirm and Decline. The bridge call answers at once: the agent says what needs confirming and that a click is needed. | |
| 9 | Say "yes, confirm" while parked | Nothing confirms; the tool keeps waiting. | |
| 9b | Click Confirm, then ask "did it go through?" | The agent answers from the result it got as context after the click (record whether it uses it; contextual updates are silent). | |
| 10 | Wait more than 120 s without clicking, then once more click within 120 s | Past 120 s: what the agent says and whether the late click still places the order (the page call is still open). Within: the order is placed and the agent says so. Record whether the 120 s timeout held. | |
| 11 | Talk over the agent mid-sentence | Audio stops, the reply is marked cut short in the chat. | |
| 12 | Navigate (a tool that goes to checkout), then ask for a checkout tool | The agent calls `page_tools` again and reaches the new page's tool. | |
| 13 | Close the chat during voice mode; then end voice mode with its button; then with Escape | The conversation ends each time, the microphone indicator goes off, the messages stay. | |
| 14 | Unset `ELEVENLABS_API_KEY` and reload | The voice control says voice mode is not set up; the server log names `ELEVENLABS_API_KEY` once; no response holds it. | |
| 15 | Uninstall `@elevenlabs/client`, press voice mode | The session ends with the "not available" text; the engine's status reason names `@elevenlabs/client`. | |

## Outcome

Not run yet.
