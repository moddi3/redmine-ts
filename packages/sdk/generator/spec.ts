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
  const doc = withoutWebhooks(inlineBodies(normalizeSchemas(parse(text))));
  if (!isOpenApi(doc)) {
    throw new Error(`${file}: not an OpenAPI 3.0 or 3.1 document`);
  }
  return jsonPaths(doc);
}

function isYamlMap(value: Yaml | undefined): value is YamlMap {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks the top of the document: the 3.0 or 3.1 version and the sections the generator reads. */
function isOpenApi(doc: Yaml): doc is Yaml & OpenApi {
  if (!isYamlMap(doc)) {
    return false;
  }
  const { openapi, tags, paths, components } = doc;
  return (
    typeof openapi === "string" &&
    /^3\.[01]\./.test(openapi) &&
    Array.isArray(tags) &&
    isYamlMap(paths) &&
    isYamlMap(components) &&
    ["parameters", "responses", "requestBodies", "schemas"].every((section) =>
      isYamlMap(components[section]),
    )
  );
}

/**
 * Rewrites schemas that the spec versions spell differently into the 3.0 form the generator reads:
 *
 * - OpenAPI 3.0 ignores siblings of `$ref`, so a property documents a referenced type as `allOf: [{$ref}]` beside its
 *   `description`. That is the reference itself.
 * - OpenAPI 3.1 spells `nullable: true` as `type: [T, "null"]`, and a nullable enum lists `null` among its values.
 * - OpenAPI 3.1 describes file bytes by the media type alone, with an empty schema or one that names only
 *   `contentMediaType`, where 3.0 writes `type: string, format: binary`.
 */
function normalizeSchemas(node: unknown): Yaml {
  if (Array.isArray(node)) {
    return node.map(normalizeSchemas);
  }
  if (typeof node === "object" && node !== null) {
    const out: YamlMap = Object.fromEntries(
      Object.entries(node).map(([k, v]) => [k, normalizeSchemas(v)]),
    );
    const all = out.allOf;
    if (Array.isArray(all) && all.length === 1 && isRef(all[0])) {
      const { allOf: _, ...rest } = out;
      return { ...rest, $ref: all[0].$ref };
    }
    const { type } = out;
    if (Array.isArray(type)) {
      const [one, ...more] = type.filter((t) => t !== "null");
      if (typeof one !== "string" || more.length > 0 || type.length !== 2) {
        throw new Error(`a type list other than [T, "null"]: ${JSON.stringify(type)}`);
      }
      const nullable: YamlMap = { ...out, type: one, nullable: true };
      if (Array.isArray(out.enum)) {
        nullable.enum = out.enum.filter((v) => v !== null);
      }
      return nullable;
    }
    if (isYamlMap(out.content)) {
      for (const [mediaType, entry] of Object.entries(out.content)) {
        if (
          !mediaType.endsWith("json") &&
          isYamlMap(entry) &&
          isYamlMap(entry.schema) &&
          Object.keys(entry.schema).every((k) => k === "contentMediaType")
        ) {
          out.content[mediaType] = { ...entry, schema: { type: "string", format: "binary" } };
        }
      }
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

const BODY = /_(request|response)$/;

/**
 * Specs from 7.0.4-r3 on name each operation's request and response body as a schema component, such as
 * `create_user_request` or `get_wiki_page_response`, where earlier specs write it inline. The name says
 * nothing about Redmine, so each takes its inline place again and the SDK exports no type for it.
 */
function inlineBodies(doc: Yaml): Yaml {
  if (!isYamlMap(doc)) {
    return doc;
  }
  const { components } = doc;
  if (!isYamlMap(components) || !isYamlMap(components.schemas)) {
    return doc;
  }
  const all = components.schemas;
  const inline = (node: Yaml, seen: ReadonlyArray<string>): Yaml => {
    if (Array.isArray(node)) {
      return node.map((n) => inline(n, seen));
    }
    if (!isYamlMap(node)) {
      return node;
    }
    const { $ref, ...rest } = node;
    const name = typeof $ref === "string" ? refName($ref) : "";
    const target =
      $ref === `#/components/schemas/${name}` && BODY.test(name) ? all[name] : undefined;
    const out = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, inline(v, seen)]));
    if (target === undefined) {
      return typeof $ref === "string" ? { $ref, ...out } : out;
    }
    if (seen.includes(name)) {
      throw new Error(`body schema ${name} refers to itself`);
    }
    const body = inline(target, [...seen, name]);
    return isYamlMap(body) ? { ...body, ...out } : body;
  };
  const schemas = Object.fromEntries(Object.entries(all).filter(([name]) => !BODY.test(name)));
  return inline({ ...doc, components: { ...components, schemas } }, []);
}

/**
 * Specs from 7.0.4-r3 on describe the webhooks Redmine sends, which no operation of this client reads. The
 * `webhooks` section goes, and with it every schema that only it names.
 */
function withoutWebhooks(doc: Yaml): Yaml {
  if (!isYamlMap(doc)) {
    return doc;
  }
  const { webhooks, components, ...rest } = doc;
  if (!isYamlMap(components) || !isYamlMap(components.schemas)) {
    return doc;
  }
  const all = components.schemas;
  const reached = (from: Yaml): Set<string> => {
    const names = new Set<string>();
    const walk = (node: Yaml): void => {
      if (Array.isArray(node)) {
        node.forEach(walk);
      } else if (isYamlMap(node)) {
        const { $ref } = node;
        const [, , kind, name = ""] = typeof $ref === "string" ? $ref.split("/") : [];
        const section = kind === undefined ? undefined : components[kind];
        if (isYamlMap(section) && !names.has(`${kind}/${name}`)) {
          names.add(`${kind}/${name}`);
          walk(section[name] ?? null);
        }
        Object.values(node).forEach(walk);
      }
    };
    walk(from);
    return names;
  };
  const kept = reached({ ...rest, components: { ...components, schemas: {} } });
  const dropped = new Set([...reached(webhooks ?? null)].filter((name) => !kept.has(name)));
  const schemas = Object.fromEntries(
    Object.entries(all).filter(([name]) => !dropped.has(`schemas/${name}`)),
  );
  return { ...rest, components: { ...components, schemas } };
}

/**
 * Redmine 6.1 specs write each path as `/issues.{format}` with a `format` path parameter whose only value is `json`,
 * and 7.0 specs write `/issues.json`. Both mean the same URL, so every path takes the 7.0 form.
 */
function jsonPaths(doc: OpenApi): OpenApi {
  const isFormat = (p: Param | Ref) => {
    const param = deref(doc, "parameters", p);
    return param.in === "path" && param.name === "format";
  };
  const withoutFormat = <T extends { parameters?: Array<Param | Ref> }>(x: T): T =>
    x.parameters ? { ...x, parameters: x.parameters.filter((p) => !isFormat(p)) } : x;
  const paths = Object.fromEntries(
    Object.entries(doc.paths).map(([path, item]) => {
      const out: PathItem = withoutFormat(item);
      for (const method of HTTP_METHODS) {
        const op = item[method];
        if (op) {
          out[method] = withoutFormat(op);
        }
      }
      return [path.replace(".{format}", ".json"), out];
    }),
  );
  return { ...doc, paths };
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
