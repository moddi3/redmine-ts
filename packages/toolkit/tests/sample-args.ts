import { isJsonObject } from "../src/json.ts";
import type { JsonObject } from "../src/json.ts";

type Value = JsonObject[string];

function sample(schema: unknown): Value {
  if (!isJsonObject(schema)) {
    return {};
  }
  if ("const" in schema) {
    return schema.const;
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum[0];
  }
  if (Array.isArray(schema.anyOf)) {
    return sample(schema.anyOf[0]);
  }
  const type: unknown = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  switch (type) {
    case "integer":
    case "number":
      return typeof schema.minimum === "number" ? Math.max(schema.minimum, 1) : 1;
    case "boolean":
      return false;
    case "null":
      return null;
    case "string":
      return schema.format === "date" ? "2026-01-02" : "1";
    case "array":
      return Array.from({ length: typeof schema.minItems === "number" ? schema.minItems : 0 }, () =>
        sample(schema.items),
      );
    default:
      return sampleArgs(schema);
  }
}

/** The smallest arguments a tool's input schema asks for: every required property, and no other. */
export function sampleArgs(schema: unknown): JsonObject {
  if (!isJsonObject(schema)) {
    return {};
  }
  const properties = isJsonObject(schema.properties) ? schema.properties : {};
  const required: ReadonlyArray<unknown> = Array.isArray(schema.required) ? schema.required : [];
  return Object.fromEntries(
    required.flatMap((key) => (typeof key === "string" ? [[key, sample(properties[key])]] : [])),
  );
}
