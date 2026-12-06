import { isJsonObject } from "./json.ts";
import type { JsonObject } from "./json.ts";
import type { Schema } from "./tools.ts";

/** What describes a value: the schemas that may apply to it, or "any" where no schema gives it a shape. */
type Guide = ReadonlyArray<Schema> | "any";

const ANY: Guide = "any";

function branches(schema: Schema): Array<Schema> {
  const all = [schema];
  for (const each of all) {
    all.push(...(each.anyOf ?? []));
  }
  return all;
}

function shapeless(schema: Schema): boolean {
  const types = schema.type === undefined ? undefined : [schema.type].flat();
  return types === undefined || types.includes("object") || types.includes("array");
}

const describesObjects = (schema: Schema): boolean =>
  schema.properties !== undefined ||
  schema.patternProperties !== undefined ||
  schema.additionalProperties !== undefined;

const describesArrays = (schema: Schema): boolean =>
  schema.items !== undefined || schema.prefixItems !== undefined;

function merged(children: ReadonlyArray<Schema | "any">): Guide | undefined {
  if (children.includes("any")) {
    return ANY;
  }
  const schemas = children.filter((child) => child !== "any");
  return schemas.length === 0 ? undefined : schemas;
}

function propertyGuide(guide: Guide, key: string): Guide | undefined {
  if (guide === "any") {
    return ANY;
  }
  return merged(
    guide.flatMap(branches).flatMap((schema): Array<Schema | "any"> => {
      if (!describesObjects(schema)) {
        return schema.anyOf === undefined && shapeless(schema) ? ["any"] : [];
      }
      const named = schema.properties?.[key];
      if (named !== undefined) {
        return [named];
      }
      const patterned = Object.entries(schema.patternProperties ?? {}).flatMap(([pattern, each]) =>
        new RegExp(pattern, "u").test(key) ? [each] : [],
      );
      if (patterned.length > 0) {
        return patterned;
      }
      const { additionalProperties } = schema;
      if (additionalProperties === false) {
        return [];
      }
      return [
        additionalProperties === undefined || additionalProperties === true
          ? "any"
          : additionalProperties,
      ];
    }),
  );
}

function itemGuide(guide: Guide, index: number): Guide | undefined {
  if (guide === "any") {
    return ANY;
  }
  return merged(
    guide.flatMap(branches).flatMap((schema): Array<Schema | "any"> => {
      if (!describesArrays(schema)) {
        return schema.anyOf === undefined && shapeless(schema) ? ["any"] : [];
      }
      const item = schema.prefixItems?.[index] ?? schema.items;
      return item === undefined ? ["any"] : [item];
    }),
  );
}

type Container = JsonObject | ReadonlyArray<unknown>;

const isContainer = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

function isPlain(value: unknown): value is JsonObject {
  if (!isJsonObject(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** The arrays and plain objects that hold a key set to `undefined`, or hold one that does, where the schema reaches. */
function holders(schema: Schema, value: JsonObject): Set<Container> {
  const parents = new Map<Container, Array<Container>>();
  const seen = new Set<Container>();
  const direct: Array<Container> = [];
  const pending: Array<[Guide, Container]> = [[[schema], value]];
  const visit = (guide: Guide | undefined, item: unknown, parent: Container): void => {
    if (guide !== undefined && (Array.isArray(item) || isPlain(item))) {
      parents.set(item, [...(parents.get(item) ?? []), parent]);
      pending.push([guide, item]);
    }
  };
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [guide, container] = next;
    if (guide === "any") {
      if (seen.has(container)) {
        continue;
      }
      seen.add(container);
    }
    if (Array.isArray(container)) {
      for (let index = 0; index < container.length; index += 1) {
        const item: unknown = container[index];
        visit(isContainer(item) ? itemGuide(guide, index) : undefined, item, container);
      }
    } else if (isJsonObject(container)) {
      for (const key of Object.keys(container)) {
        const item = container[key];
        if (item === undefined) {
          direct.push(container);
        }
        visit(isContainer(item) ? propertyGuide(guide, key) : undefined, item, container);
      }
    }
  }
  const marked = new Set<Container>();
  for (let next = direct.pop(); next !== undefined; next = direct.pop()) {
    if (!marked.has(next)) {
      marked.add(next);
      direct.push(...(parents.get(next) ?? []));
    }
  }
  return marked;
}

/**
 * The arguments without the keys set to `undefined` where the schema reaches them, or `undefined` when there
 * are none. Only the objects and arrays on the way to such a key are copied. Array items stay as they are.
 */
export function withoutUndefinedKeys(schema: Schema, value: JsonObject): JsonObject | undefined {
  const marked = holders(schema, value);
  if (marked.size === 0) {
    return undefined;
  }
  const copies = new Map<unknown, JsonObject | Array<unknown>>();
  for (const original of marked) {
    copies.set(original, Array.isArray(original) ? new Array<unknown>(original.length) : {});
  }
  for (const [original, copy] of copies) {
    const entries: Array<[string, unknown]> = [];
    if (Array.isArray(original)) {
      for (let index = 0; index < original.length; index += 1) {
        if (Object.hasOwn(original, index)) {
          entries.push([String(index), original[index]]);
        }
      }
    } else if (isJsonObject(original)) {
      entries.push(...Object.entries(original).filter(([, item]) => item !== undefined));
    }
    for (const [key, item] of entries) {
      Object.defineProperty(copy, key, {
        value: isContainer(item) ? (copies.get(item) ?? item) : item,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  const root = copies.get(value);
  return root === undefined || Array.isArray(root) ? undefined : root;
}
