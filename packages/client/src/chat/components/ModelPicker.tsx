import type { Key } from "react-aria-components";
import { slotProps, useChatContext, usePart } from "../customize/context";
import { type ModelPickerState, useModelPicker } from "../hooks/use-model-picker";
import { cn } from "../primitives/cn";
import { Label } from "../primitives/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../primitives/select";
import type { ModelChoice } from "@webmcp-agents/core/internal";

/** Props of the model picker. */
export interface ModelPickerProps {
  models: readonly ModelChoice[];
  /** No switching mid-reply or mid-download. */
  disabled: boolean;
  onSelect(id: string): void;
}

/**
 * Which model an adapter runs (shown when it offers more than one). The slot (design D8): calls `useModelPicker`
 * once, then renders `components.ModelPicker` when the page replaced it, else the built-in `ModelPickerView`.
 */
export function ModelPicker({ models, disabled, onSelect }: ModelPickerProps) {
  const ctx = useChatContext();
  const state = useModelPicker({ models, disabled, onSelect, t: ctx.t });
  const Custom = ctx.components.ModelPicker;
  if (Custom)
    return <Custom {...slotProps(ctx, "modelPicker", "wa-chat__model")} models={models} select={state.select} disabled={disabled} />;
  if (!state.current) return null;
  return <ModelPickerView {...state} />;
}

/**
 * The built-in picker, markup only: a React Aria select, with the chosen model's brief, size and whether it is
 * already on this device underneath (`dir="auto"`: the brief is the app's text, in any language).
 */
export function ModelPickerView({ options, current, meta, metaId, disabled, select }: ModelPickerState) {
  const { t } = useChatContext();
  const part = usePart();
  const root = part("modelPicker", "wa-chat__model");
  const trigger = part("modelSelect");
  const label = part("modelLabel");
  const metaPart = part("modelMeta", "wa-chat__model-meta");
  return (
    <Select
      {...root}
      className={cn(
        "wa:mx-pad wa:mb-lg wa:w-auto wa:flex-row wa:flex-wrap wa:items-center wa:gap-x-lg wa:gap-y-xs wa:text-small",
        root.className,
      )}
      selectedKey={current?.id ?? null}
      onSelectionChange={(key: Key | null) => {
        if (key !== null) select(String(key));
      }}
      isDisabled={disabled}
      aria-describedby={metaId}
    >
      <Label {...label} className={cn("wa:text-muted-foreground", label.className)}>
        {t("model.label")}
      </Label>
      <SelectTrigger {...trigger} size="sm" className={cn("wa:w-auto wa:min-w-0 wa:flex-1", trigger.className)}>
        <SelectValue />
      </SelectTrigger>
      <p
        {...metaPart}
        id={metaId}
        dir="auto"
        className={cn("wa:m-0 wa:basis-full wa:text-xs wa:text-muted-foreground", metaPart.className)}
      >
        {meta}
      </p>
      <SelectContent>
        {options.map((m) => (
          <SelectItem key={m.id} id={m.id} {...part("modelOption")}>
            {m.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
