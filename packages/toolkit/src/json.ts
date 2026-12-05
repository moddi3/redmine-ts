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

type Entries = Array<[string, unknown]>;

const kept = (value: JsonObject): Entries =>
  Object.entries(value).filter(([, item]) => item !== undefined);

const items = (value: ReadonlyArray<unknown>): Entries =>
  Array.from(value, (item: unknown, index) => [String(index), item ?? null]);

/** Drops keys whose value is `undefined` and turns `undefined` array items into `null`, at any depth, as JSON does. */
export function withoutUndefined(value: JsonObject): JsonObject {
  const root: JsonObject = {};
  const pending: Array<[Entries, object]> = [[kept(value), root]];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [entries, target] = next;
    for (const [key, item] of entries) {
      let copy = item;
      if (Array.isArray(item)) {
        const inner: Array<unknown> = [];
        pending.push([items(item), inner]);
        copy = inner;
      } else if (isPlain(item)) {
        const inner: JsonObject = {};
        pending.push([kept(item), inner]);
        copy = inner;
      }
      Object.defineProperty(target, key, {
        value: copy,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return root;
}
