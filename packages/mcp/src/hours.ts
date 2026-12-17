// Redmine keeps hours as floats and sends them with noise, such as 2.1600000262260437 for 2.16.

import { isJsonObject } from "./json.ts";
import type { JsonObject } from "./json.ts";

const HOURS = new Set([
  "hours",
  "estimated_hours",
  "total_estimated_hours",
  "spent_hours",
  "total_spent_hours",
]);

export function roundHours(value: JsonObject): JsonObject;
export function roundHours(value: ReadonlyArray<JsonObject>): Array<JsonObject>;
export function roundHours(
  value: JsonObject | ReadonlyArray<unknown>,
): JsonObject | ReadonlyArray<unknown> {
  if (Array.isArray(value)) {
    return roundItems(value);
  }
  if (!isJsonObject(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      HOURS.has(key) && typeof field === "number"
        ? Math.round(field * 100) / 100
        : roundField(field),
    ]),
  );
}

function roundField(field: unknown) {
  if (Array.isArray(field)) {
    return roundItems(field);
  }
  return isJsonObject(field) ? roundHours(field) : field;
}

function roundItems(items: ReadonlyArray<unknown>): Array<unknown> {
  return items.map(roundField);
}
