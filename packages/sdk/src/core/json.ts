export type JsonValue = null | boolean | number | string | Array<JsonValue> | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

export function parseJson(text: string): JsonValue {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- JSON.parse returns only JSON values
  return JSON.parse(text) as JsonValue;
}
