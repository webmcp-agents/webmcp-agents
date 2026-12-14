/**
 * @webmcp-agents/chat: a chat widget whose agent works the live page through its WebMCP tools.
 *
 *   import { AgentChat, createCloudAdapter } from "@webmcp-agents/chat";
 *   import "@webmcp-agents/chat/chat.css";
 *   <AgentChat agent={shopper} />                 // POSTs to /api/chat (see @webmcp-agents/chat/server)
 *
 *   const { text } = await shopper.invoke("Reorder my last purchase.");   // no chat on the page
 *   const agent = useWebAgent(shopper);                                   // the same, with live status
 */
export { AgentChat } from "./components/AgentChat";
export type { AgentChatProps } from "./components/AgentChat";
export {
  AGENT_ID,
  DELEGATE_PREFIX,
  defineWebAgent,
  delegateTool,
  delegateToolName,
  flattenWebAgents,
  isDelegateTool,
  selectTools,
} from "./agent";
export type { WebAgent, WebAgentConfig, WebAgentInvokeOptions, WebAgentResult, WebAgentStep } from "./agent";
export { createCloudAdapter } from "./adapter/cloud";
export type { CloudAdapterOptions } from "./adapter/cloud";
export { turnstileHeaders } from "./adapter/turnstile";
export type { TurnstileHeadersOptions } from "./adapter/turnstile";
export { useAgentChat } from "./session/use-agent-chat";
export type { ChatModelOptions, ModelName } from "./session/use-chat-adapters";
export { warnDeprecated } from "./dev";
export type { AgentChat as AgentChatState, AgentChatError, ToolPhase, UseAgentChatOptions } from "./session/use-agent-chat";
export type { ConfirmControls, ConfirmProps, DeclineProps } from "./session/confirm-controls";
// ---------- the UI catalog's shapes (types only: the components are in @webmcp-agents/chat/ui) ----------
export type {
  ChatAnswer,
  ChatAnswerOutcome,
  ChatCatalog,
  ChatCatalogInput,
  ChatCatalogMap,
  ChatComponent,
  ChatComponentConfig,
  ChatComponentProps,
  ChatComponentResult,
  ChatComponentState,
  ChatInputCheck,
  ChatJsonSchema,
  ChatUICall,
  StandardSchemaResult,
  StandardSchemaV1,
} from "./ui/types";
// ---------- customization: theme, messages, parts (0.5.0) ----------
export { en } from "./customize/en";
export { createTranslator, deepMerge, directionOf } from "./customize/translate";
export { defineChatMessages, defineChatTheme, extendChatTheme, themeToCssVars } from "./customize/theme";
export type { ChatCssVar } from "./customize/theme";
export { CHAT_ERROR_CODES, chatErrorCode } from "./customize/errors";
export { THEME_TOKENS } from "./customize/tokens";
export { CHAT_PARTS } from "./customize/parts";
export { adapterLabel } from "./components/AdapterSwitcher";
// ---------- dictation: the microphone button and the helpers any voice control reuses ----------
export { DictationDownload, MicButton, micButtonProps } from "./components/MicButton";
export type { MicButtonProps } from "./components/MicButton";
export type { MicButtonPropsOptions } from "./hooks/use-mic-button";
// ---------- read-aloud: a reply's speaker button and its hook ----------
export { ReadAloud, ReadAloudDownload, readAloudProps } from "./components/ReadAloud";
export type { ReadAloudProps } from "./components/ReadAloud";
export type { ReadAloudPropsOptions } from "./hooks/use-read-aloud";
export { VoiceControl, VoiceModeDownload, voiceControlProps } from "./components/VoiceControl";
export type { VoiceControlProps } from "./components/VoiceControl";
export type { VoiceControlPropsOptions } from "./hooks/use-voice-control";
// text selection: the replaceable button and chip, and what a custom chat needs to build its own (registry block)
export { QuoteButton } from "./components/QuoteButton";
export type { HoldSelectionProps, QuoteButtonControls, QuoteButtonProps } from "./components/QuoteButton";
export { QuoteChip, QuoteChips, quoteExcerpt, SentQuotes } from "./components/QuoteChip";
export type { QuoteChipProps, QuoteChipsProps, QuotingControls } from "./components/QuoteChip";
export { DEFAULT_QUOTE_SHORTCUT, libraryUIRects, NO_QUOTE_ATTR, placeQuoteButton, QUOTE_HIGHLIGHT, useTextSelection } from "./selection";
export type {
  PendingQuote,
  PlaceRect,
  QuoteButtonPlace,
  QuoteOffer,
  TextSelectionControls,
  TextSelectionOptions,
  UseTextSelectionOptions,
} from "./selection";
export { useVoiceMode } from "./voice/voice-mode";
export type { UseVoiceModeOptions, VoiceModeAnnouncement, VoiceModeControls, VoiceModeState } from "./voice/voice-mode";
export {
  canReadAloud,
  createDictationDraft,
  languageName,
  LEVEL_PROPERTY,
  prefersReducedMotion,
  primaryLanguage,
  READY,
  selectedModel,
  spokenText,
  supportsLanguage,
  useDictation,
  useLevelMeter,
  useReadAloud,
  useVoiceLanguage,
  useVoiceModels,
  useVoicePrepare,
  useVoiceStatus,
  voiceErrorCode,
} from "./voice";
export type {
  DictationAnnouncement,
  DictationControls,
  DictationDraft,
  DictationState,
  DraftState,
  ReadAloudAnnouncement,
  ReadAloudControls,
  ReadAloudState,
  UseDictationOptions,
  UseReadAloudOptions,
  VoiceDownloadStatus,
  VoicePrepare,
  VoiceReadiness,
} from "./voice";
export type {
  ChatAdapterChoice,
  ChatAdapterSwitcherProps,
  ChatComponents,
  ChatControlSizes,
  ChatCustomization,
  ChatLocale,
  ChatErrorCode,
  ChatFormat,
  ChatMessages,
  ChatMessagesInput,
  ChatPart,
  ChatQuotesProps,
  ChatResizeHandleProps,
  ChatStateColors,
  ChatTheme,
  ChatThemeInput,
  DeepPartial,
  IconName,
  Message,
  MessageKey,
  MessageValues,
  PartProps,
  Translate,
} from "./customize/types";
// ---------- run telemetry (0.5.0, experimental) ----------
export { onAgentRun } from "./session/run-events";
export type { AgentRunEvent, AgentRunListener, OnAgentRunOptions, RunRef, StepUsage, ToolRunsOn } from "./session/run-events";
export { useWebAgent } from "./session/use-web-agent";
export type { UseWebAgentOptions, WebAgentHandle, WebAgentStatus } from "./session/use-web-agent";
export { useAgentSession } from "./session/deprecated-session";
export type { AgentSession, UseAgentSessionOptions } from "./session/use-agent-session";
export type { OpenVoiceOptions, VoiceBridge } from "./session/voice-bridge";
export { canRestoreTo, resumable, sessionReducer } from "./session/reducer";
export type { SessionAction, SessionError, SessionState } from "./session/reducer";
export type { RestoreResult } from "./session/restore-journal";
export type { ChatRestoreSnapshot, ChatRestoreSnapshots } from "./session/restore-snapshot";
export { snapshotsStorageKey } from "./session/restore-snapshot";
export { CANCELLED, displayName, isCancelled } from "./shared";
export { callModelContextTool, listToolDescriptors, NAVIGATED, TOOL_TIMEOUT_MS } from "./tools";
export { redactToolCall } from "./redact";
export type { ToolCallView } from "./redact";
export type { CallToolOptions } from "./tools";
export type * from "./types";
