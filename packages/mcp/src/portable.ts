// Some clients map tool schemas onto a dialect with one `type` per schema, such as Gemini's function
// declarations, and reject or misread `"type": ["string", "null"]`.

import type { JsonType } from "@redmine-ts/sdk/catalog";
import { isJsonObject } from "./json.ts";
import type { JsonObject } from "./json.ts";
import type { Schema } from "./tools.ts";

type Node = JsonObject;

const ANNOTATIONS = new Set(["$schema", "title", "description", "default"]);

const ONLY_FOR = new Map<string, JsonType>([
  ["minLength", "string"],
  ["maxLength", "string"],
  ["pattern", "string"],
  ["format", "string"],
  ["minimum", "number"],
  ["maximum", "number"],
  ["exclusiveMinimum", "number"],
  ["exclusiveMaximum", "number"],
  ["multipleOf", "number"],
  ["items", "array"],
  ["prefixItems", "array"],
  ["minItems", "array"],
  ["maxItems", "array"],
  ["uniqueItems", "array"],
  ["properties", "object"],
  ["patternProperties", "object"],
  ["additionalProperties", "object"],
  ["propertyNames", "object"],
  ["required", "object"],
  ["minProperties", "object"],
  ["maxProperties", "object"],
]);

const ONE = new Set(["items", "additionalProperties", "propertyNames", "not"]);
const MANY = new Set(["anyOf", "allOf", "oneOf", "prefixItems"]);
const NAMED = new Set(["properties", "patternProperties", "$defs"]);

const ANY_BY_DEFAULT = new Set(["items", "additionalProperties"]);

export function portable(schema: Schema | JsonObject): Schema {
  return rewrite({ ...schema });
}

function rewrite(node: Node): Node {
  const out: Node = {};
  for (const [key, value] of Object.entries(node)) {
    if (ANY_BY_DEFAULT.has(key) && isEmpty(value)) {
      continue;
    }
    if (ONE.has(key)) {
      out[key] = isJsonObject(value) ? rewrite(value) : value;
    } else if (MANY.has(key) && Array.isArray(value)) {
      out[key] = value.map((sub: unknown) => (isJsonObject(sub) ? rewrite(sub) : sub));
    } else if (NAMED.has(key) && isJsonObject(value)) {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, sub]) => [name, isJsonObject(sub) ? rewrite(sub) : sub]),
      );
    } else {
      out[key] = value;
    }
  }
  if (Array.isArray(out.anyOf)) {
    out.anyOf = out.anyOf.flatMap((branch: unknown): ReadonlyArray<unknown> =>
      isJsonObject(branch) && Object.keys(branch).length === 1 && Array.isArray(branch.anyOf)
        ? branch.anyOf
        : [branch],
    );
  }
  return isTypeList(out.type) ? split(out, out.type) : out;
}

function split(node: Node, types: ReadonlyArray<JsonType>): Node {
  const parent: Node = {};
  const branches = types.map((type): [JsonType, Node] => [type, { type }]);
  for (const [key, value] of Object.entries(node)) {
    if (key === "type") {
      continue;
    }
    if (ANNOTATIONS.has(key)) {
      parent[key] = value;
      continue;
    }
    const only = ONLY_FOR.get(key);
    for (const [type, branch] of branches) {
      if (only === undefined || only === type || (only === "number" && type === "integer")) {
        branch[key] = value;
      }
    }
  }
  parent.anyOf = branches.flatMap(([type, branch]) => {
    if (!Array.isArray(branch.enum)) {
      return [branch];
    }
    const values = branch.enum.filter((value: unknown) => is(value, type));
    if (values.length === 0) {
      return [];
    }
    if (type === "null") {
      return [{ type }];
    }
    return [{ ...branch, enum: values }];
  });
  return parent;
}

function is(value: unknown, type: JsonType): boolean {
  switch (type) {
    case "null":
      return value === null;
    case "integer":
      return Number.isInteger(value);
    case "array":
      return Array.isArray(value);
    case "object":
      return isJsonObject(value);
    default:
      return typeof value === type;
  }
}

const JSON_TYPES: ReadonlySet<unknown> = new Set([
  "null",
  "boolean",
  "object",
  "array",
  "number",
  "string",
  "integer",
]);

function isTypeList(value: unknown): value is Array<JsonType> {
  return Array.isArray(value) && value.every((type) => JSON_TYPES.has(type));
}

function isEmpty(value: unknown): boolean {
  return isJsonObject(value) && Object.keys(value).length === 0;
}
