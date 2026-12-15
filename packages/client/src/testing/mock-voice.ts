import type { ChatErrorCode, ToolOutput } from "@webmcp-agents/core/internal";
import type {
  VoiceContext,
  VoiceEnd,
  VoiceEndReason,
  VoiceEngine,
  VoiceReply,
  VoiceReplyEnd,
  VoiceSession,
  VoiceSessionSnapshot,
  VoiceState,
  VoiceToolEvent,
} from "../chat/voice-types";
import { extend, type MockVoiceResourceControls, type MockVoiceResourceOptions, mockResource, pause } from "./voice-shared";

/**
 * One step of a scripted voice conversation, played in order once the session has connected.
 *
 * - `{ say }`: the person says it. Hosted mode writes it as the person's transcript (partial, then final); cascade
 *   mode sends it as their message (`context.send`) and speaks the reply as it streams.
 * - `{ tool, input }`: the agent calls a page tool through the chat (`context.callTool`, hosted mode).
 * - `{ reply }`: the agent says it (hosted mode: its transcript; the state reads `speaking`, then `listening`).
 * - `{ bargeIn: true }`: the person talks over the reply just before it: that reply stops after its first word (hosted:
 *   `endReply({ interrupted: true })`; cascade: `reply.interrupt()`), and the state goes back to `listening`.
 * - `{ state }`: the session reports this state.
 * - `{ wait }`: a pause, in ms.
 * - `{ end, code? }`: the session ends with this reason (and code, for `error`).
 */
export type VoiceScriptStep =
  | { say: string }
  | { tool: string; input?: unknown }
  | { reply: string }
  | { bargeIn: true }
  | { state: VoiceState }
  | { wait: number }
  | { end: Exclude<VoiceEndReason, "user" | "closed">; code?: ChatErrorCode; error?: string };

/** Options for {@link mockVoice}. */
export interface MockVoiceOptions extends MockVoiceResourceOptions {
  /**
   * `"hosted"` (default): the model runs elsewhere, as a realtime or ElevenLabs session does: it writes the transcripts
   * and calls tools itself. `"cascade"`: every `say` goes through `context.send`, the chat's own run.
   */
  mode?: "hosted" | "cascade";
  /** The input level reported while listening (0 while muted). Default 0.5. */
  level?: number;
  /** Milliseconds `connecting` lasts. Default 0 (one macrotask). */
  connectMs?: number;
}

/** One session, as the mock ran it. */
export interface MockVoiceSession {
  /** The session the chat got. */
  readonly session: VoiceSession;
  /** The context the chat gave it. */
  readonly context: VoiceContext;
  /** Every state it went through, in order. */
  readonly states: readonly VoiceState[];
  /** Every tool event the chat reported to it. */
  readonly toolEvents: readonly VoiceToolEvent[];
  /** Every tool result it got back from `context.callTool`. */
  readonly toolResults: readonly { name: string; output: ToolOutput }[];
  /** How each cascade turn ended (`context.send`), in order. */
  readonly replies: readonly VoiceReplyEnd[];
  /** The reply text each cascade turn streamed, in order. */
  readonly replyTexts: readonly string[];
  /** Steps it skipped because the microphone was muted (`say` while muted is not heard). */
  readonly unheard: readonly string[];
  /** Resolves when the whole script has been played (or the session ended first). */
  readonly played: Promise<void>;
}

/** A scripted `VoiceEngine`, with every session it ran. */
export type MockVoice = VoiceEngine &
  MockVoiceResourceControls & {
    /** Every session, in order. */
    readonly sessions: readonly MockVoiceSession[];
    /** The latest session. */
    readonly lastSession: MockVoiceSession | undefined;
  };

/**
 * A voice engine that plays a script instead of listening and speaking: no microphone, no speaker, no model, no
 * network (R-TEST-8). It drives the same `VoiceContext` a real engine does, so the chat shows the transcripts as
 * messages, the tool cards, the states and the end reason.
 *
 * @example
 * const voice = mockVoice([{ say: "add the blue mug" }, { tool: "add_to_cart", input: { sku: "mug-blue" } }, { reply: "Added." }]);
 * renderChat({ voice });   // press the voice control: the tool runs on the page, both transcripts show
 * await voice.lastSession!.played;
 */
