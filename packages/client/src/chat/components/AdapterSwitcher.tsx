import { slotProps, useChatContext, usePart } from "../customize/context";
import { type AdapterSwitcherState, useAdapterSwitcher } from "../hooks/use-adapter-switcher";
import { cn } from "../primitives/cn";
import { RadioGroup, RadioGroupItem } from "../primitives/radio-group";
import type { AgentAdapter } from "@webmcp-agents/core/internal";

export { adapterLabel } from "../hooks/use-adapter-switcher";

/** Props of `AdapterSwitcher`. */
export interface AdapterSwitcherProps {
  /** Every adapter, in order. */
  adapters: readonly AgentAdapter[];
  /** The selected adapter's id. */
  value: string;
  /** Switching is off (a run streams). */
  disabled: boolean;
  /** Switch to an adapter. */
  onChange(id: string): void;
}

/**
 * Which assistant answers (shown when the chat has several adapters). The slot (design D8): calls
 * `useAdapterSwitcher` once, then renders `components.AdapterSwitcher` with its result when the page replaced it,
 * else the built-in `AdapterSwitcherView`.
 */
export function AdapterSwitcher(props: AdapterSwitcherProps) {
  const ctx = useChatContext();
  const state = useAdapterSwitcher({ ...props, t: ctx.t });
  const Custom = ctx.components.AdapterSwitcher;
  if (Custom) {
    const { disabledIds: _ids, reasons: _reasons, reasonsId: _id, ...rest } = state;
    return <Custom {...slotProps(ctx, "adapterSwitcher", "wa-chat__switcher")} {...rest} />;
  }
  return <AdapterSwitcherView {...state} />;
}

/**
 * The built-in switcher, markup only: a segmented React Aria radio group. One Tab stop; the arrow keys move the
 * selection (mirrored in RTL) and skip the assistants that cannot run, whose reasons are a visible line under it.
 */
export function AdapterSwitcherView({
  label,
  adapters,
  selected,
  select,
  disabled,
  disabledIds,
  reasons,
  reasonsId,
}: AdapterSwitcherState) {
  const part = usePart();
  const group = part("adapterSwitcher", "wa-chat__switcher");
  const why = part("adapterReasons");
  return (
    <>
      <RadioGroup
        {...group}
        className={cn("wa:mx-pad wa:mt-md wa:w-auto wa:flex wa:gap-1 wa:rounded-card wa:bg-muted wa:p-0.5", group.className)}
        aria-label={label}
        aria-describedby={reasons ? reasonsId : undefined}
        orientation="horizontal"
        value={selected}
        onChange={select}
        isDisabled={disabled}
      >
        {adapters.map((a) => {
          const option = part("adapterOption", "wa-chat__switch");
          const dot = part("adapterDot", "wa-chat__dot");
          return (
            <RadioGroupItem
              key={a.id}
              {...option}
              value={a.id}
              isDisabled={disabledIds.includes(a.id)}
              data-state={a.state}
              className={cn(
                "wa:min-w-0 wa:flex-1 wa:justify-center wa:gap-sm wa:rounded-control wa:px-lg wa:min-h-control-md wa:text-small wa:text-muted-foreground wa:data-hovered:text-foreground wa:data-selected:bg-background wa:data-selected:text-foreground wa:data-selected:shadow-control wa:data-focus-visible:focus-ring wa:[&>[data-slot=radio-group-indicator]]:hidden",
                option.className,
              )}
            >
              <span
                {...dot}
                data-state={a.state}
                aria-hidden="true"
                className={cn(
                  "wa:size-dot wa:shrink-0 wa:rounded-pill wa:bg-muted-foreground wa:data-[state=ready]:bg-success wa:data-[state=off]:bg-transparent wa:data-[state=off]:ring-1 wa:data-[state=off]:ring-muted-foreground wa:data-[state=off]:ring-inset",
                  dot.className,
                )}
              />
              <span className="wa:truncate">{a.label}</span>
            </RadioGroupItem>
          );
        })}
      </RadioGroup>
      {reasons && (
        <p {...why} id={reasonsId} className={cn("wa:mx-pad wa:mt-1 wa:mb-0 wa:text-xs wa:text-muted-foreground", why.className)}>
          {reasons}
        </p>
      )}
    </>
  );
}
