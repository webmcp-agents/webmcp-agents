/**
 * Collapsible: shadcn's aria-nova `collapsible` (shadcn@4.24.1, 2026-12-13, MIT) on React Aria's `Disclosure`,
 * unchanged but for the header and TSDoc (design D1). Unstyled: the parts that use it (reasoning, a tool step's
 * details, a sub-agent's steps) style the trigger and panel. Internal to the package.
 */
import {
  DisclosurePanel as CollapsibleContentPrimitive,
  Disclosure as CollapsiblePrimitive,
  type DisclosurePanelProps,
  type DisclosureProps,
} from "react-aria-components";

/**
 * A section that opens and closes. Uncontrolled with `defaultExpanded`, controlled with `isExpanded` +
 * `onExpandedChange`. The panel is `hidden="until-found"` while closed, so find-in-page still opens it.
 */
export function Collapsible(props: DisclosureProps) {
  return <CollapsiblePrimitive data-slot="collapsible" {...props} />;
}

/** The content shown while open; its height is `--disclosure-panel-height` for a transition. */
export function CollapsibleContent(props: DisclosurePanelProps) {
  return <CollapsibleContentPrimitive data-slot="collapsible-content" {...props} />;
}
