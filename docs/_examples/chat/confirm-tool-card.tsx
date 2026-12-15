import {
  AgentChat,
  type ChatComponents,
} from "@webmcp-agents/client/chat";

import { shopper } from "@/agents";

// Your own card. confirmProps / declineProps are there only while
// the call waits on its confirmation. No onClick: core accepts the
// person's own click on these buttons, inside the chat.
const ToolCard: ChatComponents["ToolCard"] = ({
  partProps,
  call,
  t,
  confirmProps,
  declineProps,
}) => (
  <div {...partProps}>
    <strong>{call.tool}</strong>
    {call.prompt && <p>{call.prompt}</p>}
    {confirmProps && declineProps && (
      <div className="my-card-actions">
        <button {...confirmProps}>{t("tool.confirm")}</button>
        <button {...declineProps}>{t("tool.decline")}</button>
      </div>
    )}
  </div>
);

export function Chat() {
  return <AgentChat agent={shopper} components={{ ToolCard }} />;
}
