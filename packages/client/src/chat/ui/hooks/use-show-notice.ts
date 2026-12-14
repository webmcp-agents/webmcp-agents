/**
 * `show_notice`'s data for its markup (design D7): the tone, and what it means for the alert's look, role and icon.
 * The markup is `components/show-notice.tsx`.
 */
import type { IconName } from "../../customize/types";
import type { ChatComponentProps } from "../types";

/** The input of `show_notice`. */
export interface ShowNoticeInput {
  text: string;
  title?: string;
  /** Default "info". */
  tone?: "info" | "success" | "warning" | "error";
}

/** What `useShowNotice` returns to the markup. */
export interface ShowNoticeState {
  /** The tone, `info` when the model gave none. */
  tone: NonNullable<ShowNoticeInput["tone"]>;
  /** The alert's look. */
  variant: "default" | "destructive" | "success";
  /** `alert` for an error (read at once), `status` for the others (read politely). */
  role: "alert" | "status";
  /** The tone's icon: the tone is shown by shape as well as colour (K5), and said in words (a hidden prefix). */
  icon: IconName;
}

const ICONS: Record<ShowNoticeState["tone"], IconName> = { info: "info", success: "check", warning: "alert", error: "alert" };

/** `show_notice`'s data: the tone's look, role and icon. */
export function useShowNotice({ input }: ChatComponentProps<ShowNoticeInput, never>): ShowNoticeState {
  const tone = input.tone ?? "info";
  return {
    tone,
    variant: tone === "error" ? "destructive" : tone === "success" ? "success" : "default",
    role: tone === "error" ? "alert" : "status",
    icon: ICONS[tone],
  };
}
