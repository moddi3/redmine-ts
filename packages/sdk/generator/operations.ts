import { uploadKey } from "../src/core/op.ts";
import type {
  FilterSpec,
  HttpMethod,
  QueryStyle,
  RequestBody,
  ResponseShape,
  Safety,
  Stability,
} from "../src/core/op.ts";
import { filterProse } from "./filters.ts";
import type { FilterProse } from "./filters.ts";
import type { Merged, MergedOp } from "./merge.ts";
import { firstOf, lastOf, must } from "./must.ts";
import type { Overlay } from "./overlay.ts";
import { deref, refName } from "./spec.ts";
import type { OpenApi, Param, Schema } from "./spec.ts";
import { camel, jsDoc, members, pascal, sinceTag, tsType } from "./typescript.ts";
import type { Member } from "./typescript.ts";

const UPLOAD_LIST_DOC = [
  "Files to attach, in order. An entry is an UploadRef from `attachments.upload`, or",
  "`{ file, filename, content_type?, description? }`, which the call uploads first, one file at a time.",
  "After a failure, `RedmineError.uploads` holds the entries to retry with.",
].join("\n");

function uploadList(field: Member): Member {
  const text = [field.description?.trim(), UPLOAD_LIST_DOC].filter(Boolean).join("\n\n");
  return {
    ...field,
    type: "Array<UploadEntry>",
    doc: jsDoc(text, sinceTag(field.schema["x-since"])),
  };
}

/**
 * Params the transport, the pager and `where` own. They never appear in an input: the pager sends `offset`, which
 * Redmine prefers to `page`, and `where` compiles to the long filter form `f[]`, `op[k]`, `v[k][]`.
 */
const TRANSPORT_QUERY = new Set(["offset", "limit", "nometa", "format", "page", "f[]", "op", "v"]);

const LIST_KEYS = ["where", "sort", "pageSize", "paging"];

const CSV_INCLUDE = "Comma-separated list of ";

const NAMES_OPERATORS = /`(?:=|!|\*|!\*|~|!~|>=|<=|><|\^|\$)`|\boperators?\b/i;

