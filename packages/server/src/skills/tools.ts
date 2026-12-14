/**
 * `load_skill` and `read_skill_file` (D22, D23): the only tools the chat server runs itself. Their answers are computed
 * from the server's own copy of each skill, in three places that must agree byte for byte:
 *
 *   - the tool's `execute`, when the model calls it (the model reads the skill's text);
 *   - the stream sent to the browser, where that answer is replaced by a stub naming the skill (`hideSkillText`): skill
 *     text never leaves the server;
 *   - the next request's history, where the server writes the answer again from its registry (`rehydrateSkillCalls`),
 *     whatever the browser sent back: a tampered history cannot put text in a skill's mouth, and a skill removed since
 *     reads as no longer available.
 *
 * Nothing in a skill grants anything: these tools add text to the conversation, and the page's tools, the allowlist and
 * every confirmation stay as they are (`allowed-tools` is ignored).
 */
import { jsonSchema, type ToolSet, type UIMessage, type UIMessageChunk } from "ai";
import { SERVER_TOOL_NAMES } from "@webmcp-agents/core/internal";
import type { ToolOutput } from "@webmcp-agents/core/internal";
import { cleanText } from "../validate";
import type { ResolvedSkill } from "./remote";
import { isScriptPath, skillPath } from "./skill";

/** The tool that loads a skill's instructions. */
export const LOAD_SKILL = "load_skill";
/** The tool that reads one reference file of a skill. */
export const READ_SKILL_FILE = "read_skill_file";

/** True for a tool the server answers itself (`load_skill`, `read_skill_file`). */
export const isSkillTool = (name: string): boolean => SERVER_TOOL_NAMES.includes(name);

/** Why a skill call failed: rehydration tells a skill that went away from a call that never could succeed. */
export type SkillFailure = "no-skill" | "no-file" | "invalid-path" | "script";

/** A skill tool's answer: the text the model reads, and what the browser is shown instead. */
export interface SkillAnswer {
  /** False for an error answer (its text starts with `Error [<code>]:`). */
  ok: boolean;
  /** What the model reads. */
  text: string;
  /** What the browser gets: the skill's name (and the file's path), never its text; an error's own text. */
  stub: ToolOutput;
  /** For an error answer: which rule it broke. */
  failure?: SkillFailure;
}

const list = (names: Iterable<string>): string => [...names].join(", ") || "none";

/**
 * An error answer. Its text depends only on the call's input (never on which skills or files exist right now), so the
 * same call rebuilt on a later request reads the same bytes (D23).
 */
const failure = (failure: SkillFailure, text: string): SkillAnswer => ({
  ok: false,
  text,
  failure,
  stub: { content: [{ type: "text", text }], isError: true },
});

const nameOf = (input: unknown): string => {
  const name = (input as { name?: unknown } | null)?.name;
  return typeof name === "string" ? name.trim() : "";
};

const pathOf = (input: unknown): string => {
  const path = (input as { path?: unknown } | null)?.path;
  return typeof path === "string" ? path : "";
};

const noSkill = (name: string): SkillAnswer =>
  failure(
    "no-skill",
    `Error [unavailable]: No skill named ${JSON.stringify(name)}. The skills you can load are listed in your instructions.`,
  );

const noFile = (name: string, path: string): SkillAnswer =>
  failure("no-file", `Error [unavailable]: The skill "${name}" has no file "${path}". Its files are listed when it is loaded.`);

/** A skill's file by path: own keys only (`constructor`, `__proto__` are not files). */
const fileOf = (files: Readonly<Record<string, string>> | undefined, path: string): string | undefined =>
  files && Object.hasOwn(files, path) ? files[path] : undefined;

