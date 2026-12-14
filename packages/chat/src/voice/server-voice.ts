/**
 * The voice engines the agent server offers, for the voice hooks (D13): `useServerVoice` reads them from the store in
 * `./server-voice-store`, a chunk of its own loaded only once a chat has an agent server.
 */
import type { AgentServerClient } from "@webmcp-agents/core/agent-server";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { ServerVoice, ServerVoiceEngines, ServerVoiceFeature } from "./server-voice-store";

const none = (): (() => void) => () => {};
const nothing = (): undefined => undefined;

/**
 * The server's engine for `feature` when `wanted` (the app passed none), once the manifest enables it; undefined
 * otherwise. Re-renders when it arrives.
 */
export function useServerVoice<F extends ServerVoiceFeature>(
  server: AgentServerClient | undefined,
  feature: F,
  wanted: boolean,
): ServerVoiceEngines[F] | undefined {
  const [loaded, setLoaded] = useState<{ server: AgentServerClient; voice: ServerVoice }>();
  const on = !!server && wanted;
  useEffect(() => {
    if (!on || !server) return;
    let live = true;
    void import("./server-voice-store").then(({ voiceOf }) => {
      if (!live) return;
      const voice = voiceOf(server);
      voice.request(feature);
      setLoaded({ server, voice });
    });
    return () => {
      live = false;
    };
  }, [on, server, feature]);
  const voice = on && loaded?.server === server ? loaded.voice : undefined;
  const read = useCallback(() => voice?.get(feature), [voice, feature]);
  return useSyncExternalStore(voice?.subscribe ?? none, voice ? read : nothing, nothing);
}
