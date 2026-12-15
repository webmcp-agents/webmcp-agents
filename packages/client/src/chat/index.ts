/**
 * @webmcp-agents/client/chat: a chat widget whose agent works the live page through its WebMCP tools.
 *
 *   import { AgentChat } from "@webmcp-agents/client/chat";
 *   import "@webmcp-agents/client/chat.css";
 *   <AgentChat agent={shopper} />                 // the provider's agent server (see @webmcp-agents/server)
 *
 *   const { text } = await shopper.invoke("Reorder my last purchase.");   // no chat on the page
 *   const agent = useWebAgent(shopper);                                   // the same, with live status
 *
 * The headless parts (run events, the protocol types) are in `@webmcp-agents/client`.
 */
import "./session/agent-runner";

export { AgentChat } from "./components/AgentChat";
export type { AgentChatProps } from "./components/AgentChat";
export { useAgentChat } from "./session/use-agent-chat";
export { useChatPanel } from "./session/chat-panel";
export type { ChatPanel } from "./session/chat-panel";
export type { ChatModelOptions, ModelName } from "./session/use-chat-adapters";
export type { AgentChat as AgentChatState, AgentChatError, ToolPhase, UseAgentChatOptions } from "./session/use-agent-chat";
export type { ConfirmControls, ConfirmProps, DeclineProps } from "./session/confirm-controls";
// ---------- the UI catalog's shapes (types only: the components are in @webmcp-agents/client/ui) ----------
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
export { createTranslator, directionOf } from "./customize/translate";
export { defineChatMessages, defineChatTheme, extendChatTheme, themeToCssVars } from "./customize/theme";
export type { ChatCssVar } from "./customize/theme";
export { adapterLabel } from "./components/AdapterSwitcher";
// ---------- dictation: the microphone button and the helpers any voice control reuses ----------
export { MicButton, micButtonProps } from "./components/MicButton";
export type { MicButtonProps } from "./components/MicButton";
export type { MicButtonPropsOptions } from "./hooks/use-mic-button";
// ---------- read-aloud: a reply's speaker button and its hook ----------
export { ReadAloud, readAloudProps } from "./components/ReadAloud";
export type { ReadAloudProps } from "./components/ReadAloud";
export type { ReadAloudPropsOptions } from "./hooks/use-read-aloud";
export { VoiceControl, voiceControlProps } from "./components/VoiceControl";
export type { VoiceControlProps } from "./components/VoiceControl";
export type { VoiceControlPropsOptions } from "./hooks/use-voice-control";
// text selection: the replaceable button and chip, and what a custom chat needs to build its own (registry block)
export { QuoteButton } from "./components/QuoteButton";
export type { HoldSelectionProps, QuoteButtonControls, QuoteButtonProps } from "./components/QuoteButton";
export { QuoteChip, QuoteChips, quoteExcerpt } from "./components/QuoteChip";
export type { QuoteChipProps, QuoteChipsProps, QuotingControls } from "./components/QuoteChip";
export { libraryUIRects, placeQuoteButton, QUOTE_HIGHLIGHT, useTextSelection } from "./selection";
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
export { prefersReducedMotion, selectedModel, useDictation, useReadAloud } from "./voice";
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
export { useWebAgent } from "./session/use-web-agent";
export type { UseWebAgentOptions, WebAgentHandle, WebAgentStatus } from "./session/use-web-agent";
// ---------- locales: every translation besides `en` ----------
export { ar } from "./locales/ar";
export { es } from "./locales/es";
