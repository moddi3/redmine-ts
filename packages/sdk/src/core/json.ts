export type JsonValue = null | boolean | number | string | Array<JsonValue> | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

export function parseJson(text: string): JsonValue {
  return JSON.parse(text) as JsonValue;
}
