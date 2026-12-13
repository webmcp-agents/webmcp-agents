import { slotProps, useChatContext, usePart } from "../customize/context";
import { useWorking, type WorkingState } from "../hooks/use-working";
import { cn } from "../primitives/cn";
import { Spinner } from "../primitives/spinner";

/**
 * The working indicator, while the agent works and nothing else shows it (no text streaming, no tool running). The
 * slot (design D8): `components.Working` gets the hook's result when the page replaced it, else `WorkingView`.
 */
export function Working() {
  const ctx = useChatContext();
  const state = useWorking(ctx.t);
  const Custom = ctx.components.Working;
  if (Custom) return <Custom {...slotProps(ctx, "working", "wa-chat__typing")} {...state} />;
  return <WorkingView {...state} />;
}

/** The built-in indicator, markup only: a spinner and its visible label, one status for screen readers. */
export function WorkingView({ label }: WorkingState) {
  const part = usePart();
  const row = part("working", "wa-chat__typing");
  const text = part("workingLabel");
  const frame = part("workingSpinner");
  const ring = part("workingDot");
  return (
    <div
      {...row}
      className={cn("wa:flex wa:items-center wa:gap-sm wa:px-xl wa:py-lg wa:text-small wa:text-muted-foreground", row.className)}
      role="status"
    >
      {/* the ring: `workingSpinner` frames it, `workingDot` (0.4.0's dots) is the ring itself */}
      <span {...frame} aria-hidden="true" className={cn("wa:inline-flex", frame.className)}>
        <span {...ring} className={cn("wa:inline-flex", ring.className)}>
          <Spinner />
        </span>
      </span>
      <span {...text}>{label}</span>
    </div>
  );
}
