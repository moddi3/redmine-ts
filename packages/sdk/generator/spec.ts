import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

export interface Schema {
  type?: string;
  format?: string;
  nullable?: boolean;
  enum?: ReadonlyArray<string | number | boolean>;
  minimum?: number;
  maximum?: number;
  $ref?: string;
  oneOf?: Array<Schema>;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: Array<string>;
  additionalProperties?: Schema | boolean;
  description?: string;
  "x-since"?: string;
}

export interface Param {
  name: string;
  in: "path" | "query" | "header";
  required?: boolean;
  description?: string;
  schema: Schema;
  "x-since"?: string;
}

interface Ref {
  $ref: string;
}

export interface Content {
  schema?: Schema;
}

export interface Response {
  description?: string;
  content?: Record<string, Content>;
}

export interface Operation {
  operationId: string;
  tags: [string];
  summary?: string;
  description?: string;
  externalDocs?: { url: string };
  parameters?: Array<Param | Ref>;
  requestBody?: RequestBody | Ref;
  responses: Record<string, Response | Ref>;
}

export type ResolvedOperation = Omit<Operation, "parameters" | "requestBody"> & {
  parameters: Array<Param>;
  requestBody?: RequestBody;
};

/** Parameters on the path item apply to every operation under it, unless the operation names the same one. */
export type PathItem = { parameters?: Array<Param | Ref> } & Partial<
  Record<(typeof HTTP_METHODS)[number], Operation>
>;

export interface RequestBody {
  required?: boolean;
  content: Record<string, Content>;
}

export interface Tag {
  name: string;
  description?: string;
  externalDocs?: { url: string };
}

/** What each section under `components` holds. */
interface Components {
  parameters: Param;
  responses: Response;
  requestBodies: RequestBody;
  schemas: Schema;
}

export interface OpenApi {
  openapi: string;
  tags: Array<Tag>;
  paths: Record<string, PathItem>;
  components: { [K in keyof Components]: Record<string, Components[K]> };
}

export interface SpecFile {
  file: string;
  version: string;
  doc: OpenApi;
}

const FILE = /^(\d+)\.(\d+)\.(\d+)-r(\d+)\.ya?ml$/;

export function loadSpecs(dir: string): Array<SpecFile> {
  const newest = new Map<string, { file: string; rank: [number, number] }>();
  for (const file of readdirSync(dir)) {
    const m = FILE.exec(file);
    if (!m) {
      continue;
    }
    const version = `${m[1]}.${m[2]}`;
    const rank: [number, number] = [Number(m[3]), Number(m[4])];
    const seen = newest.get(version);
    if (!seen || rank[0] > seen.rank[0] || (rank[0] === seen.rank[0] && rank[1] > seen.rank[1])) {
      newest.set(version, { file, rank });
    }
  }
  if (newest.size === 0) {
    throw new Error(`no spec files matching x.y.z-rN.yaml in ${dir}`);
  }
  return [...newest.entries()]
    .sort(([a], [b]) => compareVersions(a, b))
    .map(([version, { file }]) => ({
      file,
      version,
      doc: parseSpec(file, readFileSync(join(dir, file), "utf8")),
    }));
}

type Yaml = null | boolean | number | string | Array<Yaml> | YamlMap;

interface YamlMap {
  [key: string]: Yaml;
}

export function parseSpec(file: string, text: string): OpenApi {
  const doc = refsWithDescriptions(parse(text));
  if (!isOpenApi(doc)) {
    throw new Error(`${file}: not an OpenAPI 3.0 document`);
  }
  return doc;
}

