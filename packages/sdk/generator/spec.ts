import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

/** The OpenAPI 3.0 subset the vendored Redmine specs use. */
export interface Schema {
  type?: string;
  format?: string;
  nullable?: boolean;
  enum?: readonly (string | number | boolean)[];
  minimum?: number;
  maximum?: number;
  $ref?: string;
  oneOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: Schema | boolean;
  description?: string;
  /** Set by the merge: first version whose schema has this property. */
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
  parameters?: (Param | Ref)[];
  /** A reference in the document; `operations()` yields it resolved. */
  requestBody?: RequestBody;
  responses: Record<string, Response | Ref>;
}

/** Parameters on the path item apply to every operation under it, unless the operation names the same one. */
export type PathItem = { parameters?: (Param | Ref)[] } & Partial<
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

export interface OpenApi {
  openapi: string;
  tags: Tag[];
  paths: Record<string, PathItem>;
  components: {
    parameters: Record<string, Param>;
    responses: Record<string, Response>;
    requestBodies: Record<string, RequestBody>;
    schemas: Record<string, Schema>;
  };
}

/** One vendored spec: `7.0.1-r1.yaml` is version "7.0". */
export interface SpecFile {
  file: string;
  version: string;
  doc: OpenApi;
}

const FILE = /^(\d+)\.(\d+)\.(\d+)-r(\d+)\.ya?ml$/;

/** Oldest first, one file per x.y: the latest patch and revision wins. */
export function loadSpecs(dir: string): SpecFile[] {
  const newest = new Map<string, { file: string; rank: [number, number] }>();
  for (const file of readdirSync(dir)) {
    const m = FILE.exec(file);
    if (!m) continue;
    const version = `${m[1]}.${m[2]}`;
    const rank: [number, number] = [Number(m[3]), Number(m[4])];
    const seen = newest.get(version);
    if (!seen || rank[0] > seen.rank[0] || (rank[0] === seen.rank[0] && rank[1] > seen.rank[1])) {
      newest.set(version, { file, rank });
    }
  }
  if (newest.size === 0) throw new Error(`no spec files matching x.y.z-rN.yaml in ${dir}`);
  return [...newest.entries()]
    .sort(([a], [b]) => compareVersions(a, b))
    .map(([version, { file }]) => ({
      file,
      version,
      doc: parseSpec(file, readFileSync(join(dir, file), "utf8")),
    }));
}

export function parseSpec(file: string, text: string): OpenApi {
  const doc: unknown = parse(text);
  if (
    typeof doc !== "object" ||
    doc === null ||
    !("openapi" in doc) ||
    !String(doc.openapi).startsWith("3.0") ||
    !("paths" in doc) ||
    !("components" in doc)
  ) {
    throw new Error(`${file}: not an OpenAPI 3.0 document`);
  }
  return refsWithDescriptions(doc) as OpenApi;
}

/**
 * OpenAPI 3.0 ignores siblings of `$ref`, so a property documents a referenced type as `allOf: [{$ref}]` beside its
 * `description`. That is the reference itself.
 */
function refsWithDescriptions(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(refsWithDescriptions);
  if (typeof node !== "object" || node === null) return node;
  const out = Object.fromEntries(
    Object.entries(node).map(([k, v]) => [k, refsWithDescriptions(v)]),
  ) as Record<string, unknown>;
  const all = out.allOf;
  if (Array.isArray(all) && all.length === 1 && isRef(all[0] as object)) {
    const { allOf: _, ...rest } = out;
    return { ...rest, $ref: (all[0] as Ref).$ref };
  }
  return out;
}

export function compareVersions(a: string, b: string): number {
  const [am = 0, an = 0] = a.split(".").map(Number);
  const [bm = 0, bn = 0] = b.split(".").map(Number);
  return am - bm || an - bn;
}

export function isRef(x: object): x is Ref {
  return "$ref" in x && typeof x.$ref === "string";
}

export function refName(ref: string): string {
  return ref.slice(ref.lastIndexOf("/") + 1);
}

/** Resolves `#/components/<kind>/<name>` references, following a reference to another reference. */
export function deref<T>(doc: OpenApi, x: T | Ref): T {
  let node: unknown = x;
  while (isRef(node as object)) {
    const { $ref } = node as Ref;
    const [, , kind, name] = $ref.split("/");
    node = (doc.components as Record<string, Record<string, unknown>>)[kind!]?.[name!];
    if (!node) throw new Error(`unresolved $ref ${$ref}`);
  }
  return node as T;
}

export function escapePointer(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

export const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

export function* operations(
  doc: OpenApi,
): Generator<{ path: string; method: string; op: Operation }> {
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (!op) continue;
      const own = (op.parameters ?? []).map((p) => deref<Param>(doc, p));
      const shared = (item.parameters ?? [])
        .map((p) => deref<Param>(doc, p))
        .filter((p) => !own.some((q) => q.name === p.name && q.in === p.in));
      const requestBody =
        op.requestBody && deref<RequestBody>(doc, op.requestBody as RequestBody | Ref);
      yield {
        path,
        method,
        op: { ...op, parameters: [...shared, ...own], ...(requestBody ? { requestBody } : {}) },
      };
    }
  }
}

/**
 * The latest spec with each sentence of overlay.sentences replaced. Fails when a pointer names nothing or its
 * description does not hold the sentence exactly once.
 */
export function replaceSentences(
  specs: readonly SpecFile[],
  sentences: Readonly<Record<string, { replaces: string; text: string }>>,
): SpecFile[] {
  const latest = structuredClone(specs.at(-1)!);
  for (const [pointer, { replaces, text }] of Object.entries(sentences)) {
    let node: unknown = latest.doc;
    for (const segment of pointer.slice(2).split("/")) {
      const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
      node = Array.isArray(node)
        ? node.find((p: { name?: string }) => p.name === key)
        : (node as Record<string, unknown> | undefined)?.[key];
    }
    const description = (node as { description?: unknown } | undefined)?.description;
    if (typeof description !== "string") {
      throw new Error(`overlay.sentences: ${pointer} has no description`);
    }
    if (description.split(replaces).length !== 2) {
      throw new Error(
        `overlay.sentences: the description at ${pointer} does not hold what it replaces once; re-read it`,
      );
    }
    (node as { description: string }).description = description.replace(replaces, () => text);
  }
  return [...specs.slice(0, -1), latest];
}
