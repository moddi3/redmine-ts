export interface JsonObject {
  [key: string]: unknown;
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlain(value: unknown): value is JsonObject {
  if (!isJsonObject(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Drops keys whose value is `undefined` and turns `undefined` array items into `null`, at any depth, as JSON does. */
export function withoutUndefined(value: JsonObject): JsonObject {
  const kept = Object.entries(value).filter(([, item]) => item !== undefined);
  const items = itemsWithoutUndefined(kept.map(([, item]) => item));
  return Object.fromEntries(kept.map(([key], index) => [key, items[index]]));
}

function itemsWithoutUndefined(items: ReadonlyArray<unknown>): Array<unknown> {
  return items.map((item: unknown) => {
    if (Array.isArray(item)) {
      return itemsWithoutUndefined(item);
    }
    return isPlain(item) ? withoutUndefined(item) : (item ?? null);
  });
}
