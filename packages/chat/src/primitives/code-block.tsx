/**
 * Code block: shadcn's aria-nova `code-block` (shadcn@4.24.1, 2026-12-13, MIT), edited for the chat (design D1):
 * `wa:` classes on tokens; Shiki highlighting dropped (the chat shows plain code); the copy button is markup only, its
 * state comes from `useCopy` (`../hooks/use-copy`) through props, and its labels are props (localized); line
 * numbers and added/removed lines were dropped (arbitrary `content-[…]` values). Internal to the package.
 */
import type { ComponentProps } from "react";
import { Icon } from "../components/icons";
import { Button, type ButtonProps } from "./button";
import { cn } from "./cn";
import { SR_ONLY_CLASS } from "./sr-only";

/** Props of `CodeBlock`. */
export type CodeBlockProps = ComponentProps<"div"> & {
  /** `"destructive"` for an error's text. Default `"default"`. */
  variant?: "default" | "destructive";
};

/** The frame: a bordered box whose actions show on hover and focus (always on touch screens). */
export function CodeBlock({ className, variant = "default", ...props }: CodeBlockProps) {
  return (
    <div
      data-slot="code-block"
      data-variant={variant}
      className={cn(
        "wa:group/code-block wa:relative wa:flex wa:w-full wa:min-w-0 wa:flex-col wa:overflow-hidden wa:rounded-control wa:border wa:border-input wa:bg-input-background wa:text-sm wa:text-foreground wa:data-[variant=destructive]:border-destructive wa:data-[variant=destructive]:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

/** A header row (a language name, actions). */
export function CodeBlockHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-header"
      className={cn("wa:flex wa:min-w-0 wa:shrink-0 wa:items-center wa:gap-2 wa:px-3 wa:pt-2 wa:text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The header's title. */
export function CodeBlockTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-title"
      className={cn("wa:min-w-0 wa:truncate wa:font-sans wa:text-xs wa:font-medium wa:text-foreground", className)}
      {...props}
    />
  );
}

/** The actions; outside a header they float at the block's top end. */
export function CodeBlockActions({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-actions"
      className={cn(
        "wa:absolute wa:end-1 wa:top-1 wa:z-10 wa:flex wa:shrink-0 wa:items-center wa:gap-1 wa:opacity-0 wa:transition-opacity wa:group-focus-within/code-block:opacity-100 wa:group-hover/code-block:opacity-100 wa:pointer-coarse:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

/** Props of `CodeBlockCopyButton`. */
export type CodeBlockCopyButtonProps = Omit<ButtonProps, "children" | "onPress" | "aria-label"> & {
  /** True right after a copy (from `useCopy`): the check icon and the "copied" announcement. */
  copied: boolean;
  /** Copies the code (`useCopy().copy` with the block's text). */
  onCopy(): void;
  /** The button's name before a copy (`messages.code.copy`). */
  copyLabel: string;
  /** The button's name and the announcement after a copy (`messages.code.copied`). */
  copiedLabel: string;
};

/** The copy button, with a polite live region that says "copied". */
export function CodeBlockCopyButton({
  copied,
  onCopy,
  copyLabel,
  copiedLabel,
  variant = "ghost",
  size = "icon-xs",
  className,
  ...props
}: CodeBlockCopyButtonProps) {
  return (
    <>
      <Button
        data-slot="code-block-copy-button"
        data-copied={copied || undefined}
        variant={variant}
        size={size}
        aria-label={copied ? copiedLabel : copyLabel}
        className={cn("wa:bg-background", className)}
        onPress={onCopy}
        {...props}
      >
        <Icon name={copied ? "check" : "copy"} />
      </Button>
      <span data-slot="code-block-copy-status" aria-live="polite" className={SR_ONLY_CLASS}>
        {copied ? copiedLabel : ""}
      </span>
    </>
  );
}

/** Props of `CodeBlockContent`. */
export type CodeBlockContentProps = ComponentProps<"pre"> & {
  /** Wrap long lines instead of scrolling sideways. Default false. */
  wrap?: boolean;
};

/**
 * The code: a focusable `<pre>` (so a keyboard can scroll it), always left to right, scrolling sideways with faded
 * edges unless `wrap`.
 */
export function CodeBlockContent({ className, children, wrap = false, ...props }: CodeBlockContentProps) {
  return (
    <pre
      data-slot="code-block-content"
      data-wrap={wrap || undefined}
      dir="ltr"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must take focus to scroll by keyboard
      tabIndex={0}
      className={cn(
        "wa:m-0 wa:min-h-0 wa:min-w-0 wa:scroll-fade-x wa:overflow-auto wa:px-3 wa:py-3 wa:text-start wa:font-mono wa:text-xs wa:leading-normal wa:outline-none wa:focus-visible:focus-ring wa:group-has-data-[slot=code-block-header]/code-block:pt-2 wa:data-wrap:wrap-break-word wa:data-wrap:whitespace-pre-wrap",
        className,
      )}
      {...props}
    >
      <code data-slot="code-block-code">{children}</code>
    </pre>
  );
}

/** A footer row. */
export function CodeBlockFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="code-block-footer"
      className={cn("wa:flex wa:min-w-0 wa:shrink-0 wa:items-center wa:gap-2 wa:px-3 wa:pb-2 wa:text-muted-foreground", className)}
      {...props}
    />
  );
}