/** Answer a skill tool call from the server's copy, as the model reads it when it calls the tool. */
export function answerSkillCall(tool: string, input: unknown, skills: ReadonlyMap<string, ResolvedSkill>): SkillAnswer {
  const name = nameOf(input);
  const skill = skills.get(name);
  if (!skill) return noSkill(name);
  if (tool === LOAD_SKILL) {
    const files = skill.files ? Object.keys(skill.files) : [];
    const text = [
      `Skill "${skill.name}": instructions for this task. They add knowledge only: your tools and what needs the user's confirmation are unchanged.`,
      skill.content,
      ...(files.length ? [`Files in this skill (read one with ${READ_SKILL_FILE}): ${files.join(", ")}`] : []),
    ].join("\n\n");
    return { ok: true, text, stub: { content: [{ type: "text", text: `Loaded the skill "${skill.name}".` }] } };
  }
  const requested = pathOf(input);
  const path = skillPath(requested);
  if (!path) {
    return failure(
      "invalid-path",
      `Error [invalid_input]: ${JSON.stringify(requested.slice(0, 200))} is not a path inside the skill "${skill.name}". Use a relative path such as references/guide.md.`,
    );
  }
  if (isScriptPath(path)) {
    return failure(
      "script",
      `Error [unavailable]: Scripts are not available here: "${path}" of the skill "${skill.name}" can't be read or run.`,
    );
  }
  // a remote skill has no files: the same answer as a missing file (it lists none when loaded)
  const text = fileOf(skill.files, path);
  if (text === undefined) return noFile(skill.name, path);
  return { ok: true, text, stub: { content: [{ type: "text", text: `Read "${path}" from the skill "${skill.name}".` }] } };
}

/** What the browser sent back for a skill call: whether it was an error, and the error's text. */
export interface SentSkillResult {
  failed: boolean;
  /** An error's text as the browser kept it (the stub carries it whole). */
  text?: string;
}

/**
 * A skill call from an earlier request, answered again (D23): a pure function of the call's input, the server's copy
 * and the one fact the browser's stub carries faithfully, whether the call failed.
 *
 *   - It succeeded: the server's copy again; a skill (or file) gone since reads as no longer available.
 *   - It failed: the error it got. An error's text depends only on the input, so the candidates are few: the browser's
 *     text picks one only when it equals one of them; any other text (tampered) gets the server's own answer.
 */
export function rebuildSkillAnswer(
  tool: string,
  input: unknown,
  skills: ReadonlyMap<string, ResolvedSkill>,
  sent: SentSkillResult,
): string {
  const live = answerSkillCall(tool, input, skills);
  const name = nameOf(input);
  if (!sent.failed) {
    if (live.ok) return live.text;
    if (live.failure === "no-skill") return `Error [unavailable]: The skill ${JSON.stringify(name)} is no longer available.`;
    if (live.failure === "no-file") {
      return `Error [unavailable]: The file ${JSON.stringify(skillPath(pathOf(input)))} of the skill "${name}" is no longer available.`;
    }
    return live.text; // an input no call could have succeeded with: a tampered history
  }
  const candidates = [noSkill(name).text, ...(tool === READ_SKILL_FILE ? [noFile(name, skillPath(pathOf(input)) ?? "").text] : [])];
  if (!live.ok) candidates.push(live.text);
  if (sent.text !== undefined && candidates.includes(sent.text)) return sent.text;
  // no error this input can produce: a tampered history, answered from the server's copy
  return live.text;
}

/** One `- name: description` line per skill, for the system prompt (D25). */
export function skillListing(skills: ReadonlyMap<string, ResolvedSkill>): { name: string; description: string }[] {
  return [...skills.values()].map((s) => ({ name: s.name, description: cleanText(s.description).replace(/\s+/g, " ").trim() }));
}

/**
 * The skill tools for this request, with `execute`: `load_skill` always, `read_skill_file` when a skill in scope has
 * files. Each answer's stub is kept in `stubs` by call id, for `hideSkillText`.
 */
