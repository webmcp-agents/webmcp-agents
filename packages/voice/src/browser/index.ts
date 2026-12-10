/**
 * The browser's own speech: on-device `SpeechRecognition` as a transcriber (D31). Group 8 adds the `speechSynthesis`
 * speaker beside it.
 */
export { createBrowserTranscriber } from "./transcriber";
export type {
  BrowserTranscriberOptions,
  RecognitionAvailability,
  SpeechRecognitionClass,
  SpeechRecognitionLike,
} from "./transcriber";
