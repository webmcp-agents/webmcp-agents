/**
 * @webmcp-agents/testing/chat: test agents and the chat without a model.
 *
 *   const adapter = mockAdapter([toolCall("track_last_order"), toolCall("add_to_cart", { qty: 2 }), text("Done.")]);
 *   const run = await shopper.invoke("Reorder my last purchase.", { adapter });
 *   expect(run).toHaveCalledTools(["track_last_order", "add_to_cart"]);
 *
 * Needs `@webmcp-agents/chat`: importing this entry without it fails with a sentence naming it.
 */
import { loadChat } from "./chat-peer";

// before any export is used: the modules below read the chat's values from it, never by a static import
await loadChat("@webmcp-agents/testing/chat");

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
} from "../script";
export {
  type MockAdapter,
  type MockAdapterOptions,
  type MockRequest,
  type MockScript,
  type MockStepResult,
  type MockTurn,
  mockAdapter,
} from "./mock-adapter";
export {
  type CannedResponse,
  type MockChatServer,
  type MockChatServerOptions,
  type MockChatServerRequest,
  mockChatServer,
} from "./mock-chat-server";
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
// ---------- the speech endpoints (R-TEST-10): the real handlers on scripted models ----------
export {
  type MockSpeechAnswer,
  type MockSpeechModel,
  type MockSpeechServer,
  type MockSpeechServerOptions,
  type MockSpeechServerRequest,
  type MockTranscript,
  type MockTranscriptionModel,
  mockSpeechModel,
  mockSpeechServer,
  mockTranscriptionModel,
  type SpeechRequestOptions,
  speechRequest,
  type TranscriptionRequestOptions,
  transcriptionRequest,
  wavPhrase,
} from "./mock-speech-server";
