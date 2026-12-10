/**
 * The checker for the catalog's JSON Schema subset (D14): objects, strings, numbers, integers, booleans, string enums
 * and arrays of those. Small on purpose: no schema library enters the browser bundle. A component that needs more
 * passes a Standard Schema validator (`validate`), run after this.
 *
 * The checked value keeps only the keys the schema declares, so a renderer never reads anything the schema did not
 * promise. Errors name the path ("options[2].label: must be a string"), for the model to fix its call.
 */
import type { ChatInputCheck, ChatJsonSchema, StandardSchemaResult, StandardSchemaV1 } from "./types";

class Invalid extends Error {}

const pathOf = (path: string, key: string | number): string =>
  typeof key === "number" ? `${path}[${key}]` : path ? `${path}.${key}` : key;

const fail = (path: string, message: string): never => {
  throw new Invalid(`${path || "input"}: ${message}`);
};

/** Compiled patterns, so a hot render does not build the same RegExp again. */
const patterns = new Map<string, RegExp>();
const pattern = (source: string): RegExp => {
  let re = patterns.get(source);
  if (!re) {
    re = new RegExp(`^(?:${source})$`, "u");
    patterns.set(source, re);
  }
  return re;
};

function checkValue(schema: ChatJsonSchema, value: unknown, path: string): unknown {
  switch (schema.type) {
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return fail(path, "must be an object");
      const record = value as Record<string, unknown>;
      for (const key of schema.required ?? []) {
        if (record[key] === undefined || record[key] === null) fail(pathOf(path, key), "is required");
      }
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(schema.properties)) {
        // an optional key the model sent as null means "not given"
        if (record[key] === undefined || record[key] === null) continue;
        out[key] = checkValue(child, record[key], pathOf(path, key));
      }
      return out;
    }
    case "string": {
      if (typeof value !== "string") return fail(path, "must be a string");
      if (schema.enum && !schema.enum.includes(value)) fail(path, `must be one of ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}`);
      if (schema.minLength !== undefined && value.length < schema.minLength)
        fail(path, schema.minLength === 1 ? "must not be empty" : `must be at least ${schema.minLength} characters`);
      if (schema.maxLength !== undefined && value.length > schema.maxLength) fail(path, `must be at most ${schema.maxLength} characters`);
      if (schema.pattern !== undefined && !pattern(schema.pattern).test(value)) fail(path, `must match ${schema.pattern}`);
      return value;
    }
    case "number":
    case "integer": {
      if (typeof value !== "number" || !Number.isFinite(value)) return fail(path, "must be a number");
      if (schema.type === "integer" && !Number.isInteger(value)) fail(path, "must be a whole number");
      if (schema.minimum !== undefined && value < schema.minimum) fail(path, `must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && value > schema.maximum) fail(path, `must be at most ${schema.maximum}`);
      return value;
    }
    case "boolean":
      if (typeof value !== "boolean") return fail(path, "must be true or false");
      return value;
    case "array": {
      if (!Array.isArray(value)) return fail(path, "must be a list");
      if (schema.minItems !== undefined && value.length < schema.minItems)
        fail(path, schema.minItems === 1 ? "must have at least 1 item" : `must have at least ${schema.minItems} items`);
      if (schema.maxItems !== undefined && value.length > schema.maxItems) fail(path, `must have at most ${schema.maxItems} items`);
      return value.map((item, i) => checkValue(schema.items, item, pathOf(path, i)));
    }
    default:
      return fail(path, `uses a schema type the catalog does not support (${(schema as { type?: unknown }).type})`);
  }
}

/** Check `value` against `schema`: the value with only declared keys, or the first problem found, by path. */
export function checkInput<T>(schema: ChatJsonSchema, value: unknown): ChatInputCheck<T> {
  try {
    return { ok: true, value: checkValue(schema, value, "") as T };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, error: err.message };
    throw err;
  }
}

/** The issues of a Standard Schema result, as one sentence. */
function issuesText(result: Extract<StandardSchemaResult<unknown>, { issues: readonly unknown[] }>): string {
  return result.issues
    .slice(0, 3)
    .map((issue) => {
      const path = (issue.path ?? []).map((p) => String(typeof p === "object" && p !== null ? p.key : p)).join(".");
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

/** Run a Standard Schema validator on an already-checked value. */
export function runStandard<T>(validator: StandardSchemaV1<unknown, T>, value: unknown): ChatInputCheck<T> | Promise<ChatInputCheck<T>> {
  const toCheck = (result: StandardSchemaResult<T>): ChatInputCheck<T> =>
    result.issues ? { ok: false, error: issuesText(result) || "is not valid" } : { ok: true, value: result.value };
  const result = validator["~standard"].validate(value);
  return result instanceof Promise ? result.then(toCheck) : toCheck(result);
}