function queryIdNote(
  projectFilter: boolean,
  pathProject: boolean,
  ignored: ReadonlyArray<string>,
): string {
  const clauses = [
    projectFilter
      ? "`where` may hold only a `project_id` of one project, which a project's saved query needs"
      : "`where` must be empty",
    ...(pathProject ? ["the saved query runs inside `project_id`"] : []),
    ...(ignored.length > 0
      ? [
          `the client refuses ${ignored.map((name) => `\`${name}\``).join(" and ")}, which Redmine ignores`,
        ]
      : []),
  ];
  const last = must(clauses.pop(), "a clause");
  return `Next to it, ${clauses.length > 0 ? `${clauses.join(", ")}, and ${last}` : last}.`;
}

type Cap = "not" | "range" | "text" | "contains" | "presence";

const CAPS = new Map<Cap, ReadonlyArray<string>>([
  ["not", ["!"]],
  ["range", [">=", "<=", "><"]],
  ["text", ["~", "!~", "^", "$"]],
  ["presence", ["*", "!*"]],
]);

/** On an id filter `~` takes the id, not text. */
const ID_CAPS = new Map<Cap, ReadonlyArray<string>>([
  ...CAPS,
  ["text", ["!~", "^", "$"]],
  ["contains", ["~"]],
]);

export interface Filter {
  name: string;
  spec: FilterSpec;
  caps: Array<Cap>;
  doc: string;
  prose: FilterProse;
}

export function filterDoc(prose: FilterProse, since: string | undefined): string {
  const raw =
    prose.wireSyntax === undefined
      ? ""
      : `\n\n\`raw\` takes Redmine's own syntax:\n${prose.wireSyntax}`;
  return jsDoc(`${prose.description}${raw}`, sinceTag(since));
}

export interface Descriptor {
  id: string;
  method: HttpMethod;
  path: string;
  pathParams: Array<string>;
  query: Record<string, QueryStyle>;
  filters: Record<string, FilterSpec>;
  customFieldFilters: boolean;
  queryIdIgnores?: Array<string>;
  body: RequestBody;
  journalProof?: string;
  response: ResponseShape;
  includes: Array<string>;
  since: string;
  until: string | null;
  safety: Safety;
  stability: Stability;
}

export type OpModel = OpDetails & ({ verb: string; hidden: null } | { verb: null; hidden: string });

export type VisibleOp = OpModel & { verb: string };

export function isVisible(op: OpModel): op is VisibleOp {
  return op.verb !== null;
}

interface OpDetails {
  descriptor: Descriptor;
  tag: string;
  namespace: string;
  fields: Array<Member>;
  where: Array<Filter>;
  list: boolean;
  sort: Member | null;
  item: string | null;
  itemSpec: Schema | null;
  narrows: Array<string>;
  maybeEmpty: boolean;
  summary: string | undefined;
  description: string | undefined;
  docsUrl: string | undefined;
}

export interface Operations {
  ops: Array<OpModel>;
  includeMisses: Array<string>;
}

export function analyzeOperations(merged: Merged, overlay: Overlay): Operations {
  const doc = merged.latest;
  const list = doc.components.schemas[overlay.inlineUploads];
  if (list?.type !== "array" || list.items?.properties?.token?.type !== "string") {
    throw new Error(
      `overlay.inlineUploads: ${overlay.inlineUploads} is not an array of objects with a string token`,
    );
  }
  const includeMisses: Array<string> = [];
  const syntaxUsed = new Set<string>();
  const plainUsed = new Set<string>();
  const ops = merged.ops.map((m) => analyze(m, doc, overlay, includeMisses, syntaxUsed, plainUsed));
  checkOverlay(ops, doc, overlay);
  for (const [id, params] of Object.entries(overlay.plainParams)) {
    for (const name of Object.keys(params)) {
      if (!plainUsed.has(`${id} ${name}`)) {
        throw new Error(
          `overlay.plainParams: ${id} ${name} is no query parameter naming operators`,
        );
      }
    }
  }
  for (const { ops: ids, filters } of overlay.filterSyntax) {
    for (const key of ids.flatMap((id) => Object.keys(filters).map((name) => `${id} ${name}`))) {
      if (!syntaxUsed.has(key)) {
        throw new Error(`overlay.filterSyntax: ${key} is no filter without its own Operators line`);
      }
    }
  }
  const slots = new Map<string, string>();
  for (const op of ops) {
    if (!op.verb) {
      continue;
    }
    const slot = `${op.namespace}.${op.verb}`;
    const taken = slots.get(slot);
    if (taken) {
      throw new Error(
        `${slot} is both ${taken} and ${op.descriptor.id}; name one in overlay.verbs`,
      );
    }
    slots.set(slot, op.descriptor.id);
  }
  return { ops, includeMisses };
}

function filterDescription(
  id: string,
  p: Param,
  overlay: Overlay,
  resolve: (s: Schema) => Schema,
  used: Set<string>,
): string {
  const own = p.description ?? "";
  const syntax = overlay.filterSyntax.find((g) => g.ops.includes(id) && p.name in g.filters)
    ?.filters[p.name];
  if (syntax === undefined || /^Operators: /m.test(own)) {
    return own;
  }
  used.add(`${id} ${p.name}`);
  const typed = p.schema.$ref ? resolve(p.schema).description : undefined;
  return [syntax, typed].filter(Boolean).join("\n");
}

function analyze(
  m: MergedOp,
  doc: OpenApi,
  overlay: Overlay,
  includeMisses: Array<string>,
  syntaxUsed: Set<string>,
  plainUsed: Set<string>,
): OpModel {
  const { op } = m;
  const id = op.operationId;
  const fail = (msg: string): never => {
    throw new Error(`${id}: ${msg}`);
  };
  const description = (): string | undefined => {
    const replaced = overlay.descriptions[id];
    if (replaced === undefined) {
      return op.description;
    }
    if ((op.description?.trim() ?? "") !== replaced.replaces) {
      fail("the spec's description is not what overlay.descriptions replaces; re-read it");
    }
    return replaced.text;
  };
  const resolve = (s: Schema): Schema => deref(doc, "schemas", s);
  const params = op.parameters;
  const fields: Array<Member> = [];
  const field = (p: Param, key: string, type: string, schema: Schema = p.schema) =>
    fields.push({
      key,
      type,
      required: p.required ?? false,
      doc: jsDoc(p.description, sinceTag(p["x-since"])),
      schema,
      description: p.description,
    });

  const pathParams = params.filter((p) => p.in === "path");
  for (const p of pathParams) {
    field(p, p.name, tsType(p.schema));
  }
  const path = m.path.slice(1);
  const placeholders = [...path.matchAll(/\{([^}]+)\}/g)].map((x) => x[1]);
  if (placeholders.join() !== pathParams.map((p) => p.name).join()) {
    fail(`path ${path} vs params`);
  }

  const query: Record<string, QueryStyle> = {};
  const where: Array<Filter> = [];
  let customFieldFilters = false;
  let includes: Array<string> = [];
  for (const p of params.filter((q) => q.in === "query" && !TRANSPORT_QUERY.has(q.name))) {
    const description = filterDescription(id, p, overlay, resolve, syntaxUsed);
    const operators = /^Operators: (.*)$/m.exec(description)?.[1];
    if (p.name === "cf_x" && p.schema.type === "object") {
      customFieldFilters = true;
      continue;
    }
    if (!operators && NAMES_OPERATORS.test(description)) {
      if (overlay.plainParams[id]?.[p.name] === undefined) {
        fail(
          `query parameter ${p.name} names operators without an Operators line; describe it in overlay.filterSyntax or name it in overlay.plainParams`,
        );
      }
      plainUsed.add(`${id} ${p.name}`);
    }
    if (operators) {
      const codes = [...operators.matchAll(/`([^`]+)`/g)].map((x) => must(x[1], "an operator"));
      const words = Object.fromEntries(
        Object.entries(overlay.filterWords[p.name] ?? {}).filter(([, code]) =>
          codes.includes(code),
        ),
      );
      const join = overlay.commaLists.some((g) => g.ops.includes(id) && g.filters.includes(p.name));
      const scoped = overlay.projectScoped.some(
        (g) => g.ops.includes(id) && g.filters.includes(p.name),
      );
      const spec: FilterSpec = {
        ops: codes,
        ...(Object.keys(words).length > 0 ? { words } : {}),
        ...(join ? { join: "," as const } : {}),
        ...(scoped ? { scoped: true as const } : {}),
      };
      const prose = filterProse(
        id,
        p.name,
        spec,
        description,
        overlay,
        pathParams.some((q) => q.name === "project_id"),
      );
      const table = prose.kind === "id" ? ID_CAPS : CAPS;
      const caps = [...table].flatMap(([c, opCodes]) =>
        opCodes.some((code) => codes.includes(code)) ? [c] : [],
      );
      where.push({
        name: p.name,
        spec,
        caps,
        doc: filterDoc(prose, p["x-since"]),
        prose,
      });
    } else if (p.name === "include") {
      includes = (p.schema.items?.enum ?? []).map(String);
      query.include = "csv";
      const csv = p.description ?? "";
      if (!csv.startsWith(CSV_INCLUDE) && /comma/i.test(csv)) {
        fail(`include no longer starts "${CSV_INCLUDE}"; re-read what it says of the format`);
      }
      const listed = csv.startsWith(CSV_INCLUDE)
        ? { ...p, description: `List of ${csv.slice(CSV_INCLUDE.length)}` }
        : p;
      field(listed, "include", "ReadonlyArray<I>", {
        type: "array",
        items: { type: "string", enum: includes },
      });
    } else if (p.name.endsWith("[]")) {
      const key = p.name.slice(0, -2);
      query[key] = "brackets";
      field(p, key, `ReadonlyArray<${tsType(p.schema.items ?? {})}>`);
    } else {
      query[p.name] = "scalar";
      field(p, p.name, tsType(p.schema));
    }
  }

  const ignored = overlay.queryIdIgnores.find((g) => g.ops.includes(id))?.params ?? [];
  const queryId = fields.findIndex((f) => f.key === "query_id");
  if (queryId !== -1) {
    const p = must(
      params.find((q) => q.name === "query_id"),
      "the query_id parameter",
    );
    if ((p.description?.trim() ?? "") !== overlay.queryIdOpening.replaces) {
      fail(
        "the spec's query_id description is not what overlay.queryIdOpening replaces; re-read it",
      );
    }
    const note = queryIdNote(
      where.some((f) => f.name === "project_id"),
      pathParams.some((q) => q.name === "project_id"),
      ignored,
    );
    const description = `${overlay.queryIdOpening.text} ${note}`;
    fields[queryId] = {
      ...must(fields[queryId], "the query_id field"),
      doc: jsDoc(description, sinceTag(p["x-since"])),
      description,
    };
  }

  let body: RequestBody = null;
  const content = op.requestBody?.content ?? {};
  if (content["application/octet-stream"]) {
    body = { kind: "binary", key: "file" };
    fields.push({
      key: "file",
      type: "BinarySource",
      required: true,
      doc: "",
      schema: { type: "string", format: "binary" },
      description: undefined,
    });
  } else if (content["application/json"]) {
    const schema = resolve(
      content["application/json"].schema ?? fail("json body without a schema"),
    );
    const shadowed = overlay.shadowedSiblings[id] ?? [];
    const top = Object.entries(schema.properties ?? {}).filter(([k]) => !shadowed.includes(k));
    const envelopes = envelopeCandidates(top, schema.required ?? [], resolve);
    if (envelopes.length > 1) {
      fail(`ambiguous body envelope ${envelopes.map(([k]) => k).join(", ")}`);
    }
    const envelope = envelopes[0];
    for (const key of shadowed) {
      if (!schema.properties?.[key]) {
        fail(`overlay.shadowedSiblings: the body has no top-level ${key}`);
      }
      if (!envelope?.[1].properties?.[key]) {
        fail(`overlay.shadowedSiblings: the envelope has no ${key}`);
      }
    }
    const siblings = top.filter(([k]) => k !== envelope?.[0]).map(([k]) => k);
    const clear = overlay.clearAsEmpty[id];
    const bodyFields = [
      ...(envelope ? members(envelope[1]) : []),
      ...members(schema).filter((f) => siblings.includes(f.key)),
    ].map((f) => (clear?.includes(f.key) ? clearedByNull(f) : f));
    const uploads = uploadListKey(schema, bodyFields, doc, overlay.inlineUploads, fail);
    body = {
      kind: "json",
      envelope: envelope?.[0] ?? null,
      siblings,
      ...(clear ? { clear } : {}),
      ...(uploads ? { uploads } : {}),
    };
    fields.push(...bodyFields.map((f) => (f.key === uploads ? uploadList(f) : f)));
  } else if (Object.keys(content).length > 0) {
    fail(`unsupported request content ${Object.keys(content).join(", ")}`);
  }

  const analyzed = analyzeResponse(m, doc, fail);
  const { item, itemSchema, maybeEmpty } = analyzed;
  const keyset = overlay.keyset[id];
  const response: ResponseShape =
    analyzed.response.kind === "list" && keyset
      ? { ...analyzed.response, keyset: { param: keyset } }
      : analyzed.response;
  const list = response.kind === "list";
  if (itemSchema) {
    for (const inc of includes) {
      if (!itemSchema.properties?.[inc]) {
        includeMisses.push(`${id}: include=${inc} names no property of ${item}`);
      }
    }
  }

  const keys = fields.flatMap((f) => (list && f.key === "sort" ? [] : [f.key]));
  if (list) {
    keys.push(...LIST_KEYS);
  } else if (where.length > 0 || customFieldFilters) {
    keys.push("where");
  }
  const seen = new Set<string>();
  for (const k of keys) {
    if (seen.has(k)) {
      fail(`input key collision on "${k}"`);
    }
    seen.add(k);
  }

  const tag = doc.tags.find((t) => t.name === op.tags[0]) ?? fail(`unknown tag ${op.tags[0]}`);
  const method = httpMethod(m.method);
  const hidden = overlay.scopedDuplicates[id]
    ? `scoped duplicate of ${overlay.scopedDuplicates[id].sibling}`
    : overlay.aliases[id]
      ? `alias of ${overlay.aliases[id]}`
      : overlay.extras.includes(id)
        ? "replaced by a hand-written extra"
        : overlay.coveredByExtras[id]
          ? `covered by the extra that replaces ${overlay.coveredByExtras[id]}`
          : null;
  const namespace = overlay.namespaces[tag.name] ?? camel(tag.name);

  return {
    descriptor: {
      id,
      method,
      path,
      pathParams: pathParams.map((p) => p.name),
      query,
      filters: Object.fromEntries(where.map((f) => [f.name, f.spec])),
      customFieldFilters,
      ...(ignored.length > 0 ? { queryIdIgnores: [...ignored] } : {}),
      body,
      ...(overlay.journalProof.ops.includes(id) ? { journalProof: overlay.journalProof.key } : {}),
      response,
      includes,
      since: m.since,
      until: m.until,
      safety:
        overlay.safety[id] ??
        (method === "GET" ? "read" : method === "DELETE" ? "idempotent" : "write"),
      stability: overlay.stableTags.includes(tag.name) ? "stable" : "alpha",
    },
    tag: tag.name,
    namespace,
    ...(hidden
      ? { verb: null, hidden }
      : { verb: overlay.verbs[id] ?? deriveVerb(id, method, list, tag.name), hidden: null }),
    fields: fields.filter((f) => !(list && f.key === "sort")),
    where,
    list,
    sort: (list && fields.find((f) => f.key === "sort")) || null,
    item,
    itemSpec: analyzed.raw,
    narrows: includes.filter(
      (inc) => itemSchema?.properties?.[inc] !== undefined && !overlay.sparseIncludes.includes(inc),
    ),
    maybeEmpty,
    summary: op.summary,
    description: description(),
    docsUrl: op.externalDocs?.url,
  };
}

function isObject(s: Schema): boolean {
  return s.type === "object" && s.properties !== undefined;
}

function envelopeCandidates(
  top: Array<[string, Schema]>,
  required: ReadonlyArray<string>,
  resolve: (s: Schema) => Schema,
): Array<readonly [string, Schema]> {
  const inline = top.filter(([, s]) => isObject(s));
  if (inline.length > 0) {
    return inline;
  }
  const requiredReferenced = top.filter(
    ([k, s]) => s.$ref && required.includes(k) && isObject(resolve(s)),
  );
  return requiredReferenced.map(([k, s]) => [k, resolve(s)] as const);
}

const CLEARED_BY_NULL =
  'Send `null` or `""` to clear it. The client sends `""` in place of `null`.';

function clearedByNull(field: Member): Member {
  const kept = (field.description ?? "")
    .split(/(?<=\.)\s+/)
    .filter((sentence) => sentence !== "" && !/\bnull\b/.test(sentence));
  const description = [...kept, CLEARED_BY_NULL].join(" ");
  return { ...field, description, doc: jsDoc(description, sinceTag(field.schema["x-since"])) };
}

function uploadListKey(
  body: Schema,
  fields: ReadonlyArray<Member>,
  doc: OpenApi,
  component: string,
  fail: (msg: string) => never,
): string | undefined {
  const typed = (f: Member): boolean =>
    f.schema.$ref !== undefined && refName(f.schema.$ref) === component;
  const named = fields.find((f) => f.key === "uploads");
  if (named && !typed(named)) {
    fail(`body field uploads does not reference ${component}`);
  }
  const lists = fields.filter(typed);
  if (lists.length > 1) {
    fail(`several ${component} fields: ${lists.map((f) => f.key).join(", ")}`);
  }
  if (refersTo(body, component, doc, new Set(lists.map((f) => f.schema)))) {
    fail(`${component} is referenced below the top of the body`);
  }
  return lists[0]?.key;
}

function refersTo(
  s: Schema | undefined,
  component: string,
  doc: OpenApi,
  allowed: ReadonlySet<Schema>,
  seen = new Set<string>(),
): boolean {
  if (!s || allowed.has(s)) {
    return false;
  }
  if (s.$ref) {
    const name = refName(s.$ref);
    if (name === component) {
      return true;
    }
    if (seen.has(name)) {
      return false;
    }
    seen.add(name);
    return refersTo(doc.components.schemas[name], component, doc, allowed, seen);
  }
  const extra = typeof s.additionalProperties === "object" ? [s.additionalProperties] : [];
  return [...Object.values(s.properties ?? {}), ...(s.oneOf ?? []), s.items, ...extra].some(
    (child) => refersTo(child, component, doc, allowed, seen),
  );
}

interface AnalyzedResponse {
  response: ResponseShape;
  item: string | null;
  itemSchema: Schema | null;
  raw: Schema | null;
  maybeEmpty: boolean;
}

function analyzeResponse(
  m: MergedOp,
  doc: OpenApi,
  fail: (msg: string) => never,
): AnalyzedResponse {
  const success = Object.values(m.op.responses).map((r) => deref(doc, "responses", r));
  const withBody = success.filter((r) => Object.keys(r.content ?? {}).length > 0);
  const none = { item: null, itemSchema: null, raw: null, maybeEmpty: false };
  if (withBody.length === 0) {
    return { response: { kind: "empty" }, ...none };
  }
  if (withBody.length > 1) {
    fail("several success bodies");
  }
  const content = must(firstOf(withBody).content, "a success body");
  const json = content["application/json"];
  if (!json?.schema) {
    return { response: { kind: "binary" }, ...none };
  }
  const maybeEmpty = success.length > withBody.length;

  const wrapper = json.schema.$ref ? refName(json.schema.$ref) : null;
  const root = deref(doc, "schemas", json.schema);
  const props = Object.entries(root.properties ?? {});
  const arrays = props.filter(([, s]) => s.type === "array");
  const resolve = (s: Schema) => (s.$ref ? deref(doc, "schemas", s) : s);
  if (arrays.length === 1) {
    const [key, s] = firstOf(arrays);
    const names = new Set(props.map(([k]) => k));
    const paged = names.has("total_count") && names.has("offset") && names.has("limit");
    if (maybeEmpty) {
      fail("a list that may answer 204");
    }
    return {
      response: { kind: "list", items: key, paged },
      item: tsType(s.items ?? {}),
      itemSchema: resolve(s.items ?? {}),
      raw: s.items ?? {},
      maybeEmpty,
    };
  }
  if (props.length === 1) {
    const [key, s] = firstOf(props);
    const inner = resolve(s);
    if (inner.type === "object") {
      return {
        response: { kind: "item", unwrap: key },
        item: wrapper ? pascal(wrapper) : tsType(s),
        itemSchema: inner,
        raw: s,
        maybeEmpty,
      };
    }
  }
  return fail(`unrecognized response shape with ${props.map(([k]) => k).join(", ")}`);
}

const HTTP_METHODS: ReadonlyArray<HttpMethod> = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function httpMethod(method: string): HttpMethod {
  const upper = method.toUpperCase();
  const found = HTTP_METHODS.find((known) => known === upper);
  if (found === undefined) {
    throw new Error(`unknown HTTP method ${method}`);
  }
  return found;
}

function deriveVerb(id: string, method: HttpMethod, list: boolean, tag: string): string {
  if (/^(get|create|update|delete)[A-Z]/.test(id)) {
    if (method === "GET") {
      return list ? "list" : "get";
    }
    if (method === "POST") {
      return "create";
    }
    if (method === "PUT" || method === "PATCH") {
      return "update";
    }
    return "delete";
  }
  const noun = pascal(lastOf(tag.split(" ")))
    .replace(/ies$/, "y")
    .replace(/s$/, "");
  return id.replace(new RegExp(`(To|From|Of|For)?${noun}s?$`), "") || id;
}

function observable(op: OpModel) {
  const d = op.descriptor;
  return {
    input: op.fields
      .map((f) => `${f.key}${f.required ? "" : "?"}: ${f.type}`)
      .sort((a, b) => a.localeCompare(b)),
    filters: [d.filters, d.customFieldFilters],
    includes: d.includes,
    versions: [d.since, d.until],
    response: [d.response, op.item, op.maybeEmpty, op.narrows],
  };
}

function checkOverlay(ops: Array<OpModel>, doc: OpenApi, overlay: Overlay): void {
  const byId = new Map(ops.map((o) => [o.descriptor.id, o]));
  const need = (where: string, id: string): OpModel => {
    const op = byId.get(id);
    if (!op) {
      throw new Error(`overlay.${where} names unknown operation ${id}`);
    }
    return op;
  };
  for (const tag of Object.keys(overlay.namespaces)) {
    if (!doc.tags.some((t) => t.name === tag)) {
      throw new Error(`overlay.namespaces names unknown tag ${tag}`);
    }
  }
  for (const tag of overlay.stableTags) {
    if (!doc.tags.some((t) => t.name === tag)) {
      throw new Error(`overlay.stableTags names unknown tag ${tag}`);
    }
  }
  for (const [id, verb] of Object.entries(overlay.verbs)) {
    if (!need("verbs", id).verb) {
      throw new Error(`overlay.verbs names hidden operation ${id}`);
    }
    if (!/^[a-z][A-Za-z]*$/.test(verb)) {
      throw new Error(`overlay.verbs.${id} is not a camelCase verb`);
    }
  }
  for (const [id, { sibling, key }] of Object.entries(overlay.scopedDuplicates)) {
    need("scopedDuplicates", id);
    const s = need("scopedDuplicates", sibling);
    if (!s.verb) {
      throw new Error(`overlay.scopedDuplicates.${id}: sibling ${sibling} is hidden too`);
    }
    if (!s.fields.some((f) => f.key === key) && !s.where.some((f) => f.name === key)) {
      throw new Error(
        `overlay.scopedDuplicates.${id}: ${sibling} takes no "${key}", so hiding ${id} loses it`,
      );
    }
  }
  const { key: proofKey, ops: proofOps } = overlay.journalProof;
  for (const id of proofOps) {
    const op = need("journalProof", id);
    const { method, pathParams, body } = op.descriptor;
    if (!op.verb || (method !== "PUT" && method !== "PATCH") || body?.kind !== "json") {
      throw new Error(`overlay.journalProof: ${id} is no visible update with a JSON body`);
    }
    if (pathParams.join() !== "issue_id") {
      throw new Error(`overlay.journalProof: ${id} is not addressed by issue_id alone`);
    }
    if (op.fields.some((f) => f.key === proofKey)) {
      throw new Error(`overlay.journalProof: ${id} already takes ${proofKey}`);
    }
  }
  if (!ops.some((o) => uploadKey(o.descriptor) !== undefined)) {
    throw new Error(`overlay.inlineUploads: no request body uses ${overlay.inlineUploads}`);
  }
  for (const id of overlay.extras) {
    need("extras", id);
  }
  for (const [id, replaced] of Object.entries(overlay.coveredByExtras)) {
    need("coveredByExtras", id);
    if (!overlay.extras.includes(replaced)) {
      throw new Error(`overlay.coveredByExtras.${id}: no extra replaces ${replaced}`);
    }
  }
  for (const [id, sibling] of Object.entries(overlay.aliases)) {
    const a = need("aliases", id);
    const s = need("aliases", sibling);
    if (!s.verb) {
      throw new Error(`overlay.aliases.${id}: ${sibling} is hidden too (${s.hidden})`);
    }
    const theirs = new Map(Object.entries(observable(s)));
    for (const [what, value] of Object.entries(observable(a))) {
      if (JSON.stringify(value) !== JSON.stringify(theirs.get(what))) {
        throw new Error(`overlay.aliases.${id}: its ${what} differs from ${sibling}`);
      }
    }
  }
  for (const id of Object.keys(overlay.shadowedSiblings)) {
    if (need("shadowedSiblings", id).descriptor.body?.kind !== "json") {
      throw new Error(`overlay.shadowedSiblings.${id}: the operation has no JSON request body`);
    }
  }
  for (const [id, param] of Object.entries(overlay.keyset)) {
    const op = need("keyset", id);
    if (op.descriptor.response.kind !== "list" || !op.descriptor.response.paged) {
      throw new Error(`overlay.keyset.${id} is not a paged list`);
    }
    if (!op.descriptor.filters[param]) {
      throw new Error(`overlay.keyset.${id}: no filter ${param}`);
    }
  }
  for (const [id, keys] of Object.entries(overlay.clearAsEmpty)) {
    const op = need("clearAsEmpty", id);
    for (const key of keys) {
      const field = op.fields.find((f) => f.key === key);
      if (!field?.type.includes("null")) {
        throw new Error(`overlay.clearAsEmpty.${id}: ${key} is not a nullable body field`);
      }
    }
  }
  for (const { ops: ids, params } of overlay.queryIdIgnores) {
    for (const id of ids) {
      const query = need("queryIdIgnores", id).descriptor.query;
      if (query.query_id === undefined) {
        throw new Error(`overlay.queryIdIgnores.${id}: no query_id`);
      }
      for (const name of params) {
        if (name === "query_id" || query[name] === undefined) {
          throw new Error(`overlay.queryIdIgnores.${id}: no top-level query input ${name}`);
        }
      }
    }
  }
  for (const { ops: ids, filters } of overlay.commaLists) {
    for (const id of ids) {
      const op = need("commaLists", id);
      for (const name of filters) {
        if (!op.descriptor.filters[name]?.ops.includes("=")) {
          throw new Error(`overlay.commaLists.${id}: no filter ${name} documents =`);
        }
      }
    }
  }
  for (const { ops: ids, filters } of overlay.projectScoped) {
    for (const id of ids) {
      const op = need("projectScoped", id);
      for (const name of filters) {
        if (!op.descriptor.filters[name]) {
          throw new Error(`overlay.projectScoped.${id}: no filter ${name}`);
        }
      }
    }
  }
  for (const [id, notes] of Object.entries(overlay.filterNotes)) {
    const op = need("filterNotes", id);
    for (const name of Object.keys(notes)) {
      if (!op.descriptor.filters[name]) {
        throw new Error(`overlay.filterNotes.${id}: no filter ${name}`);
      }
    }
  }
  const filters = ops.flatMap((o) => o.where);
  for (const name of Object.keys(overlay.filterValues)) {
    if (!filters.some((f) => f.name === name)) {
      throw new Error(`overlay.filterValues names unknown filter ${name}`);
    }
  }
  for (const name of Object.keys(overlay.subtrees)) {
    if (!filters.some((f) => f.name === name && f.caps.includes("contains"))) {
      throw new Error(`overlay.subtrees.${name}: no id filter of that name documents ~`);
    }
  }
  for (const [name, words] of Object.entries(overlay.filterWords)) {
    const specs = ops.flatMap((o) => o.where.filter((f) => f.name === name).map((f) => f.spec));
    if (specs.length === 0) {
      throw new Error(`overlay.filterWords names unknown filter ${name}`);
    }
    for (const [word, code] of Object.entries(words)) {
      if (!specs.some((s) => s.ops.includes(code))) {
        throw new Error(`overlay.filterWords.${name}.${word}: no ${name} filter documents ${code}`);
      }
    }
  }
  for (const id of Object.keys(overlay.safety)) {
    need("safety", id);
  }
  for (const id of Object.keys(overlay.descriptions)) {
    need("descriptions", id);
  }
  for (const inc of overlay.sparseIncludes) {
    if (!ops.some((o) => o.descriptor.includes.includes(inc))) {
      throw new Error(`overlay.sparseIncludes names ${inc}, which no operation includes`);
    }
  }
}
