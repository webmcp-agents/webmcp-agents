/**
 * @webmcp-agents/voice/local: on-device speech. The models run in Web Workers (transformers.js, onnxruntime-web, both
 * optional peers loaded only there) and download only after the person agrees.
 */
export * from "../local/speaker";
export * from "../local/transcriber";
