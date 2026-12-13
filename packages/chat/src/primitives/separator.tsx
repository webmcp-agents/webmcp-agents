/**
 * Separator: shadcn's aria-nova `separator` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Separator`, edited for
 * the chat (design D1): `wa:` classes. Internal to the package.
 */
import type { ComponentProps } from "react";
import { Separator as SeparatorPrimitive } from "react-aria-components";
import { cn } from "./cn";

/** A one-pixel rule, horizontal by default (`orientation="vertical"` between items in a row). */
export function Separator({
  className,
  orientation = "horizontal",
  ...props
}: Omit<ComponentProps<typeof SeparatorPrimitive>, "className"> & {
  /** Extra classes. */
  className?: string;
}) {
  return (
    <SeparatorPrimitive
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "wa:block wa:shrink-0 wa:border-0 wa:bg-border wa:aria-[orientation=vertical]:w-px wa:aria-[orientation=vertical]:self-stretch wa:not-aria-[orientation=vertical]:h-px wa:not-aria-[orientation=vertical]:w-full",
        className,
      )}
      {...props}
    />
  );
}
