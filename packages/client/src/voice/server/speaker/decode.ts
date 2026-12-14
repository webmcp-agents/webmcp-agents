/**
 * Audio from the speech endpoint, as samples. A WAV body (PCM 16-bit, 24-bit, 32-bit or float) is read here, with no
 * audio context; anything else (MP3, Opus, AAC: what most providers send by default) goes through the browser's own
 * decoder on an `OfflineAudioContext`.
 */
import type { SpeechChunk } from "../../../chat/voice-types";

/** Turns an endpoint's audio into samples. */
export type AudioDecoder = (bytes: ArrayBuffer, mediaType: string) => Promise<Omit<SpeechChunk, "text">>;

/** The rate compressed audio is decoded at: what most providers synthesise. */
const DECODE_RATE = 24_000;

const ascii = (view: DataView, at: number, length: number): string => {
  let s = "";
  for (let i = 0; i < length; i++) s += String.fromCharCode(view.getUint8(at + i));
  return s;
};

/** Reads a RIFF/WAVE body (mono, or the first channel of several), or `undefined` when it is not one this reads. */
export function decodeWav(bytes: ArrayBuffer): Omit<SpeechChunk, "text"> | undefined {
  if (bytes.byteLength < 44) return undefined;
  const view = new DataView(bytes);
  if (ascii(view, 0, 4) !== "RIFF" || ascii(view, 8, 4) !== "WAVE") return undefined;
  let at = 12;
  let format = 0;
  let channels = 1;
  let sampleRate = 0;
  let bits = 0;
  while (at + 8 <= view.byteLength) {
    const id = ascii(view, at, 4);
    // providers that stream WAV write 0 or 0xFFFFFFFF as the data size: read to the end then
    let size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt ") {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if (format === 0xfffe && size >= 26) format = view.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE
    } else if (id === "data") {
      if (size === 0 || size === 0xffffffff || body + size > view.byteLength) size = view.byteLength - body;
      const bytesPer = bits / 8;
      if (!sampleRate || !channels || ![1, 3].includes(format) || ![16, 24, 32].includes(bits)) return undefined;
      const frames = Math.floor(size / (bytesPer * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const p = body + i * bytesPer * channels;
        if (format === 3 && bits === 32) samples[i] = view.getFloat32(p, true);
        else if (bits === 16) samples[i] = view.getInt16(p, true) / 32768;
        else if (bits === 24)
          samples[i] = (((view.getUint8(p + 2) << 24) | (view.getUint8(p + 1) << 16) | (view.getUint8(p) << 8)) >> 8) / 8388608;
        else samples[i] = view.getInt32(p, true) / 2147483648;
      }
      return { samples, sampleRate };
    }
    at = body + size + (size % 2);
  }
  return undefined;
}

/**
 * The default decoder: WAV read directly, anything else decoded by the browser (an `OfflineAudioContext`, which needs
 * no gesture and plays nothing).
 */
export const decodeSpeechAudio: AudioDecoder = async (bytes, mediaType) => {
  const wav = decodeWav(bytes);
  if (wav) return wav;
  if (typeof OfflineAudioContext === "undefined") throw new Error(`This browser cannot decode ${mediaType || "the speech audio"}.`);
  const context = new OfflineAudioContext(1, 1, DECODE_RATE);
  const buffer = await context.decodeAudioData(bytes.slice(0));
  return { samples: buffer.getChannelData(0).slice(), sampleRate: buffer.sampleRate };
};
