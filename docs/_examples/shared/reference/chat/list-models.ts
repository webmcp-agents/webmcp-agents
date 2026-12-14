import type { ModelId } from "@webmcp-agents/core/agent";
import { listModels } from "@webmcp-agents/server";

// Server side only: .env.local has GROQ_API_KEY=…
// (or HUMAIN_NODE_API_KEY=… for "humain").
// The ids this key can use, ready for WEB_AGENTS_MODEL.
console.log(await listModels("groq", process.env));
// ["groq/openai/gpt-oss-120b", "groq/qwen/qwen3.8-27b", …]

// An editor offers the known ids; any other string works too.
const id: ModelId = "groq/openai/gpt-oss-120b";
console.log(id);
