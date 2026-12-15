/**
 * @webmcp-agents/server/testing: test the agent server's chat (`createWebMCPAgentServer`) with no provider key and no
 * network.
 *
 *   const server = createWebMCPAgentServer({ models: { default: mockModel([toolCall("add_to_cart"), text("Added.")]) } });
 *   const send = await withSession(server.fetch);
 *   const parts = await readChatStream(await send(chatRequest({ messages: ["Add a mug"], tools: ["add_to_cart"] })));
 *
 * Needs `ai` (for `ai/test`): importing this entry without it fails with a sentence naming it.
 */
import { requirePeer } from "@webmcp-agents/core/testing/internal";
import { provideAiTest } from "./mock-model";

provideAiTest(await requirePeer(() => import("ai/test"), { peer: "ai", by: "@webmcp-agents/server/testing" }));

export {
  fail,
  reasoning,
  type Step,
  type StepCall,
  type StepError,
  type StepInput,
  type StepUsage,
  text,
  toolCall,
} from "@webmcp-agents/core/testing/internal";
export { type MockModel, type MockModelCall, mockModel } from "./mock-model";
export {
  loadSkill,
  type MockSkillOrigin,
  mockSkillOrigin,
  readSkillFile,
  type SkillOriginAnswer,
  type SkillOriginRequest,
  skillMarkdown,
} from "./skills";
export {
  CHAT_URL,
  type ChatHandler,
  type ChatRequestBody,
  type ChatRequestOptions,
  type ChatStreamPart,
  chatRequest,
  readChatStream,
  withSession,
} from "./request";
// ---------- the agent server behind a page's chat, in the browser (fetch routed to the real handler) ----------
export {
  type CannedResponse,
  type MockChatServer,
  type MockChatServerOptions,
  type MockChatServerRequest,
  mockChatServer,
} from "./mock-chat-server";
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
