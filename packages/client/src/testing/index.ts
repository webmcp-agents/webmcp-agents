/**
 * @webmcp-agents/client/testing: test agents and the chat without a model.
 *
 *   const adapter = mockAdapter([toolCall("track_last_order"), toolCall("add_to_cart", { qty: 2 }), text("Done.")]);
 *   const run = await shopper.invoke("Reorder my last purchase.", { llm: adapter });
 *   expect(run).toHaveCalledTools(["track_last_order", "add_to_cart"]);
 *
 * Its `test` is `@webmcp-agents/core/testing`'s with two more fixtures, `runs` and `spans`. Needs React: importing this
 * entry without it fails with a sentence naming it. The agent server's mocks are in `@webmcp-agents/server/testing`.
 */
import "../chat/session/agent-runner";
import { loadChat } from "./chat-peer";

// before any export is used: the modules below read the chat's values from it, never by a static import
await loadChat("@webmcp-agents/client/testing");

export {
  fail,
  reasoning,
  type Step,
  type StepCall,
  type StepError,
  type StepInput,
  type StepUsage,
  type TextOptions,
  text,
  toolCall,
} from "@webmcp-agents/core/testing/internal";
export {
  type MockAdapter,
  type MockAdapterOptions,
  type MockRequest,
  type MockScript,
  type MockStepResult,
  type MockTurn,
  mockAdapter,
} from "./mock-adapter";
export { recordRuns } from "./record-runs";
export { type RenderChatOptions, type RenderedChat, renderChat, SENTINEL, sentinelMessages } from "./render-chat";
// ---------- voice (R-TEST-8): scripted transcriber, speaker and engine ----------
export {
  type MockListen,
  type MockPhrase,
  type MockTranscriber,
  type MockTranscriberOptions,
  mockTranscriber,
} from "./mock-transcriber";
export { type MockPlayback, type MockSpeaker, type MockSpeakerOptions, type MockSpeech, mockSpeaker } from "./mock-speaker";
export { type MockVoice, type MockVoiceOptions, type MockVoiceSession, mockVoice, type VoiceScriptStep } from "./mock-voice";
export type { MockVoiceResourceControls, MockVoiceResourceOptions } from "./voice-shared";
// ---------- the fixtures that need the chat and the telemetry layer ----------
export { type ClientFixtures, test } from "./test";
export type { SpansFixture } from "./observe-spans";
