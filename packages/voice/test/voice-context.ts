/**
 * A hand-made `VoiceContext` for the hosted engine's tests, following the contract (06-voice-foundations 3.1): `tools`
 * is a getter through the agent's selection, `callTool` answers `Error [unavailable]` for a name not in `tools` now
 * and never rejects, tool events go to every listener, transcripts are recorded.
 */
import type { ToolDescriptor, ToolOutput, VoiceContext, VoiceToolCall, VoiceToolEvent } from "@webmcp-agents/chat";

export interface FakeContextOptions {
  /** The page's tools at the start. */
  tools?: string[];
  /** The agent's tool selection: only these names are offered and run. Default: every page tool. */
  selection?: string[];
  /** What a call answers. Default: `Ran <name> with <input>`. */
  run?: (call: VoiceToolCall) => Promise<ToolOutput> | ToolOutput;
  language?: string;
  agentId?: string;
}

export type TranscriptLine =
  | { side: "user"; text: string; final: boolean }
  | { side: "agent"; text: string }
  | { side: "end"; interrupted?: boolean; error?: { code?: string; message: string } };

export interface FakeContext {
  context: VoiceContext;
  /** The page gains a tool (a navigation, a form opening). */
  register(name: string): void;
  /** The page loses a tool. */
  unregister(name: string): void;
  /** Every call that reached `callTool`, and every one that ran (passed the selection and was on the page). */
  readonly calls: VoiceToolCall[];
  readonly ran: VoiceToolCall[];
  readonly transcript: TranscriptLine[];
  /** Report a tool event, as the chat does for every call while voice mode is on. */
  emit(event: VoiceToolEvent): void;
}

export const descriptor = (name: string): ToolDescriptor => ({
  name,
  description: `Does ${name}.`,
  inputSchema: { type: "object", properties: {} },
});

const text = (t: string, isError = false): ToolOutput => ({ content: [{ type: "text", text: t }], ...(isError && { isError: true }) });

export function fakeContext(options: FakeContextOptions = {}): FakeContext {
  const page = new Set(options.tools ?? []);
  const selected = (name: string) => !options.selection || options.selection.includes(name);
  const calls: VoiceToolCall[] = [];
  const ran: VoiceToolCall[] = [];
  const transcript: TranscriptLine[] = [];
  const toolListeners = new Set<(event: VoiceToolEvent) => void>();
  const changeListeners = new Set<() => void>();
  const context: VoiceContext = {
    language: options.language ?? "en",
    ...(options.agentId && {
      agent: { id: options.agentId, instructions: ["Test."], agents: [] } as unknown as NonNullable<VoiceContext["agent"]>,
    }),
    get tools() {
      return [...page].filter(selected).map(descriptor);
    },
    onToolsChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
    messages: [],
    async callTool(call) {
      calls.push(call);
      if (!page.has(call.name) || !selected(call.name))
        return text(`Error [unavailable]: The page has no tool named "${call.name}" right now.`, true);
      ran.push(call);
      return options.run ? options.run(call) : text(`Ran ${call.name} with ${JSON.stringify(call.input)}`);
    },
    onToolEvent(listener) {
      toolListeners.add(listener);
      return () => toolListeners.delete(listener);
    },
    send() {
      throw new Error("a hosted engine never sends cascade turns");
    },
    transcript: {
      user: (t, o) => void transcript.push({ side: "user", text: t, final: o?.final ?? false }),
      agent: (delta) => void transcript.push({ side: "agent", text: delta }),
      endReply: (o) =>
        void transcript.push({ side: "end", ...(o?.interrupted && { interrupted: true }), ...(o?.error && { error: o.error }) }),
    },
    translate: ((key: string) => key) as unknown as VoiceContext["translate"],
  };
  return {
    context,
    register(name) {
      page.add(name);
      for (const l of changeListeners) l();
    },
    unregister(name) {
      page.delete(name);
      for (const l of changeListeners) l();
    },
    calls,
    ran,
    transcript,
    emit(event) {
      for (const l of toolListeners) l(event);
    },
  };
}
