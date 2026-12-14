---
description: "A message, a conversation's last user message, or the rendered chat carries a quoted passage."
---

# `toHaveQuote`

Checks what the person quoted from the page ([`textSelection`](../../client/chat/agent-chat.md)). `received` is an
`AgentMessage`, a conversation (`AgentMessage[]`: its last user message, so `session.messages` works), or an element
(the chat, its composer or one message: the quote chips in it, pending or sent). It passes when one of the quotes
contains the string, matches the RegExp, or satisfies the asymmetric matcher. The failure lists the quotes it found.

## Import

```ts
import "@webmcp-agents/core/testing/matchers"; // in setupFiles (the main entry and ./setup register them too)
```

## Example

```ts
await user.select("Hand wash recommended.");
await user.click(chat.part("quoteButton")!);
await userEvent.type(box, "is it dishwasher safe?{Enter}");
expect(adapter.requests[0]!.messages).toHaveQuote("Hand wash");
expect(chat.host).toHaveQuote(/hand wash/i);
```

A failure reads like this:

```text
Expected the message "u1" to carry a quote matching "Made in Portugal".
Its quotes:
  1. "Stoneware, 350 ml."
```

## Options

`expect(received).toHaveQuote(expected)`.

| Name | Type | Default | Description |
|---|---|---|---|
| `expected` | `string \| RegExp \| AsymmetricMatcher` | — | Required. A string a quote contains, a RegExp a quote matches, or an asymmetric matcher (`expect.stringMatching(…)`). |

## Returns

Nothing: it passes, or fails the test with the quotes it found (`(none)` when there were none).

## Notes

- Only quote parts count: the person's own words in the same message are not a quote.
- A value that is neither a message, a conversation nor an element fails with a sentence, under `.not` too.

## See also

- [`user`](./user.md) (`user.select`)
- [`AgentChat`](../../client/chat/agent-chat.md) (`textSelection`)
- [Quote the page](../../../more/text-selection.mdx)
