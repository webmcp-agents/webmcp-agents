/** The rate every transcriber and the voice detector take: 16 kHz, what Whisper, Moonshine and Silero expect. */
export const SPEECH_SAMPLE_RATE = 16_000;

/** Samples per captured frame at 16 kHz: 512 (32 ms), the window Silero VAD scores. */
export const SPEECH_FRAME_SIZE = 512;

/**
 * The microphone constraints (D28): the browser's echo cancellation, so the agent's own voice is not heard as the
 * person (barge-in depends on it), plus noise suppression and gain control.
 */
export const CAPTURE_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
} as const satisfies MediaTrackConstraints;
