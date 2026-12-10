/** Turns audio at one rate into another, chunk by chunk, keeping its state between chunks. */
export type Resampler = (input: Float32Array) => Float32Array;

/**
 * A streaming resampler from `inputRate` to `outputRate` (mono). Down: each output sample is the mean of the input
 * samples in its window (a box low-pass, so 48 kHz speech does not alias into the 16 kHz band); up: linear
 * interpolation. Same rate: the input as is. State carries across calls, so chunk boundaries add no clicks.
 *
 * Self-contained on purpose (no outside references): the capture worklet runs its source text in the audio thread.
 *
 * @example
 * const toSpeech = createResampler(48_000, 16_000);
 * toSpeech(new Float32Array(480)).length; // 160
 */
export function createResampler(inputRate: number, outputRate: number): Resampler {
  if (!(inputRate > 0) || !(outputRate > 0)) throw new RangeError(`Sample rates must be positive, got ${inputRate} → ${outputRate}.`);
  if (inputRate === outputRate) return (input) => input;
  const ratio = inputRate / outputRate;
  if (ratio > 1) {
    // ---------- down: average each window of `ratio` input samples ----------
    let sum = 0;
    let count = 0;
    let position = 0; // input samples seen, minus whole outputs emitted × ratio
    return (input) => {
      const out = new Float32Array(Math.ceil((position + input.length) / ratio) + 1);
      let n = 0;
      for (let i = 0; i < input.length; i++) {
        sum += input[i]!;
        count++;
        position++;
        if (position >= ratio) {
          out[n++] = sum / count;
          sum = 0;
          count = 0;
          position -= ratio;
        }
      }
      return out.subarray(0, n);
    };
  }
  // ---------- up: linear interpolation between the last sample and the next ----------
  let previous = 0;
  let offset = 0; // fractional position of the next output, relative to `previous`
  return (input) => {
    const out = new Float32Array(Math.ceil((input.length + 1) / ratio) + 1);
    let n = 0;
    let index = offset;
    for (; index < input.length; index += ratio) {
      const i = Math.floor(index);
      const a = i === 0 ? previous : input[i - 1]!;
      const b = input[i]!;
      const t = index - i;
      out[n++] = a + (b - a) * t;
    }
    if (input.length) previous = input[input.length - 1]!;
    offset = index - input.length;
    return out.subarray(0, n);
  };
}

/** Cuts a stream of chunks of any length into frames of exactly `size` samples (the remainder waits for more). */
export function createFramer(size: number): (input: Float32Array) => Float32Array[] {
  let pending = new Float32Array(size);
  let filled = 0;
  return (input) => {
    const frames: Float32Array[] = [];
    let read = 0;
    while (read < input.length) {
      const take = Math.min(size - filled, input.length - read);
      pending.set(input.subarray(read, read + take), filled);
      filled += take;
      read += take;
      if (filled === size) {
        frames.push(pending);
        pending = new Float32Array(size);
        filled = 0;
      }
    }
    return frames;
  };
}

/** The level of `samples` for a meter, 0–1: their RMS on a -60…0 dBFS scale. */
export function levelOf(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  const rms = Math.sqrt(sum / samples.length);
  if (rms <= 0) return 0;
  return Math.min(1, Math.max(0, (20 * Math.log10(rms) + 60) / 60));
}
