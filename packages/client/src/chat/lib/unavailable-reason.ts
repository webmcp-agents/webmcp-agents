/**
 * Why a voice piece cannot run here, in the page's language: what a disabled voice button's tooltip says, so the
 * person learns it without pressing. Pure (no React): the voice hooks import it.
 */
import type { MessageKey, Translate } from "../customize/types";
import type { AdapterStatus } from "@webmcp-agents/core/internal";

/**
 * The sentence for an `unavailable` status: its catalog `code` worded by the chat ("Voice isn't set up on this
 * site."), else the piece's own `reason`. `null` for every other status: there is nothing to explain.
 */
export function unavailableReason(status: AdapterStatus | undefined, t: Translate): string | null {
  if (status?.state !== "unavailable") return null;
  return status.code ? t(`errors.${status.code}` as MessageKey) : status.reason || null;
}
