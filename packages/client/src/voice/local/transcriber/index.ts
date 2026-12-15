/**
 * On-device speech to text (D29): `createLocalTranscriber`, its model table, and the worker's engine and protocol
 * (exported for tests that inject a kit, as `@webmcp-agents/client/local`'s are).
 */
export { createLocalTranscriber } from "./transcriber";
export type { LocalTranscriberOptions } from "./transcriber";
export type { LocalTranscriberModel } from "./models";
