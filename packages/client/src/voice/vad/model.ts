/**
 * Something that scores frames of 16 kHz audio for speech: Silero through transformers.js, or the energy fallback.
 * The detector owns the rules (when a phrase starts and ends); the model only says how speech-like each frame is.
 */
export interface VadModel {
  /** Samples per frame it scores (512 for Silero at 16 kHz). */
  readonly frameSize: number;
  /** The speech probability of one frame of exactly `frameSize` samples, 0–1. Frames arrive in order; state carries. */
  score(frame: Float32Array): number | Promise<number>;
  /** Forget the carried state: the next frame starts a new stream. */
  reset(): void;
  /** Release what it holds (an ONNX session). Optional. */
  dispose?(): void | Promise<void>;
}
