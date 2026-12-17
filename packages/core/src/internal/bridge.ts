/**
 * The bridge tools (D35), as data: `page_tools` and `call_page_tool`, the line that tells a hosted session when to use
 * them, and the caps their traffic keeps. One copy for both sides: the agent server adds the definitions to every
 * realtime session, and `@webmcp-agents/client` runs them in the page (its bridge handler).
 */
/**
 * The bridge tool that lists the page's tools now.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const PAGE_TOOLS = "page_tools";

/**
 * The bridge tool that calls one of the page's tools by name.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const CALL_PAGE_TOOL = "call_page_tool";

/**
 * The bridge tool that ends the voice call: the person said goodbye or asked to hang up. The page ends the session
 * once the reply under way has been said; it never reaches the page's tools.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const END_CALL = "end_call";

/** The bridge tool names. A page tool with one of these names is never offered (it would shadow the bridge). */
export const BRIDGE_TOOL_NAMES: readonly string[] = [PAGE_TOOLS, CALL_PAGE_TOOL, END_CALL];

/** A bridge tool's definition: a name, what the model is told, a JSON Schema for its input. */
export interface BridgeToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}

/**
 * The bridge tools, as every hosted session gets them (the endpoint adds them; ElevenLabs' setup registers them).
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export const BRIDGE_TOOLS: readonly BridgeToolDefinition[] = [
  {
    name: PAGE_TOOLS,
    description:
      "Lists the tools the page has right now, with what each does and the input it takes. Use it after any navigation or when you need a tool that is not in your list; then call one with call_page_tool. Takes no input.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: CALL_PAGE_TOOL,
    description:
      "Calls one of the page's current tools by name, for a tool that is not in your own list (it appeared after the conversation started, e.g. after a navigation). Get the names and inputs from page_tools first. Answers with that tool's own result; a tool the page no longer has answers \"Error [unavailable]\".",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: 'The tool\'s name exactly as page_tools lists it, e.g. "add_to_cart".' },
        arguments: {
          type: "object",
          description:
            'The tool\'s input, matching the input schema page_tools gave for it, e.g. { "qty": 2 }. Omit for a tool that takes none.',
          additionalProperties: true,
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: END_CALL,
    description:
      "Ends this voice call (hangs up). Use it only when the person asks to end, stop or hang up the call, or says goodbye with nothing left to do. Say a short goodbye in the same reply; the call ends once it has been said. Never use it to end a task, only the call. Takes no input.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
];

/** The line every hosted session's instructions end with: when to use the bridge. */
export const BRIDGE_INSTRUCTIONS =
  "Your tool list follows the page: after a navigation it is updated with the new page's tools. Only call tools that are in your list, with the parameters their schema names; never guess a tool's name or its parameters. If a tool you need is not in your list, call page_tools to see the page's tools now and call one with call_page_tool. A tool in your list can still have gone from the page: its result then says so. Only the person ends the call: when they ask to end it or say goodbye, say goodbye and call end_call. After finishing a task (an order placed, a form sent), ask if there is anything else instead of ending the call.";

/**
 * The caps a hosted session's tool traffic keeps, the same as the typed chat's (the server's `LIMITS` and `MAX_TOOL_TEXT`;
 * the server's `test/bridge-limits.test.ts` keeps them equal): a tool result's text, its structured content, the tool
 * list, a description and an input schema.
 */
export const BRIDGE_LIMITS = {
  /** Characters of a tool result the model reads; the rest is cut with a marker, as the typed chat does. */
  text: 4000,
  /** A result's `structuredContent`, as JSON characters; larger is dropped (the text stays). */
  structuredContentBytes: 8192,
  /** Tools listed (`page_tools`) or offered at the start. */
  tools: 48,
  /** Characters of a tool description; longer is cut. */
  description: 1024,
  /** An input schema, as JSON characters; a tool with a larger one is left out, as the server refuses it. */
  schemaBytes: 8192,
} as const;
