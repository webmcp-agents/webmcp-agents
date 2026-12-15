import { SPEECH_FRAME_SIZE } from "../audio/constants";
import type { VadModel } from "./model";

/** Options for {@link createEnergyVad}. */
export interface EnergyVadOptions {
  /** Level (dBFS) at and below which a frame scores 0. Default -50. */
  floorDb?: number;
  /** Level (dBFS) at and above which a frame scores 1. Default -30. */
  speechDb?: number;
  /** Samples per frame. Default 512. */
  frameSize?: number;
}

/**
 * A voice detector model with no weights: a frame's loudness mapped to a score between `floorDb` and `speechDb`. Cruder
 * than Silero (a loud noise counts as speech), but it needs no download, so it suits a page that loads no model.
 */
export function createEnergyVad(options: EnergyVadOptions = {}): VadModel {
  const { floorDb = -50, speechDb = -30, frameSize = SPEECH_FRAME_SIZE } = options;
  if (!(speechDb > floorDb)) throw new RangeError(`speechDb (${speechDb}) must be above floorDb (${floorDb}).`);
  return {
    frameSize,
    score(frame) {
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i]! * frame[i]!;
      const rms = Math.sqrt(sum / Math.max(1, frame.length));
      const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
      return Math.min(1, Math.max(0, (db - floorDb) / (speechDb - floorDb)));
    },
    reset() {},
  };
}
