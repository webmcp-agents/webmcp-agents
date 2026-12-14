/**
 * Spinner: shadcn's aria-nova `spinner` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1): the
 * drawing is the chat's own `spinner` icon (no lucide-react), the label is a prop (the chat's strings are
 * localized), and it turns with the `animate-spin` token animation (stopped under reduced motion by tokens.css).
 * Internal to the package.
 */
import { Icon } from "../components/icons";
import { cn } from "./cn";

/** Props of `Spinner`. */
export interface SpinnerProps {
  /**
   * What is loading, read by screen readers (`role="status"`). Leave it out when the text next to the spinner
   * already says it: the spinner is then hidden from assistive technology.
   */
  label?: string;
  /** Extra classes. */
  className?: string;
}

/** A turning ring for "working on it". */
export function Spinner({ label, className }: SpinnerProps) {
  const classes = cn("wa:inline-flex wa:size-4 wa:shrink-0 wa:animate-spin wa:[&_svg]:size-full", className);
  if (!label) {
    return (
      <span data-slot="spinner" aria-hidden="true" className={classes}>
        <Icon name="spinner" />
      </span>
    );
  }
  return (
    <span data-slot="spinner" role="status" aria-label={label} className={classes}>
      <Icon name="spinner" />
    </span>
  );
}
