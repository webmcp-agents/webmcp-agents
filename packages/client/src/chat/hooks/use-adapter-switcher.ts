import { useCallback, useId, useRef, useSyncExternalStore } from "react";
import type { ChatAdapterChoice, ChatAdapterSwitcherProps, Translate } from "../customize/types";
import type { AdapterStatus, AgentAdapter } from "@webmcp-agents/core/internal";

const READY: AdapterStatus = { state: "ready" };

/** How the switcher shows an adapter's status: can run, is getting ready, or cannot. */
export const CHOICE_STATE: Record<AdapterStatus["state"], ChatAdapterChoice["state"]> = {
  ready: "ready",
  loading: "pending",
  "needs-download": "pending",
  downloading: "pending",
  unavailable: "off",
  error: "off",
};

/**
 * An adapter's name in the page's language: a built-in adapter describes itself (`AgentAdapter.labelParts`) and is
 * worded from the catalog; any other shows its own `label`.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function adapterLabel(adapter: AgentAdapter, t: Translate): string {
  const parts = adapter.labelParts;
  if (!parts) return adapter.label;
  if (parts.kind === "on-device") return parts.model ?? t("adapter.onDevice");
  return parts.model ? t("adapter.serverNamed", { model: parts.model }) : t("adapter.server");
}

/** Why an adapter cannot run, in the page's language when it gave a code. */
export function unavailableReason(status: Extract<AdapterStatus, { state: "unavailable" }>, t: Translate): string {
  if (status.code) return t(`errors.${status.code}`);
  return status.reason || t("adapter.unavailable");
}

/**
 * Every adapter's status, as one array that keeps its identity until one of them changes (one subscription per
 * adapter; a hook cannot be called once per item of a list that may change length).
 */
export function useAdapterStatuses(adapters: readonly AgentAdapter[]): readonly AdapterStatus[] {
  const subscribe = useCallback(
    (listener: () => void) => {
      const offs = adapters.map((a) => a.subscribe?.(listener));
      return () => {
        for (const off of offs) off?.();
      };
    },
    [adapters],
  );
  const last = useRef<{ key: string; value: readonly AdapterStatus[] }>({ key: "", value: [] });
  const read = useCallback((): readonly AdapterStatus[] => {
    const value = adapters.map((a) => a.status?.() ?? READY);
    const key = JSON.stringify(value);
    if (key !== last.current.key) last.current = { key, value };
    return last.current.value;
  }, [adapters]);
  const server = useCallback(() => adapters.map(() => READY), [adapters]);
  return useSyncExternalStore(subscribe, read, server);
}

/** Options of `useAdapterSwitcher`. */
export interface UseAdapterSwitcherOptions {
  /** Every adapter, in order. */
  adapters: readonly AgentAdapter[];
  /** The selected adapter's id. */
  value: string;
  /** Switching is off (a run streams). */
  disabled: boolean;
  /** Switch to an adapter. */
  onChange(id: string): void;
  /** The chat's translate function. */
  t: Translate;
}

/** What `useAdapterSwitcher` returns: `components.AdapterSwitcher`'s props, plus the id of the reasons line. */
export interface AdapterSwitcherState extends ChatAdapterSwitcherProps {
  /** The ids of the choices that cannot run (React Aria's `isDisabled` on them: skipped by the arrow keys). */
  disabledIds: string[];
  /** The visible line saying why some choices cannot run, or `""` when every choice can. */
  reasons: string;
  /** The id of that line, for the group's `aria-describedby`. */
  reasonsId: string;
}

/**
 * The adapter switcher's state: each adapter as a `ChatAdapterChoice` (name, status, why it cannot run), the
 * selection, and which choices are off. An adapter that cannot run stays selectable while it is the selected one, so
 * the person can see what is chosen; its reason is shown under the group, not only in a tooltip (UX review S6).
 */
export function useAdapterSwitcher({ adapters, value, disabled, onChange, t }: UseAdapterSwitcherOptions): AdapterSwitcherState {
  const statuses = useAdapterStatuses(adapters);
  const reasonsId = useId();
  const choices: ChatAdapterChoice[] = adapters.map((adapter, i) => {
    const status = statuses[i] ?? READY;
    return {
      id: adapter.id,
      label: adapterLabel(adapter, t),
      state: CHOICE_STATE[status.state],
      ...(status.state === "unavailable" && { unavailable: unavailableReason(status, t) }),
      adapter,
    };
  });
  const off = choices.filter((c) => c.unavailable && c.id !== value);
  return {
    label: t("adapter.label"),
    adapters: choices,
    selected: value,
    select: (id) => {
      if (disabled || id === value || off.some((c) => c.id === id)) return;
      onChange(id);
    },
    disabled,
    disabledIds: off.map((c) => c.id),
    reasons: off.map((c) => `${c.label}: ${c.unavailable}`).join(" "),
    reasonsId,
  };
}
