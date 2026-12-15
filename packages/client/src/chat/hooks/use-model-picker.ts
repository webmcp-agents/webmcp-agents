import { useId } from "react";
import type { Translate } from "../customize/types";
import type { ModelChoice } from "@webmcp-agents/core/internal";

/** Options of `useModelPicker`. */
export interface UseModelPickerOptions {
  /** The adapter's models. */
  models: readonly ModelChoice[];
  /** No switching mid-reply or mid-download. */
  disabled: boolean;
  /** Switch to a model. */
  onSelect(id: string): void;
  /** The chat's translate function. */
  t: Translate;
}

/** One option as the picker shows it. */
export interface ModelOption {
  /** The model's id. */
  id: string;
  /** Its name with the "recommended" and "on this device" suffixes, in the page's language. */
  label: string;
}

/** What `useModelPicker` returns. */
export interface ModelPickerState {
  /** The models, as the slot gets them. */
  models: readonly ModelChoice[];
  /** The options in order. */
  options: ModelOption[];
  /** The selected model, or `undefined` when there is none to show. */
  current: ModelChoice | undefined;
  /** The line under the picker: the chosen model's brief, its size and whether it is already on this device. */
  meta: string;
  /** The id of that line, for the trigger's `aria-describedby`. */
  metaId: string;
  /** Switching is off. */
  disabled: boolean;
  /** Switch to a model (ignored while disabled, and for the model already chosen). */
  select(id: string): void;
}

/**
 * The model picker's state: each model worded for the page, the chosen one, and its brief and size as one line.
 * The built-in picker and an app's `components.ModelPicker` both get it (design D7, D8).
 */
export function useModelPicker({ models, disabled, onSelect, t }: UseModelPickerOptions): ModelPickerState {
  const metaId = useId();
  const current = models.find((m) => m.selected) ?? models[0];
  const size = (bytes: number): string => t("model.size", { bytes, formatted: t.format.bytes(bytes) });
  const meta = current
    ? [
        current.brief,
        current.bytes
          ? current.cached
            ? t("model.sizeCached", { size: size(current.bytes) })
            : t("model.sizeDownload", { size: size(current.bytes) })
          : current.cached
            ? t("model.onDevice")
            : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const options = models.map((m) => {
    let label = m.label;
    if (m.recommended) label = t("model.recommended", { model: label });
    if (m.cached) label = t("model.cached", { model: label });
    return { id: m.id, label };
  });
  return {
    models,
    options,
    current,
    meta,
    metaId,
    disabled,
    select: (id) => {
      if (disabled || id === current?.id) return;
      onSelect(id);
    },
  };
}
