---
slug: reference/core
description: "@webmcp-agents/core shows the person on the page what a WebMCP agent is doing: a ghost cursor that types, clicks and parks for a confirmation."
---

# `@webmcp-agents/core`

`@webmcp-agents/core` shows the person using a page what a WebMCP agent is doing: a ghost cursor that glides to the tool, types the agent's values, clicks, and parks on a submit button while the browser waits for confirmation. The visual layer is driven only by WebMCP lifecycle events, so tools don't know it exists, and it gets out of the way the moment the user moves. It is the package `@webmcp-agents/client` and `@webmcp-agents/server` both build on, and holds what the page and the server share: `defineWebTool` (a tool is `execute`, plus an optional `target`), `createWebAgents` (the framework-free entry that follows the URL), a locator that finds controls by role and name, a ref-counted tool registry, deferred release helpers, error codes for tool results, a cross-browser `executeTool`, and the WebMCP types.

```sh
pnpm add @webmcp-agents/core
```

```ts
import { createWebAgents, defineWebTool } from "@webmcp-agents/core";
import "@webmcp-agents/core/cursor.css";

const getCart = defineWebTool({
  id: "get_cart",
  description: "Read the cart: lines and total.",
  readOnly: true,
  execute: () => ({ lines: 2, total: "$46.00" }),
});

createWebAgents({ tools: { getCart } });
```

## Define and run tools

The APIs a reader meets first: define a tool, put the catalog on the page, find controls.

| API | Description |
|---|---|
| [`defineWebTool`](./define-web-tool.md) | Define a tool once for WebMCP, devtools and server agents; `tool.invoke` calls it like an agent. Includes `WebTool`, `WebToolConfig`, `WebToolContext`, `Register`, `RegisteredContext`, `TargetFn`, `ToolTarget`, `WebToolAnnotations`, `WebToolInputError`. |
| [`createWebAgents`](./create-web-agents.md) | Put an app's tools on the page without a framework: installs the cursor, registers tools by availability and `match`, follows the URL. Includes `WebAgentsOptions`, `WebAgents`, `WebToolCatalog`, `AvailableTools`, and `getRegisteredWebTool`. |
| [`locate`](./locate.md) | Find a control by role and accessible name. Includes `ToolLocator`, `FieldTarget`. |
| [`matchPath`](./match-path.md) | Match a pathname against a route pattern, as a tool's `match` does. |
| [`watchPathname`](./watch-pathname.md) | Call a listener whenever the URL changes without a page load. |
| [`currentAgentVisuals`](./current-agent-visuals.md) | The cursor controls of the started `createWebAgents` or provider, for UI beside it (the devtools' Settings). |
| [`inspectTools`](./inspect-tools.md) | Where each tool's cursor would go and what it would type, as the cursor finds it. Includes `ToolInspection`, `ToolControls`. |

## Visual layer

| API | Description |
|---|---|
| [`installAgentVisuals`](./install-agent-visuals.md) | Install the ghost cursor, spotlight and yield-to-user layer. Includes `AgentVisualsOptions`, `AgentVisuals`, `SpotlightOptions`, `YieldOptions`. |
| [`@webmcp-agents/core/cursor.css`](./cursor-css.md) | The stylesheet for the cursor, ring, tag, spotlight and agent states; `cursor-native.css` (optional) adds Chrome's native states. |
| [`onAgentEvent`](./on-agent-event.md) | Subscribe to agent activity. Includes `AgentEvent`. |
| [`waitingForUser`](./waiting-for-user.md) | Say that a tool is waiting for the person. |
| [`UI_HOST_ATTR`](./ui-host-attr.md) | The attribute that marks library UI, so input there never yields the cursor. |
| [`CONFIRM_ATTR` / `DECLINE_ATTR`](./confirm-attributes.md) | The markers that let a button inside library UI confirm or decline a waiting tool on the person's click. |

## Registering tools

Usually done for you by `createWebAgents`, the registry or the React hooks; reach for these to register by hand.

| API | Description |
|---|---|
| [`registerWebTool`](./register-web-tool.md) | Register a `WebTool` (or a function returning one) with `document.modelContext`. |
| [`toModelContextTool`](./to-model-context-tool.md) | Adapt a `WebTool` to the shape `registerTool` takes. Includes `ToModelContextToolOptions`. |
| [`createToolRegistry`](./create-tool-registry.md) | Decide which catalog tools are registered, ref-counted. Includes `ToolRegistry`, `ToolRegistryOptions`. |
| [`createCallTracker`](./create-call-tracker.md) | Count a tool's in-flight calls. Includes `CallTracker`. |
| [`deferRelease`](./defer-release.md) | Unregister later, after calls settle. Includes `RESPONSE_GRACE_MS`, `DeferReleaseOptions`. |
| [`webToolSignature`](./web-tool-signature.md) | The part of a tool WebMCP sees, as a string to compare. |
| [`isWebMCPAvailable`](./is-webmcp-available.md) | Check whether the page has `document.modelContext`. |
| [`loadWebMCPPolyfill`](./load-webmcp-polyfill.md) | Load the polyfill where the browser has no WebMCP, as `createWebAgents` does. Includes `PolyfillOption`, and the `@webmcp-agents/core/polyfill` entries. |
| [`whenModelContext`](./when-model-context.md) | Run code once the page has `document.modelContext`, native or polyfilled. |
| [`ConfirmationUnavailableError`](./confirmation-unavailable-error.md) | Thrown when a confirm-gated tool has no control to click, or several. |

## Calling tools and results

| API | Description |
|---|---|
| [`executeTool`](./execute-tool.md) | Call a page's tool by name like an agent, across Chrome builds and the polyfill. Includes `normalizeToolResult`, `ExecuteToolOptions`. |
| [`toolError`](./tool-error.md) | Build and read coded failures. Includes `ToolErrorCode`, `RETRYABLE`, `toolErrorCode`. |
| [`WebToolError`](./web-tool-error.md) | Throw from a tool to pick the error code the agent gets. |
| [`errorResult`](./error-result.md) | Small result helpers: `errorResult`, `errorText`, `isErrorText`, `isAbortError`, `toToolResult`. |
| [`writeControl`](./write-control.md) | Writes a value into a native form control the way a person's input would, so the page's own listeners hear it. Includes `FieldControl`, `FieldValue`. Reference tier. |
| [WebMCP types](./webmcp-types.md) | `ModelContext`, `ModelContextTool`, `ModelContextToolInfo`, `ModelContextToolResult`, `ModelContextExecuteOptions`, `ToolEvent`, `JSONSchema`, and the globals. |

## Redaction

`@webmcp-agents/core/redact`, its own entry: it keeps secrets out of what the library shows, logs or exports about a tool call. It is on by default. See [the entry's page](./redact/redact.md) for where it applies, and what it does not do.

| API | Description |
|---|---|
| [`@webmcp-agents/core/redact`](./redact/redact.md) | The entry: what is redacted where, and what is left as it is on purpose. |
| [`createRedactor`](./redact/create-redactor.md) | Build a redactor. Includes `Redactor`, `RedactOptions`, `PatternRule`, `RedactContext`, `RedactKind`, `RedactUrlOptions`, `BuiltInPattern`, `DEFAULT_SENSITIVE_KEYS`. |
| [`getRedactor`](./redact/get-redactor.md) | The page's (or the process's) redactor, which every library sink uses. |
| [`configureRedaction`](./redact/configure-redaction.md) | Set the page's (or the process's) rules. |
| [`mask`](./redact/mask.md) | Mask one value already known to be secret. Includes `RedactionStyle`. |
| [`isSensitiveControl`](./redact/is-sensitive-control.md) | Whether a control's value must never be shown: passwords, payment fields, `data-agent-sensitive`. |
| [`toolSensitivity`](./redact/tool-sensitivity.md) | The fields a tool marks as sensitive. Includes `ToolSensitivity`, `SensitiveSource`, `SensitiveOption`. |

