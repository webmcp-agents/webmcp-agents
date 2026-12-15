/**
 * Label: shadcn's aria-nova `label` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Label`, edited for the chat
 * (design D1): `wa:` classes, disabled reads the disabled ink instead of an opacity. Internal to the package.
 */
import { LabelContext, Label as LabelPrimitive, type LabelProps } from "react-aria-components";
import { cn } from "./cn";

/**
 * A label. Inside a React Aria field (`TextField`, `RadioGroup`, `Select`, `Checkbox`) it is wired to the field by
 * context; with `htmlFor` and no `slot` it opts out of that context and labels the element with that id.
 */
export function Label({ className, htmlFor, slot, ...props }: LabelProps) {
  const label = (
    <LabelPrimitive
      data-slot="label"
      className={cn(
        "wa:flex wa:items-center wa:gap-2 wa:text-sm wa:leading-tight wa:font-medium wa:select-none wa:group-data-disabled:text-disabled-subtle-foreground",
        className,
      )}
      {...props}
      htmlFor={htmlFor}
      slot={slot}
    />
  );
  if (htmlFor && slot === undefined) return <LabelContext.Provider value={null}>{label}</LabelContext.Provider>;
  return label;
}
