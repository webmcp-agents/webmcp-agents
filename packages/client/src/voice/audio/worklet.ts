import { createFramer, createResampler } from "./resample";

/** The capture processor's registered name. */
export const CAPTURE_PROCESSOR = "web-agents-speech-capture";

/**
 * The capture worklet's source: the resampler and framer (their own source text, self-contained) and a processor that
 * turns the microphone's input at the context's rate into 16 kHz mono frames, posted to the main thread as they fill
 * (the buffer is transferred, not copied). Loaded from a Blob URL, so the package ships no separate worklet file.
 */
export function captureWorkletSource(): string {
  return `
const createResampler = ${createResampler.toString()};
const createFramer = ${createFramer.toString()};
class SpeechCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { outputRate, frameSize } = options.processorOptions;
    this.resample = createResampler(sampleRate, outputRate);
    this.frame = createFramer(frameSize);
    this.running = true;
    this.port.onmessage = (e) => { if (e.data === "stop") this.running = false; };
  }
  process(inputs) {
    const channels = inputs[0];
    if (channels && channels.length) {
      let mono = channels[0];
      if (channels.length > 1) {
        mono = new Float32Array(channels[0].length);
        for (const channel of channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channels.length;
      }
      for (const frame of this.frame(this.resample(mono))) this.port.postMessage(frame, [frame.buffer]);
    }
    return this.running;
  }
}
registerProcessor(${JSON.stringify(CAPTURE_PROCESSOR)}, SpeechCapture);
`;
}

/** The worklet module per context: `addModule` once, however many captures it serves. */
const loaded = new WeakMap<BaseAudioContext, Promise<void>>();

/** Registers the capture processor on `context` (once per context). */
export function loadCaptureWorklet(context: BaseAudioContext): Promise<void> {
  let ready = loaded.get(context);
  if (!ready) {
    const url = URL.createObjectURL(new Blob([captureWorkletSource()], { type: "text/javascript" }));
    ready = context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    ready.catch(() => loaded.delete(context));
    loaded.set(context, ready);
  }
  return ready;
}
