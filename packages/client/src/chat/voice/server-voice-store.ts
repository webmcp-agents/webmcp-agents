/**
 * The store behind `useServerVoice` (its own chunk, loaded once a chat has an agent server): the voice engines the
 * agent server offers (D13, R-STT-1, R-TTS-1, R-VOICE-1): read from the manifest the provider
 * loads, so a chat offers dictation, read-aloud and voice mode with no engine passed. An engine the app passes wins
 * (its hook then asks for nothing here). Nothing is loaded for a feature the manifest leaves off, nor for one nobody
 * asked for: dictation and read-aloud load `@webmcp-agents/client/voice` (an optional peer) once the manifest enables them;
 * voice mode's engine (`./server-realtime`, its own chunk) once the manifest enables it, and the realtime packages only when
 * the person starts it.
 */
import type { AgentServerClient } from "@webmcp-agents/core/agent-server";
import type { Speaker, Transcriber, VoiceEngine } from "../voice-types";
import { importVoice } from "./voice-peer";

/** A voice feature of the manifest. */
export type ServerVoiceFeature = "transcription" | "speech" | "realtime";

/** The engine each feature gives. */
export interface ServerVoiceEngines {
  transcription: Transcriber;
  speech: Speaker;
  realtime: VoiceEngine;
}

/** The voice package's root, as far as the chat uses it (it cannot import its types: voice depends on the chat). */
interface VoiceRoot {
  createServerTranscriber(): Transcriber;
  createServerSpeaker(): Speaker;
}

/** What the console says once when the server offers voice and the page cannot load the voice package. */
const MISSING_VOICE =
  "[webmcp-agents] the agent server offers dictation and read-aloud: install @webmcp-agents/client/voice to use them in the chat.";

let voiceRoot: Promise<VoiceRoot | undefined> | undefined;
/** `@webmcp-agents/client/voice`, once per page; undefined (said once) when it is not installed. */
const loadVoice = (): Promise<VoiceRoot | undefined> =>
  (voiceRoot ??= (importVoice() as Promise<VoiceRoot>).catch(() => {
    console.warn(MISSING_VOICE);
    return undefined;
  }));

/** One server's engines: created once per page, shared by every chat and hook on that server. */
export class ServerVoice {
  private readonly made: Partial<ServerVoiceEngines> = {};
  private readonly asked = new Set<ServerVoiceFeature>();
  private readonly started = new Set<ServerVoiceFeature>();
  private readonly listeners = new Set<() => void>();

  constructor(private readonly server: AgentServerClient) {
    server.subscribe(() => {
      this.sync();
      this.notify();
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The feature's engine, while the manifest enables it and the engine is here. */
  get<F extends ServerVoiceFeature>(feature: F): ServerVoiceEngines[F] | undefined {
    const manifest = this.server.manifest();
    // no manifest for now (a session refresh that failed): keep the engine already made, or a running voice session
    // would end and the buttons vanish; its next request says what is wrong
    if (!manifest) return this.made[feature];
    return manifest[feature].enabled ? this.made[feature] : undefined;
  }

  /** A hook wants the feature: its engine is made once the manifest enables it. */
  request(feature: ServerVoiceFeature): void {
    if (this.asked.has(feature)) return;
    this.asked.add(feature);
    this.sync();
    this.notify();
  }

  private notify(): void {
    for (const l of [...this.listeners]) l();
  }

  private sync(): void {
    const manifest = this.server.manifest();
    if (!manifest) return;
    for (const feature of this.asked) {
      if (this.started.has(feature) || !manifest[feature].enabled) continue;
      this.started.add(feature);
      if (feature === "realtime") {
        // its own chunk: the pending session and the provider table load only on a page whose server offers voice mode
        const provider = manifest.realtime.provider ?? "";
        void import("./server-realtime").then(({ serverRealtimeVoice }) => {
          this.made.realtime = serverRealtimeVoice(provider);
          this.notify();
        });
        continue;
      }
      void loadVoice().then((voice) => {
        if (!voice) return;
        if (feature === "transcription") this.made.transcription = voice.createServerTranscriber();
        else this.made.speech = voice.createServerSpeaker();
        this.notify();
      });
    }
  }
}

const servers = new WeakMap<AgentServerClient, ServerVoice>();
export const voiceOf = (server: AgentServerClient): ServerVoice => {
  const known = servers.get(server);
  if (known) return known;
  const voice = new ServerVoice(server);
  servers.set(server, voice);
  return voice;
};
