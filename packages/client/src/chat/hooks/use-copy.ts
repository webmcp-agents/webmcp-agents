import { useCallback, useEffect, useState } from "react";

/** Options of `useCopy`. */
export interface UseCopyOptions {
  /** How long "copied" stays true after a copy, in ms. Default 2000, as shadcn's code block. */
  resetMs?: number;
}

/** What `useCopy` returns. */
export interface UseCopyResult {
  /** True for `resetMs` after a successful copy: the button shows a check and the live region says so. */
  copied: boolean;
  /** Writes `text` to the clipboard. A refused write (no permission, insecure context) leaves `copied` false. */
  copy(text: string): void;
}

/**
 * The state of a copy button: the clipboard write and the "copied" flag that resets itself. The logic of shadcn's
 * `CodeBlockCopyButton`, moved out of the primitive so the primitive stays markup (design D7).
 */
export function useCopy({ resetMs = 2000 }: UseCopyOptions = {}): UseCopyResult {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), resetMs);
    return () => clearTimeout(timeout);
  }, [copied, resetMs]);

  const copy = useCallback((text: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => {},
    );
  }, []);

  return { copied, copy };
}
