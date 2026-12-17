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

interface Child {
  readonly schemas: ReadonlyArray<Schema>;
  readonly shaped: boolean;
}

interface ObjectSchema {
  readonly schema: Schema;
  readonly patterns: ReadonlyArray<readonly [RegExp, Schema]>;
}

/** What a list of schemas says about the values under it, worked out once per list from the schemas alone. */
interface Rules {
  readonly arrays: ReadonlyArray<Schema>;
  readonly objects: ReadonlyArray<ObjectSchema>;
  readonly items: Child;
  readonly positional: boolean;
  readonly additional: Child;
  readonly patterned: boolean;
  readonly named: ReadonlyMap<string, Child>;
}

const singles = new WeakMap<Schema, Child>();

/** Keeps one `Child` per single schema, so every key that schema covers shares one set of rules. */
function child(schemas: ReadonlyArray<Schema>): Child {
  const [only] = schemas;
  if (schemas.length !== 1 || only === undefined) {
    return { schemas, shaped: shaped(schemas) };
  }
  let found = singles.get(only);
  if (found === undefined) {
    found = { schemas, shaped: shaped(schemas) };
    singles.set(only, found);
  }
  return found;
}

function ownProperty(schema: Schema, key: string): Schema | undefined {
  const { properties } = schema;
  return properties !== undefined && Object.hasOwn(properties, key) ? properties[key] : undefined;
}

function keyChild(objects: ReadonlyArray<ObjectSchema>, key: string, additional: Child): Child {
  const schemas = objects.flatMap(({ schema, patterns }) => {
    const own = ownProperty(schema, key);
    if (own !== undefined) {
      return [own];
    }
    const matched = patterns.flatMap(([pattern, each]) => (pattern.test(key) ? [each] : []));
    if (matched.length > 0) {
      return matched;
    }
    return typeof schema.additionalProperties === "object" ? [schema.additionalProperties] : [];
  });
  return schemas.length === 0 ? additional : child(schemas);
}

const known = new WeakMap<ReadonlyArray<Schema>, Rules>();

function rulesOf(schemas: ReadonlyArray<Schema>): Rules {
  let rules = known.get(schemas);
  if (rules === undefined) {
    const all = branches(schemas);
    const arrays = all.filter(describesArrays);
    const objects = all.filter(describesObjects).map((schema) => ({
      schema,
      patterns: Object.entries(schema.patternProperties ?? {}).map(
        ([pattern, each]) => [new RegExp(pattern, "u"), each] as const,
      ),
    }));
    const additional = child(
      objects.flatMap(({ schema }) =>
        typeof schema.additionalProperties === "object" ? [schema.additionalProperties] : [],
      ),
    );
    const names = new Set(objects.flatMap(({ schema }) => Object.keys(schema.properties ?? {})));
    rules = {
      arrays,
      objects,
      items: child(arrays.flatMap((schema) => (schema.items === undefined ? [] : [schema.items]))),
      positional: arrays.some((schema) => schema.prefixItems !== undefined),
      additional,
      patterned: objects.some(({ patterns }) => patterns.length > 0),
      named: new Map([...names].map((name) => [name, keyChild(objects, name, additional)])),
    };
    known.set(schemas, rules);
  }
  return rules;
}

/** Looks a key up without keeping it: the key names come from the caller. */
function propertyChild(rules: Rules, key: string): Child {
  return (
    rules.named.get(key) ??
    (rules.patterned ? keyChild(rules.objects, key, rules.additional) : rules.additional)
  );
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

/**
 * The arguments without the keys set to `undefined` where the schema gives them a shape, or `undefined`
 * when there are none. Only the objects and arrays on the way to such a key are copied.
 */
export function withoutUndefinedKeys(schema: Schema, value: JsonObject): JsonObject | undefined {
  const result = stripped(child([schema]).schemas, value);
  return result !== undefined && isJsonObject(result.copy) ? result.copy : undefined;
}
