import {
  AgentChat,
  type ChatComponents,
} from "@webmcp-agents/client/chat";

// Your own chip. `remove` is there on the composer's chips only, not on
// a sent message's quotes; `removeLabel` names the quote it removes.
const QuoteChip: ChatComponents["QuoteChip"] = ({
  partProps,
  quote,
  remove,
  removeLabel,
  shortenedLabel,
}) => (
  <li {...partProps}>
    <q>{quote.text}</q>
    {shortenedLabel && <small>{shortenedLabel}</small>}
    {remove && (
      <button type="button" aria-label={removeLabel} onClick={remove}>
        ×
      </button>
    )}
  </li>
);

export function Chat() {
  return <AgentChat textSelection components={{ QuoteChip }} />;
}
