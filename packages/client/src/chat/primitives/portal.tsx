/**
 * Portal: where React Aria renders overlays (tooltips, the select's popover). Not from shadcn. React Aria portals to
 * `document.body` by default, outside `.wa-chat`, where the chat's tokens and scoped utilities do not apply; the
 * chat's shell wraps its tree in `ChatPortal` with its own root so overlays land inside it. Uses React Aria's
 * `UNSAFE_PortalProvider` (react-aria; "unsafe" only in that the container must stay mounted while overlays are
 * open, which the chat root does). Internal to the package.
 */
import type { ReactNode } from "react";
import { UNSAFE_PortalProvider } from "react-aria";

/** Props of `ChatPortal`. */
export interface ChatPortalProps {
  /** The element overlays render into: the chat root (`.wa-chat`), or null before it mounts (then `document.body`). */
  container: HTMLElement | null;
  /** The chat's tree. */
  children: ReactNode;
}

/** Makes every React Aria overlay under it render inside `container`. */
export function ChatPortal({ container, children }: ChatPortalProps) {
  return <UNSAFE_PortalProvider getContainer={container ? () => container : undefined}>{children}</UNSAFE_PortalProvider>;
}
