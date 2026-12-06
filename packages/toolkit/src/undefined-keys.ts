import { isJsonObject } from "./json.ts";
import type { JsonObject } from "./json.ts";
import type { Schema } from "./tools.ts";

/** A copy of a value without its `undefined` keys, or `undefined` when nothing under it changed. */
type Stripped = { readonly copy: unknown } | undefined;

function branches(schemas: ReadonlyArray<Schema>): Array<Schema> {
  const all = [...schemas];
  for (const each of all) {
    all.push(...(each.anyOf ?? []));
  }
  return all;
}

const describesObjects = (schema: Schema): boolean =>
  schema.properties !== undefined ||
  schema.patternProperties !== undefined ||
  (schema.additionalProperties !== undefined && schema.additionalProperties !== true);

const describesArrays = (schema: Schema): boolean =>
  schema.items !== undefined || schema.prefixItems !== undefined;

const shaped = (schemas: ReadonlyArray<Schema>): boolean =>
  branches(schemas).some((schema) => describesObjects(schema) || describesArrays(schema));

const isContainer = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

function isPlain(value: unknown): value is JsonObject {
  if (!isJsonObject(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function propertySchemas(
  objects: ReadonlyArray<Schema>,
  key: string,
  additional: ReadonlyArray<Schema>,
): ReadonlyArray<Schema> {
  const named = objects.flatMap((schema) => {
    const own = schema.properties?.[key];
    if (own !== undefined) {
      return [own];
    }
    const patterned = Object.entries(schema.patternProperties ?? {}).flatMap(([pattern, each]) =>
      new RegExp(pattern, "u").test(key) ? [each] : [],
    );
    if (patterned.length > 0) {
      return patterned;
    }
    return typeof schema.additionalProperties === "object" ? [schema.additionalProperties] : [];
  });
  return named.length === 0 ? additional : named;
}

interface Child {
  readonly schemas: ReadonlyArray<Schema>;
  readonly shaped: boolean;
}

/** What a list of schemas says about the values under it, worked out once per list. */
interface Rules {
  readonly arrays: ReadonlyArray<Schema>;
  readonly objects: ReadonlyArray<Schema>;
  readonly items: Child;
  readonly positional: boolean;
  readonly additional: Child;
  readonly named: boolean;
  readonly byKey: Map<string, Child>;
}

const child = (schemas: ReadonlyArray<Schema>): Child => ({ schemas, shaped: shaped(schemas) });

const known = new WeakMap<ReadonlyArray<Schema>, Rules>();

function rulesOf(schemas: ReadonlyArray<Schema>): Rules {
  let rules = known.get(schemas);
  if (rules === undefined) {
    const all = branches(schemas);
    const arrays = all.filter(describesArrays);
    const objects = all.filter(describesObjects);
    const additional = objects.flatMap((schema) =>
      typeof schema.additionalProperties === "object" ? [schema.additionalProperties] : [],
    );
    rules = {
      arrays,
      objects,
      items: child(arrays.flatMap((schema) => (schema.items === undefined ? [] : [schema.items]))),
      positional: arrays.some((schema) => schema.prefixItems !== undefined),
      additional: child(additional),
      named: objects.some(
        (schema) => schema.properties !== undefined || schema.patternProperties !== undefined,
      ),
      byKey: new Map(),
    };
    known.set(schemas, rules);
  }
  return rules;
}

function propertyChild(rules: Rules, key: string): Child {
  if (!rules.named) {
    return rules.additional;
  }
  let found = rules.byKey.get(key);
  if (found === undefined) {
    const schemas = propertySchemas(rules.objects, key, rules.additional.schemas);
    found = schemas === rules.additional.schemas ? rules.additional : child(schemas);
    rules.byKey.set(key, found);
  }
  return found;
}

function itemChild(rules: Rules, index: number): Child {
  if (!rules.positional) {
    return rules.items;
  }
  return child(
    rules.arrays.flatMap((schema) => {
      const each = schema.prefixItems?.[index] ?? schema.items;
      return each === undefined ? [] : [each];
    }),
  );
}

function strippedArray(rules: Rules, value: ReadonlyArray<unknown>): Stripped {
  if (!rules.positional && !rules.items.shaped) {
    return undefined;
  }
  let copy: Array<unknown> | undefined;
  for (let index = 0; index < value.length; index += 1) {
    const item: unknown = value[index];
    if (!isContainer(item)) {
      continue;
    }
    const inner = itemChild(rules, index);
    const result = inner.shaped ? stripped(inner.schemas, item) : undefined;
    if (result !== undefined) {
      if (copy === undefined) {
        copy = new Array<unknown>(value.length);
        for (let each = 0; each < value.length; each += 1) {
          if (Object.hasOwn(value, each)) {
            copy[each] = value[each];
          }
        }
      }
      copy[index] = result.copy;
    }
  }
  return copy === undefined ? undefined : { copy };
}

function strippedObject(rules: Rules, value: JsonObject): Stripped {
  let changes: Map<string, Stripped> | undefined;
  for (const key of Object.keys(value)) {
    const item = value[key];
    if (item === undefined) {
      changes ??= new Map();
      changes.set(key, undefined);
      continue;
    }
    if (!isContainer(item)) {
      continue;
    }
    const inner = propertyChild(rules, key);
    const result = inner.shaped ? stripped(inner.schemas, item) : undefined;
    if (result !== undefined) {
      changes ??= new Map();
      changes.set(key, result);
    }
  }
  if (changes === undefined) {
    return undefined;
  }
  const copy: JsonObject = {};
  for (const [key, item] of Object.entries(value)) {
    const change = changes.has(key) ? changes.get(key) : { copy: item };
    if (change !== undefined) {
      Object.defineProperty(copy, key, {
        value: change.copy,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return { copy };
}

/** Goes only as deep as the schema gives the value a shape, so it ends where the schema ends. */
function stripped(schemas: ReadonlyArray<Schema>, value: unknown): Stripped {
  const rules = rulesOf(schemas);
  if (Array.isArray(value)) {
    return rules.arrays.length === 0 ? undefined : strippedArray(rules, value);
  }
  if (isPlain(value)) {
    return rules.objects.length === 0 ? undefined : strippedObject(rules, value);
  }
  return undefined;
}

const roots = new WeakMap<Schema, ReadonlyArray<Schema>>();

/**
 * The arguments without the keys set to `undefined` where the schema gives them a shape, or `undefined`
 * when there are none. Only the objects and arrays on the way to such a key are copied.
 */
export function withoutUndefinedKeys(schema: Schema, value: JsonObject): JsonObject | undefined {
  let root = roots.get(schema);
  if (root === undefined) {
    root = [schema];
    roots.set(schema, root);
  }
  const result = stripped(root, value);
  return result !== undefined && isJsonObject(result.copy) ? result.copy : undefined;
}
