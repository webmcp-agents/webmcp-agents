/**
 * On-device speech to text (D29): `createLocalTranscriber`, its model table, and the worker's engine and protocol
 * (exported for tests that inject a kit, as `@webmcp-agents/local-agent`'s are).
 */
export { createLocalTranscriber, TRANSCRIBER_CACHE_CHECK_MS } from "./transcriber";
export type { LocalTranscriberOptions } from "./transcriber";
export { DEFAULT_TRANSCRIBER_MODEL, LOCAL_TRANSCRIBER_MODELS, transcriberModel } from "./models";
export type { LocalTranscriberModel, LocalTranscriberModelInfo, TranscriberRuntime } from "./models";
export { TranscriberEngine } from "./engine";
export type { AsrPipeline, Dictation, DictationEvent, ModelLoadOptions, TranscriberKit } from "./engine";
export { createMessageHandler } from "./handle-message";
export type { Device, FromWorker, ModelSpec, ToWorker } from "./protocol";
export { createVoxtralStream, voxtralGeometry, voxtralWindows } from "./voxtral";
export type { VoxtralClasses, VoxtralGeometry, VoxtralModelLike, VoxtralProcessorLike, VoxtralStream, VoxtralWindow } from "./voxtral";