export function mockVoice(script: readonly VoiceScriptStep[] = [], options: MockVoiceOptions = {}): MockVoice {
  const { resource, stepMs } = mockResource({ id: "mock-voice" }, options);
  const mode = options.mode ?? "hosted";
  const sessions: MockVoiceSession[] = [];

  const start = (context: VoiceContext): VoiceSession => {
    const states: VoiceState[] = ["connecting"];
    const toolEvents: VoiceToolEvent[] = [];
    const toolResults: { name: string; output: ToolOutput }[] = [];
    const replies: VoiceReplyEnd[] = [];
    const replyTexts: string[] = [];
    const unheard: string[] = [];
    const listeners = new Set<() => void>();
    const stop = new AbortController();
    let snapshot: VoiceSessionSnapshot = { state: "connecting", muted: false };
    let current: VoiceReply | undefined;
    let finish!: (end: VoiceEnd) => void;
    const ended = new Promise<VoiceEnd>((resolve) => {
      finish = resolve;
    });

    const unsubscribe = context.onToolEvent((event) => toolEvents.push(event));
    const update = (next: Partial<VoiceSessionSnapshot>) => {
      if (snapshot.state === "ended") return;
      snapshot = { ...snapshot, ...next };
      if (next.state && states.at(-1) !== next.state) states.push(next.state);
      for (const listener of [...listeners]) listener();
    };
    const end = (result: VoiceEnd) => {
      if (snapshot.state === "ended") return;
      stop.abort();
      current?.interrupt();
      unsubscribe();
      update({ state: "ended", end: result }); // the last change `update` accepts
      finish(result);
    };

    const session: VoiceSession = {
      snapshot: () => snapshot,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      level: () => (snapshot.state === "listening" && !snapshot.muted ? (options.level ?? 0.5) : 0),
      mute: (muted = true) => update({ muted }),
      end: (reason = "user") => end({ reason }),
      ended,
    };

    // ---------- the script ----------
    const step = async (s: VoiceScriptStep, cut: boolean) => {
      if ("wait" in s) return pause(s.wait, stop.signal);
      if ("state" in s) return update({ state: s.state });
      if ("end" in s) return end({ reason: s.end, ...(s.code ? { code: s.code } : {}), ...(s.error ? { error: s.error } : {}) });
      if ("bargeIn" in s) return update({ state: "listening" }); // the reply before it was already cut
      if ("say" in s) {
        if (snapshot.muted) {
          unheard.push(s.say);
          return;
        }
        update({ state: "listening" });
        if (mode === "cascade") {
          update({ state: "thinking" });
          const reply = context.send(s.say);
          current = reply;
          let text = "";
          for await (const delta of reply.text) {
            if (!text) update({ state: "speaking" });
            text += delta;
            if (cut) reply.interrupt();
          }
          replyTexts.push(text);
          replies.push(await reply.done);
          current = undefined;
          return update({ state: "listening" });
        }
        const words = s.say.split(/\s+/).filter(Boolean);
        if (words.length > 1) context.transcript.user(words.slice(0, -1).join(" "), { final: false });
        context.transcript.user(s.say, { final: true });
        return update({ state: "thinking" });
      }
      if ("tool" in s) {
        update({ state: "thinking" });
        const output = await context.callTool({ name: s.tool, input: s.input ?? {} });
        toolResults.push({ name: s.tool, output });
        return;
      }
      if ("reply" in s) {
        update({ state: "speaking" });
        for (const word of s.reply.split(/(?<=\s)/)) {
          if (stop.signal.aborted) return;
          context.transcript.agent(word);
          if (cut) break;
          await pause(stepMs, stop.signal);
        }
        context.transcript.endReply(cut ? { interrupted: true } : undefined);
        return update({ state: "listening" });
      }
    };

    const played = (async () => {
      await pause(options.connectMs ?? 0, stop.signal);
      if (stop.signal.aborted) return;
      update({ state: "listening" });
      for (const [i, s] of script.entries()) {
        if (stop.signal.aborted) return;
        await step(s, "bargeIn" in (script[i + 1] ?? {}));
        await pause(stepMs, stop.signal);
      }
    })().catch((err: unknown) => {
      end({ reason: "error", error: err instanceof Error ? err.message : String(err) });
    });

    sessions.push(
      extend(
        { session, context, played },
        {
          get states() {
            return states;
          },
          get toolEvents() {
            return toolEvents;
          },
          get toolResults() {
            return toolResults;
          },
          get replies() {
            return replies;
          },
          get replyTexts() {
            return replyTexts;
          },
          get unheard() {
            return unheard;
          },
        },
      ),
    );
    return session;
  };

  return extend(resource, {
    start,
    get sessions() {
      return sessions;
    },
    get lastSession() {
      return sessions.at(-1);
    },
  }) as MockVoice;
}
