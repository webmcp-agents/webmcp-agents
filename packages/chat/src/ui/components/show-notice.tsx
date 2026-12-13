/**
 * `show_notice`: a short note with a tone (info, success, warning, error), on the chat's `Alert`. The tone is shown by
 * an icon as well as colour, and said in words (a visually hidden prefix); only an error is an `alert` (K5). Shown
 * and answered at once. The data is `../hooks/use-show-notice.ts`.
 */
import { Icon } from "../../components/icons";
import { SR_ONLY } from "../../customize/context";
import { Alert, AlertContent, AlertTitle } from "../../primitives/alert";
import { cn } from "../../primitives/cn";
import { SR_ONLY_CLASS } from "../../primitives/sr-only";
import { defineChatComponent } from "../define";
import { type ShowNoticeInput, useShowNotice } from "../hooks/use-show-notice";
import type { ChatComponentProps } from "../types";
import { Paragraphs, useUI } from "./shared";

export type { ShowNoticeInput } from "../hooks/use-show-notice";

function ShowNotice(props: ChatComponentProps<ShowNoticeInput, never>) {
  const { input, state } = props;
  const { t, part, unstyled } = useUI();
  const s = useShowNotice(props);
  const notice = part("uiNotice", "wa-chat__ui-notice");
  const title = part("uiTitle", "wa-chat__ui-title");
  const tone = part("uiHint", "wa-chat__sr", unstyled ? SR_ONLY : undefined);
  return (
    <Alert
      {...notice}
      className={cn(s.tone === "warning" && "wa:border-warning wa:text-warning", notice.className)}
      variant={s.variant}
      role={s.role}
      data-tone={s.tone}
      data-state={state}
    >
      <Icon name={s.icon} />
      <AlertContent>
        <span {...tone} className={cn(SR_ONLY_CLASS, tone.className)}>{`${t(`ui.tone.${s.tone}`)}: `}</span>
        {input.title && (
          <AlertTitle {...title} className={cn("wa:m-0", title.className)} dir="auto">
            {input.title}
          </AlertTitle>
        )}
        <Paragraphs text={input.text} />
      </AlertContent>
    </Alert>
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
