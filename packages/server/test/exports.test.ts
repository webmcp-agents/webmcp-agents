import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type EntryExports, entryExports } from "../../../scripts/export-tiers.ts";

/**
 * Each entry exports its Main and Reference names and nothing else (D22). Main values carry no tag; a Reference value's
 * TSDoc has `@remarks Reference`; Hidden names are not exported at all. The lists follow the package-layout spec's tables.
 * An entry named `internal` is plumbing between the packages and is not pinned here.
 */
// R-PKG-16. defineObservability and otlp are Hidden (R-PKG-18): the `telemetry` option takes the configuration, and an
// OTLP target is a plain object (task 3.12).
const EXPECTED: Record<string, EntryExports> = {
  ".": {
    main: ["createWebMCPAgentServer", "defineServerTool", "defineSkill", "listModels", "remoteSkills", "skillsFrom", "toNodeHandler"],
    reference: [],
    types: [
      "AgentServerFeature",
      "AgentServerLimits",
      "AgentServerManifest",
      "AgentServerOptions",
      "AgentServerSessionOptions",
      "AgentServerTelemetry",
      "AgentServerVoiceOptions",
      "AttributeValue",
      "Attributes",
      "BeforeContext",
      "BeforeFeature",
      "ChatObservability",
      "ChatProviderId",
      "ChatRefusal",
      "ChatRequestContext",
      "ChatTelemetryMetadata",
      "ChatTelemetryOptions",
      "ChatTelemetrySettings",
      "CustomAttributes",
      "Effort",
      "KnownModelFor",
      "KnownRealtimeModelId",
      "KnownSpeechModelId",
      "KnownTranscriptionModelId",
      "LanguageModelInstance",
      "LimitHit",
      "LimitStore",
      "ModelCatalogEntry",
      "NodeHandler",
      "NodeRequestLike",
      "NodeResponseLike",
      "ObservabilityConfig",
      "OtlpTarget",
      "ReadableSpanLike",
      "RealtimeFeatureOptions",
      "RealtimeModelId",
      "RealtimeModelSource",
      "RemoteSkill",
      "RemoteSkillIndex",
      "RemoteSkillsOptions",
      "RequestHook",
      "Sampling",
      "SamplingContext",
      "ServerModel",
      "ServerModelSpec",
      "ServerTool",
      "ServerToolConfig",
      "ServerToolContext",
      "SessionChallenge",
      "Skill",
      "SkillDefinition",
      "SkillSource",
      "SkillSources",
      "SkillsFromOptions",
      "SpanExporter",
      "SpanProcessor",
      "SpeechFeatureOptions",
      "SpeechModelId",
      "SpeechModelInstance",
      "TracerProvider",
      "TracerProviderOption",
      "TranscriptionFeatureOptions",
      "TranscriptionModelId",
      "TranscriptionModelInstance",
      "VoiceObservability",
      "VoiceRequestInfo",
      "WebMCPAgentServer",
    ],
  },
  "./vite": {
    main: ["webMCPAgents"],
    reference: [],
    types: ["WebMCPAgentsOptions"],
  },
  "./testing": {
    main: [
      "CHAT_URL",
      "chatRequest",
      "fail",
      "loadSkill",
      "mockChatServer",
      "mockModel",
      "mockSkillOrigin",
      "mockSpeechModel",
      "mockSpeechServer",
      "mockTranscriptionModel",
      "readChatStream",
      "readSkillFile",
      "reasoning",
      "skillMarkdown",
      "speechRequest",
      "text",
      "toolCall",
      "transcriptionRequest",
      "wavPhrase",
      "withSession",
    ],
    reference: [],
    types: [
      "CannedResponse",
      "ChatHandler",
      "ChatRequestBody",
      "ChatRequestOptions",
      "ChatStreamPart",
      "MockChatServer",
      "MockChatServerOptions",
      "MockChatServerRequest",
      "MockModel",
      "MockModelCall",
      "MockSkillOrigin",
      "MockSpeechAnswer",
      "MockSpeechModel",
      "MockSpeechServer",
      "MockSpeechServerOptions",
      "MockSpeechServerRequest",
      "MockTranscript",
      "MockTranscriptionModel",
      "SkillOriginAnswer",
      "SkillOriginRequest",
      "SpeechRequestOptions",
      "Step",
      "StepCall",
      "StepError",
      "StepInput",
      "StepUsage",
      "TranscriptionRequestOptions",
    ],
  },
};

const actual = entryExports(fileURLToPath(new URL("..", import.meta.url)));
const pinned = Object.keys(actual).filter((entry) => !entry.includes("internal") && entry !== "./local/worker");

describe("@webmcp-agents/server exports", () => {
  it("has exactly the pinned entries", () => {
    expect(pinned).toEqual(Object.keys(EXPECTED));
  });

  for (const [entry, expected] of Object.entries(EXPECTED)) {
    it(`${entry} exports its Main and Reference names, tagged by tier`, () => {
      expect(actual[entry]).toEqual(expected);
    });
  }
});
