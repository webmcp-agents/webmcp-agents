/**
 * `show_notice`: a short note with a tone (info, success, warning, error). The tone is said in words too (a visually
 * hidden prefix), never by color alone. Shown and answered at once.
 */
import { SR_ONLY } from "../../customize/context";
import { defineChatComponent } from "../define";
import type { ChatComponentProps } from "../types";
import { Paragraphs, useUI } from "./shared";

/** The input of `show_notice`. */
export interface ShowNoticeInput {
  text: string;
  title?: string;
  /** Default "info". */
  tone?: "info" | "success" | "warning" | "error";
}

function ShowNotice({ input, state }: ChatComponentProps<ShowNoticeInput, never>) {
  const { t, part, unstyled } = useUI();
  const tone = input.tone ?? "info";
  return (
    <div {...part("uiNotice", "wa-chat__ui-notice")} data-tone={tone} data-state={state}>
      <span {...part("uiHint", "wa-chat__sr", unstyled ? SR_ONLY : undefined)}>{`${t(`ui.tone.${tone}`)}: `}</span>
      {input.title && <p {...part("uiTitle", "wa-chat__ui-title")}>{input.title}</p>}
      <Paragraphs text={input.text} />
    </div>
  );
}

/** Show a short notice. Answered "shown" at once. */
export const showNotice = /* @__PURE__ */ defineChatComponent<ShowNoticeInput, never>({
  id: "show_notice",
  description:
    'Show a short notice in the chat with a tone: "info", "success", "warning" or "error". Use it for something the user must not miss (an item out of stock, an order placed). It is shown at once; the result says so.',
  inputSchema: {
    type: "object",
    properties: {
      text: { type: "string", minLength: 1, maxLength: 1000 },
      title: { type: "string", maxLength: 120 },
      tone: { type: "string", enum: ["info", "success", "warning", "error"] },
    },
    required: ["text"],
  },
  render: (props) => <ShowNotice {...props} />,
});
