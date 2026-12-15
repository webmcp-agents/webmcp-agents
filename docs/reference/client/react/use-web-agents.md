---
description: "Reads the nearest <WebAgentsProvider>: its tool registry, runtime cursor controls, pathname, the tools enabled right now and the agent server's manifest."
---

# `useWebAgents`

Reads the nearest [`<WebAgentsProvider>`](./web-agents-provider.md): its tool registry, runtime cursor controls, pathname, the tools enabled right now and the [agent server's](../../../server/index.mdx) manifest. Reach for it when a component has to change the cursor (spotlight, yield), list the tools on the page, or show what the server offers. `useWebAgents({ optional: true })` returns `null` outside a provider, for UI that also works without one.

## Import

```ts
import { useWebAgents } from "@webmcp-agents/client/react";
import type {
  AgentServerManifest, UseWebAgentsOptions, WebAgentsValue, WebAgentsVisuals,
} from "@webmcp-agents/client/react";
```

## Example

A button that turns the spotlight on at runtime. It sits inside the provider; with `visuals={false}` there is no cursor and `visuals` is `null`.

<include meta='title="components/spotlight-button.tsx"'>/_examples/shared/reference/client/react/use-web-agents.tsx</include>

Where a component must also work without a provider, ask for the optional value:

```tsx
const ctx = useWebAgents({ optional: true });
ctx?.ensureVisuals(); // the provider installs its cursor lazily
```

## Options

| Name | Type | Default | Description |
|---|---|---|---|
| `optional` | `boolean` | `false` | Return `null` outside a provider instead of throwing: for UI that also works without one. `useOptionalWebAgents()`, the earlier spelling, is gone ([Migration](../../../more/migration.mdx#use-optional-web-agents)). |

## Returns

A `WebAgentsValue`. Outside a provider `useWebAgents()` throws `"useWebAgents must be used inside <WebAgentsProvider>"`, and `useWebAgents({ optional: true })` returns `null`. It re-renders when the enabled tools or the manifest change.

| Name | Type | Description |
|---|---|---|
| `registry` | `ToolRegistry` | The registry behind the provider's [`createWebAgents`](../../core/create-web-agents.md): its `tools` catalog, which ids are on. See [`createToolRegistry`](../../core/create-tool-registry.md). |
| `visuals` | `WebAgentsVisuals \| null` | Runtime control of the cursor the provider installed: `setSpotlight(value)` and `setYieldToUser(value)`, each taking a boolean or its options object. `null` with `visuals={false}`. |
| `pathname` | `string` | The pathname tools are matched against: the earlier-form `pathname` prop, else the browser's. |
| `getContext()` | `() => unknown` | The latest earlier-form `context` prop, read when a tool runs. |
| `ensureVisuals()` | `() => void` | Install the cursor now if it is not yet. A tool must register after it to be animated. |
| `enabledTools` | `readonly string[]` | The ids of the catalog tools registered with WebMCP right now, sorted: the same array until the set changes, `[]` during server rendering. Replaces `useEnabledTools()` ([Migration](../../../more/migration.mdx#use-enabled-tools)). |
| `manifest` | `AgentServerManifest \| undefined` | What the agent server at the provider's `endpoint` offers: `agents`, `chat` (`enabled`, `models`, `default`), `transcription`, `speech`, `realtime`, `telemetry`, `session`. `undefined` while it loads, when it could not be read, and with `endpoint={false}`. |
| `server` | `AgentServerClient \| null` | The agent server's client ([`AgentServerClient`](../../core/agent-server.md#returns)), which the chat and the voice engines use (its session, each route's URL). `null` with `endpoint={false}`. An app reads `manifest`. |
| `endpointSet` | `boolean` | The provider was given its `endpoint`, rather than the default. |

## Notes

- `setSpotlight` and `setYieldToUser` act on the cursor the provider holds at that moment. They do nothing while none is installed.
- The context value changes with the pathname. Code that only needs `getContext` or `ensureVisuals` (both stable) should depend on those, not on the whole value.
- The `spotlight` and `yieldToUser` values in the provider's `visuals` prop are also applied when they change, so a later prop change can overwrite a value set here.

## See also

- [Add the chat](../../../build/add-the-chat.mdx) reads the provider this way; the [devtools](../../../build/devtools.mdx) use core's [`currentAgentVisuals`](../../core/current-agent-visuals.md) instead
- [`WebAgentsProvider`](./web-agents-provider.md)
- [`installAgentVisuals`](../../core/install-agent-visuals.md) (`AgentVisuals`, `SpotlightOptions`, `YieldOptions`)
- [`createToolRegistry`](../../core/create-tool-registry.md)
- [The agent server](../../../server/index.mdx), whose manifest this reads
