/**
 * React bindings for any `VoiceResource` (a transcriber, a speaker, a voice engine): its status and models as
 * external stores, and the language the chat gives it. Read-aloud and voice mode use these as dictation does.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { VoiceResource } from "../voice-types";

/** The status of a resource without `status()`: always ready. One object, so `useSyncExternalStore` sees no change. */
export const READY: AdapterStatus = Object.freeze({ state: "ready" }) as AdapterStatus;
const NO_MODELS: readonly ModelChoice[] = Object.freeze([]);
const noop = (): void => {};

/** Subscribe to a resource's changes (none for a resource without `subscribe`, or none at all). */
const subscribeTo =
  (resource: VoiceResource | undefined) =>
  (listener: () => void): (() => void) =>
    resource?.subscribe?.(listener) ?? noop;

/**
 * The resource's current status, re-rendered on every change it reports. `READY` without a resource's `status`;
 * `undefined` without a resource.
 */
export function useVoiceStatus(resource: VoiceResource | undefined): AdapterStatus | undefined {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the resource is the subscription's identity
  const subscribe = useCallback(subscribeTo(resource), [resource]);
  const read = (): AdapterStatus | undefined => (resource ? (resource.status?.() ?? READY) : undefined);
  return useSyncExternalStore(subscribe, read, read);
}

/** The resource's model list (`models()`), the same array while its content is unchanged; empty when it has none. */
export function useVoiceModels(resource: VoiceResource | undefined): readonly ModelChoice[] {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the resource is the subscription's identity
  const subscribe = useCallback(subscribeTo(resource), [resource]);
  // `models()` may build a new array per call: hand back the last one while its content is equal
  const last = useRef<{ key: string; value: readonly ModelChoice[] }>({ key: "[]", value: NO_MODELS });
  const read = (): readonly ModelChoice[] => {
    const next = resource?.models?.() ?? NO_MODELS;
    const key = JSON.stringify(next);
    if (key !== last.current.key) last.current = { key, value: next };
    return last.current.value;
  };
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Tell the resource the language it serves (`setLanguage`): the chat's locale, or the language the app named. Called
 * once mounted and again when the language changes, because a model's availability depends on it (the resource then
 * reports the new status through `subscribe`).
 */
export function useVoiceLanguage(resource: VoiceResource | undefined, language: string): void {
  useEffect(() => {
    resource?.setLanguage?.(language);
  }, [resource, language]);
}

/**
 * The selected model of a resource (`models()` entry with `selected`), or undefined.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const selectedModel = (resource: VoiceResource | undefined): ModelChoice | undefined => resource?.models?.().find((m) => m.selected);