## `core/agent`

Agents are plain data, so the page and the server import the same file. The entry has no React and no DOM.

| API | Description |
|---|---|
| [`defineWebAgent`](./agent/define-web-agent.md) | Defines an agent once for the browser and the server: what the assistant knows about the site, which of the page's tools it may use, its sub-agents and its model. |

## `core/agent-server`

The browser's side of the agent server, for a chat or voice engine of your own; the provider and the chat use it for
you.

| API | Description |
|---|---|
| [`@webmcp-agents/core/agent-server`](./agent-server.md) | The browser's side of the agent server: its manifest, the session it starts, and every route's URL from one base path. Includes `createAgentServerClient`, `currentAgentServer`, `defaultAgentServer`, `provideAgentServer`, `CHALLENGE_HEADER`, `DEFAULT_AGENT_ENDPOINT` and their types. Reference tier. |

## `core/polyfill`

`document.modelContext` where the browser has none. The provider and `createWebAgents` load it themselves
([`loadWebMCPPolyfill`](./load-webmcp-polyfill.md)); import it only for a page without either.

| API | Description |
|---|---|
| [`@webmcp-agents/core/polyfill/auto`](./polyfill/auto.md) | A side-effect entry: importing it calls installWebMCPPolyfill(), which installs the polyfill if the browser has no WebMCP. |
| [`installWebMCPPolyfill`](./polyfill/install-webmcp-polyfill.md) | Installs a document.modelContext polyfill unless the browser already has one, and returns whichever ModelContext is active. |
| [`PolyfillModelContext`](./polyfill/polyfill-model-context.md) | The document.modelContext the polyfill installs: enough of the WebMCP surface to register, list, run and cancel tools, plus declarative <form toolname> tools, in a browser without native support. Reference tier. |

