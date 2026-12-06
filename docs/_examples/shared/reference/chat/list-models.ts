import {
  checkModel,
  listModels,
  type ModelId,
} from "@webmcp-agents/chat/server";

// Server side only: .env.local has GROQ_API_KEY=…
// (or HUMAIN_NODE_API_KEY=… for "humain").
// The ids this key can use, ready for WEB_AGENTS_MODEL.
console.log(await listModels("groq", process.env));
// ["groq/openai/gpt-oss-120b", "groq/qwen/qwen3.8-27b", …]

// An editor offers the known ids; any other string works too.
const id: ModelId = "groq/gpt-oss-120b";

// Checked against the same list. Never throws: "unverified"
// when there is no list to check against.
const check = await checkModel(id, process.env);
console.log(check.status, check.suggestions, check.problems);
// unknown [ "groq/openai/gpt-oss-120b", "groq/openai/gpt-oss-20b" ] []
