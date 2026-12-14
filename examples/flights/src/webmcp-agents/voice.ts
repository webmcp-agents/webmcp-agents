/**
 * Skyline's voice pieces, made once per page and kept on the device: dictation with the browser's own on-device
 * recognition (no download of ours, no endpoint; Chrome may offer to install its language pack first), and read-aloud
 * with an on-device voice (Supertonic 3, downloaded once after the person agrees in the chat). Neither touches the
 * microphone or the speakers until the person presses a voice button in the chat.
 */
import { createBrowserTranscriber } from "@webmcp-agents/client/voice";
import { createLocalSpeaker } from "@webmcp-agents/client/voice/local";

/** Dictation in the chat's composer. */
export const transcriber = createBrowserTranscriber();

/** The speaker button on each finished reply. */
export const speaker = createLocalSpeaker();