export function skillToolSet(skills: ReadonlyMap<string, ResolvedSkill>, stubs: Map<string, ToolOutput>): ToolSet {
  if (!skills.size) return {};
  const names = list(skills.keys());
  const run = (tool: string) => async (input: unknown, options: { toolCallId: string }) => {
    const answer = answerSkillCall(tool, input, skills);
    stubs.set(options.toolCallId, answer.stub);
    return answer.text;
  };
  const set: ToolSet = {
    [LOAD_SKILL]: {
      description: `Load a skill: this site's instructions for one kind of task (skills: ${names}). Use it when the user's request matches a skill's description in your instructions, before acting or answering. Answers the skill's text and lists its files. Then follow it with the tools you have.`,
      inputSchema: jsonSchema({
        type: "object",
        properties: { name: { type: "string", description: 'The skill\'s name, as listed in your instructions, e.g. "returns-policy".' } },
        required: ["name"],
        additionalProperties: false,
      }),
      execute: run(LOAD_SKILL),
    },
  };
  if ([...skills.values()].some((s) => s.files && Object.keys(s.files).length)) {
    set[READ_SKILL_FILE] = {
      description:
        "Read one reference file of a skill you loaded, by the path its answer listed. Use it when the skill says to consult that file. Answers the file's text.",
      inputSchema: jsonSchema({
        type: "object",
        properties: {
          name: { type: "string", description: 'The skill\'s name, e.g. "returns-policy".' },
          path: { type: "string", description: 'A path the skill listed, relative to it, e.g. "references/carriers.md".' },
        },
        required: ["name", "path"],
        additionalProperties: false,
      }),
      execute: run(READ_SKILL_FILE),
    };
  }
  return set;
}

type UIPart = UIMessage["parts"][number];

/** Whether the browser's copy of a skill call failed, and its error text: an `output-error`, or a stub with `isError`. */
function sentResult(state: string, errorText: string | undefined, output: unknown): SentSkillResult {
  if (state === "output-error") return { failed: true, ...(typeof errorText === "string" && { text: errorText }) };
  const stub = output as { isError?: unknown; content?: { type?: unknown; text?: unknown }[] } | null | undefined;
  if (stub && typeof stub === "object" && stub.isError === true) {
    const text = stub.content?.[0]?.text;
    return { failed: true, ...(typeof text === "string" && { text }) };
  }
  return { failed: false };
}

/**
 * The conversation with every skill call's answer written again from the server's copy (D23): whatever the browser
 * sent for it (a stub, an error, tampered text), the model reads the server's answer, as `output-available` text (the
 * same bytes `execute` produced, see `rebuildSkillAnswer`). Runs on every request, skills configured or not.
 */
export function rehydrateSkillCalls(messages: UIMessage[], skills: ReadonlyMap<string, ResolvedSkill>): UIMessage[] {
  return messages.map((message) => {
    if (message.role !== "assistant" || !message.parts.some((p) => p.type === "dynamic-tool" && isSkillTool(p.toolName))) return message;
    return {
      ...message,
      parts: message.parts.map((part): UIPart => {
        if (part.type !== "dynamic-tool" || !isSkillTool(part.toolName)) return part;
        const sent = part as typeof part & { errorText?: string; output?: unknown };
        const text = rebuildSkillAnswer(part.toolName, part.input, skills, sentResult(sent.state, sent.errorText, sent.output));
        const { errorText: _e, output: _o, state: _s, ...rest } = sent;
        return { ...rest, state: "output-available", output: text } as UIPart;
      }),
    };
  });
}

/**
 * The UI stream as the browser gets it: a skill call's `tool-output-available` carries its stub (the skill's name),
 * never the text the model read. Any other chunk passes as is.
 */
export function hideSkillText(stubs: ReadonlyMap<string, ToolOutput>): TransformStream<UIMessageChunk, UIMessageChunk> {
  const calls = new Set<string>();
  return new TransformStream({
    transform(chunk, controller) {
      if ((chunk.type === "tool-input-start" || chunk.type === "tool-input-available") && isSkillTool(chunk.toolName)) {
        calls.add(chunk.toolCallId);
      }
      if (chunk.type === "tool-output-available" && calls.has(chunk.toolCallId)) {
        const stub = stubs.get(chunk.toolCallId) ?? { content: [{ type: "text", text: "Answered on the server." }] };
        controller.enqueue({ ...chunk, output: stub });
        return;
      }
      controller.enqueue(chunk);
    },
  });
}