function isYamlMap(value: Yaml | undefined): value is YamlMap {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks the top of the document: the 3.0 version and the sections the generator reads. */
function isOpenApi(doc: Yaml): doc is Yaml & OpenApi {
  if (!isYamlMap(doc)) {
    return false;
  }
  const { openapi, tags, paths, components } = doc;
  return (
    typeof openapi === "string" &&
    openapi.startsWith("3.0") &&
    Array.isArray(tags) &&
    isYamlMap(paths) &&
    isYamlMap(components) &&
    ["parameters", "responses", "requestBodies", "schemas"].every((section) =>
      isYamlMap(components[section]),
    )
  );
}

/**
 * OpenAPI 3.0 ignores siblings of `$ref`, so a property documents a referenced type as `allOf: [{$ref}]` beside its
 * `description`. That is the reference itself.
 */
function refsWithDescriptions(node: unknown): Yaml {
  if (Array.isArray(node)) {
    return node.map(refsWithDescriptions);
  }
  if (typeof node === "object" && node !== null) {
    const out: YamlMap = Object.fromEntries(
      Object.entries(node).map(([k, v]) => [k, refsWithDescriptions(v)]),
    );
    const all = out.allOf;
    if (Array.isArray(all) && all.length === 1 && isRef(all[0])) {
      const { allOf: _, ...rest } = out;
      return { ...rest, $ref: all[0].$ref };
    }
    return out;
  }
  if (
    node === null ||
    typeof node === "boolean" ||
    typeof node === "number" ||
    typeof node === "string"
  ) {
    return node;
  }
  throw new Error(`a YAML value JSON cannot hold: ${String(node)}`);
}

export function compareVersions(a: string, b: string): number {
  const [am = 0, an = 0] = a.split(".").map(Number);
  const [bm = 0, bn = 0] = b.split(".").map(Number);
  return am - bm || an - bn;
}

export function isRef(x: unknown): x is Ref {
  return typeof x === "object" && x !== null && "$ref" in x && typeof x.$ref === "string";
}

export function refName(ref: string): string {
  return ref.slice(ref.lastIndexOf("/") + 1);
}

/** Follows `$ref`s from `x` to the component it names, which must sit under `components/<kind>`. */
export function deref<K extends keyof Components>(
  doc: OpenApi,
  kind: K,
  x: Components[K] | Ref,
): Components[K] {
  let node = x;
  while (isRef(node)) {
    const { $ref } = node;
    const [, , refKind, name = ""] = $ref.split("/");
    const target = refKind === kind ? doc.components[kind][name] : undefined;
    if (!target) {
      throw new Error(`unresolved $ref ${$ref}`);
    }
    node = target;
  }
  return node;
}

function fieldsOf(value: unknown): Map<string, unknown> {
  return new Map(typeof value === "object" && value !== null ? Object.entries(value) : []);
}

export function escapePointer(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

export const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

export function* operations(
  doc: OpenApi,
): Generator<{ path: string; method: string; op: ResolvedOperation }> {
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of HTTP_METHODS) {
      const raw = item[method];
      if (!raw) {
        continue;
      }
      const { parameters, requestBody, ...op } = raw;
      const own = (parameters ?? []).map((p) => deref(doc, "parameters", p));
      const shared = (item.parameters ?? [])
        .map((p) => deref(doc, "parameters", p))
        .filter((p) => !own.some((q) => q.name === p.name && q.in === p.in));
      yield {
        path,
        method,
        op: {
          ...op,
          parameters: [...shared, ...own],
          ...(requestBody ? { requestBody: deref(doc, "requestBodies", requestBody) } : {}),
        },
      };
    }
  }
}

export function replaceSentences(
  specs: ReadonlyArray<SpecFile>,
  sentences: Readonly<Record<string, { replaces: string; text: string }>>,
): Array<SpecFile> {
  const newest = specs.at(-1);
  if (newest === undefined) {
    throw new Error("overlay.sentences: no spec to replace sentences in");
  }
  const latest = structuredClone(newest);
  for (const [pointer, { replaces, text }] of Object.entries(sentences)) {
    let node: unknown = latest.doc;
    for (const segment of pointer.slice(2).split("/")) {
      const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
      node = Array.isArray(node)
        ? node.find((p: unknown) => fieldsOf(p).get("name") === key)
        : fieldsOf(node).get(key);
    }
    if (
      typeof node !== "object" ||
      node === null ||
      !("description" in node) ||
      typeof node.description !== "string"
    ) {
      throw new Error(`overlay.sentences: ${pointer} has no description`);
    }
    const { description } = node;
    if (description.split(replaces).length !== 2) {
      throw new Error(
        `overlay.sentences: the description at ${pointer} does not hold what it replaces once; re-read it`,
      );
    }
    node.description = description.replace(replaces, () => text);
  }
  return [...specs.slice(0, -1), latest];
}
