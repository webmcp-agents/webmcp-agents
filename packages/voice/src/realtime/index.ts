/**
 * Voice mode on a hosted speech-to-speech model (D34, D37): `createRealtimeVoice`, the session bounds, and the
 * connection seam on the AI SDK's realtime session.
 */
export {
  confirmationLine,
  createRealtimeVoice,
  DEFAULT_REALTIME_ENDPOINT,
  PRECONNECT_AUDIO_MS,
  realtimeEngine,
  REALTIME_SAMPLE_RATE,
  REPLY_WAIT_MS,
  SPEECH_HOLD_MS,
  TRANSCRIPT_WAIT_MS,
} from "./realtime-voice";
export type { RealtimeMicrophone, RealtimeVoiceOptions } from "./realtime-voice";
export { capLimits, createSessionBounds, DEFAULT_SESSION_LIMITS, MAX_DRAIN_MS } from "./bounds";
export type { BoundReason, SessionBounds, SessionLimits } from "./bounds";
export { createSdkConnection } from "./session";
export type { CreateRealtimeConnection, RealtimeConnection, RealtimeConnectionOptions } from "./session";