## `core/testing`

The Vitest kit the repo's own tests use: `test` with fixtures, the helpers and the matchers. Its entries are
`core/testing`, `/matchers`, `/setup`, `/vitest`, `/playwright` and `/telemetry`; the chat's and the server's
helpers are in `@webmcp-agents/client/testing` and `@webmcp-agents/server/testing`. [Testing](../../testing/index.mdx)
teaches them in order.

| API | Description |
|---|---|
| [`callTool`](./testing/call-tool.md) | Call a tool the way an agent would and get the result it would read. |
| [`events`](./testing/events.md) | Every AgentEvent from the start of the test, with helpers. |
| [`Page helpers`](./testing/helpers.md) | fixture, until, recordEvents, uniqueName, toolForm and the other small helpers. |
| [`mockTool`](./testing/mock-tool.md) | Register a page tool backed by a vi.fn spy. |
| [`mount`](./testing/mount.md) | Mount HTML or a React element into the page; removed after the test. |
| [`openApp, runTool, listTools, parkedOn, confirm`](./testing/playwright.md) | Drive a page's WebMCP tools from Playwright, the way an agent would. |
| [`redactor`](./testing/redactor.md) | A fresh page redactor per test, reset after it. |
| [`@webmcp-agents/core/testing/setup`](./testing/setup.md) | The browser setup file: polyfill, reduced motion, deterministic ids, cleanup and leak checks. |
| [`memoryExporter, spanTree`](./testing/telemetry.md) | An in-memory span exporter for both sides of a trace, and spans as trees. |
| [`test`](./testing/test.md) | Vitest's test, extended with the kit's fixtures. |
| [`toBeOneTrace`](./testing/to-be-one-trace.md) | Every span belongs to one trace, with one root. |
| [`toBeToolError`](./testing/to-be-tool-error.md) | The tool result failed, with the expected error code when one is given. |
| [`toBeToolResult`](./testing/to-be-tool-result.md) | The tool result succeeded, and its text matches when an expected text is given. |
| [`toContainSensitive`](./testing/to-contain-sensitive.md) | One of the given values is somewhere in this sink; used negated to prove a secret leaks nowhere. |
| [`toHaveAnswered`](./testing/to-have-answered.md) | The run's answer contains or matches the expected text. |
| [`toHaveBeenOfferedTools`](./testing/to-have-been-offered-tools.md) | Every model step of the mock adapter was offered these tools. |
| [`toHaveCalledTool`](./testing/to-have-called-tool.md) | The run called the tool, with an input containing the given keys when given. |
| [`toHaveCalledTools`](./testing/to-have-called-tools.md) | The run called exactly these tools, in this order. |
| [`toHaveEventOrder`](./testing/to-have-event-order.md) | These event types happened in this order, others allowed between them. |
| [`toHaveFilled`](./testing/to-have-filled.md) | The agent's value went into a field, with the expected value when one is given. |
| [`toHaveFinishedWith`](./testing/to-have-finished-with.md) | The run ended this way, with this error code when given. |
| [`toHaveNoHardcodedText`](./testing/to-have-no-hardcoded-text.md) | The rendered chat shows no text that bypassed its messages catalog: only sentinel markers, punctuation, digits and the text you allow. |
| [`toHaveParked`](./testing/to-have-parked.md) | A tool waited for the person, with the expected prompt when one is given. |
| [`toHaveQuote`](./testing/to-have-quote.md) | A message, a conversation's last user message, or the rendered chat carries a quoted passage. |
| [`toHaveSpan`](./testing/to-have-span.md) | The spans include one with this name (or matching it) and these attributes. |
| [`toHaveStarted`](./testing/to-have-started.md) | A tool run started, for the named tool when one is given. |
| [`toHaveStructuredContent`](./testing/to-have-structured-content.md) | The tool result's structuredContent has these keys with these values. |
| [`toHaveYielded`](./testing/to-have-yielded.md) | The cursor got out of the person's way, for the given reason when one is given. |
| [`tools`](./testing/tools.md) | The page's tools as an agent reaches them: call, list, mock, settled. |
| [`user`](./testing/user.md) | Trusted input in a browser-mode test: confirm on the page or in the chat, decline, moveOn, scroll, click, type. |
| [`webAgentsProject`](./testing/web-agents-project.md) | The two Vitest projects a WebMCP app needs, so a config is two lines. |

The Build pages teach the same APIs in order: [Define a tool](../../build/define-a-tool.mdx) is the first.
