import { expect, test } from "@webmcp-agents/core/testing";
import {
  mockAdapter,
  mockSpeaker,
  mockTranscriber,
  renderChat,
  text,
} from "@webmcp-agents/client/testing";
import { createCascadeVoice } from "@webmcp-agents/client/voice";
import { userEvent } from "vitest/browser";

test("answers out loud", async () => {
  // The person's words, the model's answer, the agent's voice:
  // no microphone, no model, no audio.
  const transcriber = mockTranscriber(["what is in my cart"]);
  const speaker = mockSpeaker();
  const voice = createCascadeVoice({ transcriber, speaker });
  const chat = await renderChat({
    adapter: mockAdapter([text("You have two mugs.")]),
    props: { voice },
  });

  await userEvent.click(chat.part("voiceButton")!);
  await expect
    .poll(() => speaker.speeches[0]?.sentences)
    .toEqual(["You have two mugs."]);
  await userEvent.click(chat.part("voiceButton")!);
  await expect.poll(() => transcriber.microphoneOpen).toBe(false);
});
