import { AgentChat } from "@webmcp-agents/client/chat";
import { dga } from "@webmcp-agents/client/themes/dga";

import { shopper } from "@/agents";

// DGA's colors, states, shapes and type, in light and dark.
// dga({ font: false }) keeps your page's font instead.
const theme = dga();

export function Chat() {
  return <AgentChat agent={shopper} theme={theme} />;
}
