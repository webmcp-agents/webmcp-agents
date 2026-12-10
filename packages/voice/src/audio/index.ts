/**
 * The shared audio module (D28): the microphone in (16 kHz mono frames, the level, release on every exit) and speech
 * out (one context, a gapless queue, a stop that drops it). Every transcriber, speaker and engine in the package uses it.
 */
export { openMicrophone, MicrophoneError, releaseStream } from "./capture";
export type { Microphone, MicrophoneErrorCode, OpenMicrophoneOptions } from "./capture";
export { CAPTURE_CONSTRAINTS, SPEECH_FRAME_SIZE, SPEECH_SAMPLE_RATE } from "./constants";
export { createPlayback } from "./playback";
export type { Playback, PlaybackChunk, PlaybackOptions } from "./playback";
export { createAsyncQueue } from "./queue";
export type { AsyncQueue } from "./queue";
export { createFramer, createResampler, levelOf } from "./resample";
export type { Resampler } from "./resample";
