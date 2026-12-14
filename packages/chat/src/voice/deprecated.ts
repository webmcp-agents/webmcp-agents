/**
 * The five voice helper hooks as the package exported them before (R-CUSTOM-2): still working, each warning once in
 * development. What they return is now part of what `useDictation`, `useReadAloud` and `useVoiceMode` return; the
 * chat's own code uses the originals (`./resource`, `./consent`, `./level`), which never warn.
 */
import type { RefObject } from "react";
import { warnDeprecated } from "../dev";
import type { AdapterStatus, ModelChoice, VoiceResource } from "../types";
import { useVoicePrepare as prepare, type VoicePrepare } from "./consent";
import { useLevelMeter as meter } from "./level";
import { useVoiceLanguage as language, useVoiceModels as models, useVoiceStatus as status } from "./resource";

/** One sentence for all five: where their values are now. */
const warn = (api: string, value: string): void =>
  warnDeprecated({
    api,
    use: `read \`${value}\` from what useDictation, useReadAloud or useVoiceMode returns (each takes \`chat\`)`,
    anchor: "voice-helper-hooks",
  });

/**
 * The resource's current status.
 *
 * @deprecated Read `status` from `useDictation`, `useReadAloud` or `useVoiceMode`.
 */
export function useVoiceStatus(resource: VoiceResource | undefined): AdapterStatus | undefined {
  warn("useVoiceStatus", "status");
  return status(resource);
}

/**
 * The resource's model list.
 *
 * @deprecated Read `models` from `useDictation`, `useReadAloud` or `useVoiceMode`.
 */
export function useVoiceModels(resource: VoiceResource | undefined): readonly ModelChoice[] {
  warn("useVoiceModels", "models");
  return models(resource);
}

/**
 * Tell the resource the language it serves.
 *
 * @deprecated `useDictation`, `useReadAloud` and `useVoiceMode` set it (their `language`, the chat's locale by default).
 */
export function useVoiceLanguage(resource: VoiceResource | undefined, tag: string): void {
  warn("useVoiceLanguage", "language");
  language(resource, tag);
}

/**
 * The download flow of a resource.
 *
 * @deprecated Read `download` from `useDictation`, `useReadAloud` or `useVoiceMode`.
 */
export function useVoicePrepare(resource: VoiceResource | undefined): VoicePrepare {
  warn("useVoicePrepare", "download");
  return prepare(resource);
}

/**
 * The input level meter.
 *
 * @deprecated Put `meterRef` from `useDictation` or `useVoiceMode` on the element (or poll their `level()`).
 */
export function useLevelMeter(ref: RefObject<HTMLElement | null>, level: (() => number) | undefined, on: boolean): void {
  warn("useLevelMeter", "meterRef");
  meter(ref, level, on);
}
