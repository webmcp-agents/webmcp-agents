# @webmcp-agents/core

Show the person using a page what a WebMCP agent is doing: a ghost cursor that glides to the tool, types the agent's
values, clicks, and parks on a submit button while the browser waits for confirmation. It's driven entirely by WebMCP
lifecycle events, so **tools don't know it exists**, and it gets out of the way the moment the person moves.

The package also holds the tool model the other `@webmcp-agents/*` packages share: `defineWebTool` (a tool is `execute`
plus an optional `target`, with `fields`, `fill`, `match`, flags and `invoke`), `locate` (a control by role and name),
`createWebAgents` (put an app's tools on a page without a framework), a ref-counted tool registry, error codes for tool
results, a cross-browser `executeTool`, and the WebMCP types.

```sh
pnpm add @webmcp-agents/core
```

```ts
import { installAgentVisuals, onAgentEvent } from "@webmcp-agents/core";
import "@webmcp-agents/core/cursor.css";

// Before your app renders, so tools register through it.
const visuals = installAgentVisuals({ spotlight: true });

onAgentEvent((e) => console.debug("[agent]", e)); // start, fill, park, result, error, cancel, yield, resume
```

`cursor.css` imports in any bundler (Vite, Next.js with Turbopack, Astro). An optional second stylesheet,
`@webmcp-agents/core/cursor-native.css`, outlines Chrome's native `:tool-form-active` / `:tool-submit-active` states; it
is only useful on a page that runs native WebMCP without the visuals, and Turbopack refuses its pseudo-classes.

Nothing is added to the page's markup for the cursor: it finds the control a tool acts on by role and accessible name (the
tool's `title`, or its id read as words), or by the tool's `target`, and types each parameter into the field with that
`name` or label. A tool with no control on the page runs unseen; a confirm-gated one needs exactly one.

```ts
import { createWebAgents, defineWebTool } from "@webmcp-agents/core";

const clearCart = defineWebTool({
  id: "clear_cart",
  title: "Clear cart", // the button the cursor parks on
  description: "Empty the cart. The user confirms on the page.",
  destructive: true, // a flag: becomes the WebMCP hint destructiveHint
  requireConfirmation: true,
  execute: () => cart.clear(),
});

const listOrders = defineWebTool({
  id: "list_orders",
  description: "List past orders, newest first.",
  readOnly: true,
  match: "/orders", // on only while the path matches
  execute: () => cart.orders,
});

// Installs the cursor and follows the browser's URL itself: no router wiring.
const agents = createWebAgents({ tools: { clearCart, listOrders } });
agents.setAvailableTools([clearCart]);

await clearCart.invoke(); // call it the way an agent would: the cursor moves, confirmation applies
```

`toolname="<id>"` markers, CSS-selector targets and declarative `<form toolname>` tools still work.

`createWebAgents` loads a `document.modelContext` polyfill itself where the browser has no WebMCP (option
`polyfill`, default `"auto"`; `false` for native WebMCP only), as a chunk of its own that browsers with WebMCP never
download, and tools registered before it is there wait for it. A page that registers tools without `createWebAgents`
calls `loadWebMCPPolyfill()`, or imports `@webmcp-agents/core/polyfill` (`installWebMCPPolyfill`) or the side-effect
`@webmcp-agents/core/polyfill/auto`.

## Redaction

Passwords, card numbers, tokens, emails and the fields a tool marks stay out of what the library shows, logs or
exports about a call: the cursor's `fill` event and live region, the devtools, the chat's tool card, URLs and console
lines leaving the page, server logs. It is on by default. A tool marks its own fields; the page adds rules once:

```ts
import { configureRedaction } from "@webmcp-agents/core/redact";

const book = defineWebTool({
  id: "book_trip",
  description: "Book the trip for the traveler.",
  inputSchema: z.object({ fullName: z.string(), passport: z.string() }),
  sensitive: { input: ["passport"], output: ["bookingReference"], hideFromModel: true },
  execute: (traveler) => bookings.create(traveler),
});

configureRedaction({ keys: (defaults) => [...defaults, "loyaltyId"] });
```

A field that is `type="password"`, has a payment or one-time-code `autocomplete`, or sits inside
`[data-agent-sensitive]` is masked with no option at all. What the model receives is unchanged unless a tool sets
`hideFromModel`, and `onAgentEvent` listeners still get `args` and `result` as they are. It reduces accidental leakage;
it is not a security boundary against a hostile page, or a model that repeats data in prose.
`@webmcp-agents/core/redact` is its own entry and chunk (2.88 KB min+gz, budget 2.9 KB, no dependency).

Bundle budgets (min+gz, `pnpm --filter @webmcp-agents/core size`): the visuals alone (`installAgentVisuals`,
`onAgentEvent`) 10.55 KB (measured 10.49 KB); the whole package 18.6 KB (measured 18.58 KB); the redact entry 2.9 KB
(measured 2.88 KB). The polyfill chunk (2.45 KB) is loaded on demand and not counted.

## Other entries

| Entry | What it gives you |
| --- | --- |
| `@webmcp-agents/core/agent` | `defineWebAgent` and the model id types, shared by the page and the server |
| `@webmcp-agents/core/redact` | The page's redactor |
| `@webmcp-agents/core/polyfill` | The `document.modelContext` polyfill (`/polyfill/auto` installs it) |
| `@webmcp-agents/core/testing` | The Vitest kit: `test` with fixtures, `callTool`, `mockTool`, `fixture`, the matchers (`/vitest`, `/setup`, `/matchers`, `/playwright`, `/telemetry`) |

## Docs

- [How it works](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/concepts/how-it-works.mdx): why tools never know the cursor exists
- [The agent cursor](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/concepts/agent-cursor.mdx): options, yielding, confirmation, spotlight, styling
- [Tools](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/build/define-a-tool.mdx) and [Errors](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/concepts/errors.mdx)
- [Using it without React](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/(get-started)/installation/no-framework.mdx): `createWebAgents`
- [Browsers without WebMCP](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/more/polyfill.mdx): the polyfill it loads
- [API reference](https://github.com/webmcp-agents/webmcp-agents/blob/main/docs/reference/core/README.md)
