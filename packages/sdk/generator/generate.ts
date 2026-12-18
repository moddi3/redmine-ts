import { format } from "vite-plus/fmt";
import { uploadKey } from "../src/core/op.ts";
import { catalogFile } from "./catalog.ts";
import { mergeSpecs } from "./merge.ts";
import type { Drift, Merged } from "./merge.ts";
import { CUSTOM_FIELD_PROSE, whereLegend } from "./filters.ts";
import { firstOf, must } from "./must.ts";
import { analyzeOperations, filterDoc, isVisible } from "./operations.ts";
import type { OpModel, VisibleOp } from "./operations.ts";
import { overlay as defaultOverlay } from "./overlay.ts";
import type { Overlay } from "./overlay.ts";
import { deref, isRef, operations, refName, replaceSentences } from "./spec.ts";
import type { Schema, SpecFile } from "./spec.ts";
import { jsDoc, members, objectBody, pascal, propertyKey, sinceTag, tsType } from "./typescript.ts";
import type { Member } from "./typescript.ts";

const HEADER = "// Generated from spec/redmine-openapi/*.yaml by `vp run gen`. Do not edit.\n\n";

export interface Report {
  drift: Drift;
  ops: number;
  hidden: Array<{ id: string; reason: string }>;
  schemas: number;
  namespaces: Record<string, Array<[verb: string, operationId: string]>>;
  includeMisses: Array<string>;
  inlineUploads: Array<string>;
}

export interface Generated {
  files: Record<string, string>;
  report: Report;
}

export async function generate(
  specs: Array<SpecFile>,
  overlay: Overlay = defaultOverlay,
): Promise<Generated> {
  const merged = mergeSpecs(replaceSentences(specs, overlay.sentences), overlay.resolved);
  const { ops, includeMisses } = analyzeOperations(merged, overlay);
  const schemas = schemaTypes(merged, ops);
  const raw = {
    "src/generated/versions.ts": versionsFile(merged.versions),
    "src/generated/schemas.ts": schemasFile(schemas),
    "src/generated/inputs.ts": inputsFile(ops, schemas),
    "src/generated/ops.ts": opsFile(ops, schemas),
    "src/generated/slots.ts": slotsFile(ops),
    "src/generated/resources.ts": resourcesFile(ops, merged, schemas),
    "src/generated/catalog.ts": catalogFile(ops, merged),
  };
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(raw)) {
    const out = await format(path, HEADER + text, {});
    if (out.errors.length > 0) {
      throw new Error(`${path} does not parse: ${JSON.stringify(out.errors)}`);
    }
    files[path] = out.code;
  }
  const namespaces: Report["namespaces"] = {};
  for (const op of ops) {
    if (op.verb) {
      (namespaces[op.namespace] ??= []).push([op.verb, op.descriptor.id]);
    }
  }
  return {
    files,
    report: {
      drift: merged.drift,
      ops: ops.length,
      hidden: ops.flatMap((o) => (o.hidden ? [{ id: o.descriptor.id, reason: o.hidden }] : [])),
      schemas: schemas.length,
      namespaces,
      includeMisses,
      inlineUploads: ops.flatMap((o) => (uploadKey(o.descriptor) ? [o.descriptor.id] : [])),
    },
  };
}

function versionsFile(versions: Array<string>): string {
  const ladder = versions.map(
    (v, i) =>
      `${JSON.stringify(v)}: ${versions
        .slice(0, i + 1)
        .map((x) => JSON.stringify(x))
        .join(" | ")};`,
  );
  return `export const VERSIONS = ${JSON.stringify(versions)} as const;

export type RedmineVersion = (typeof VERSIONS)[number];

export type LatestVersion = ${JSON.stringify(versions.at(-1))};

/** For a declared server version, every version whose additions it includes. */
export interface Ladder {
${ladder.join("\n")}
}
`;
}

interface SchemaType {
  name: string;
  text: string;
}

function schemaTypes(merged: Merged, ops: Array<OpModel>): Array<SchemaType> {
  const doc = merged.latest;
  const errors = new Set<string>();
  const wrappers = new Set<string>();
  for (const { op } of operations(doc)) {
    for (const [code, r] of Object.entries(op.responses)) {
      for (const c of Object.values(deref(doc, "responses", r).content ?? {})) {
        if (c.schema && isRef(c.schema)) {
          (code.startsWith("2") ? wrappers : errors).add(refName(c.schema.$ref));
        }
      }
    }
  }
  const added = new Map(merged.drift.addedSchemas.map((s) => [s.name, s.since]));
  const exposedBy = new Map<string, Array<OpModel>>();
  // A schema new to a later spec can name a shape older servers already send (issue_child in 7.0.2-r1),
  // so its type dates from the first version whose payloads can hold it.
  const reachable = new Map<string, string>();
  for (const m of merged.ops) {
    const reached = new Set<string>();
    const contents = [
      ...Object.values(m.op.responses).map((r) => deref(doc, "responses", r).content),
      m.op.requestBody?.content,
    ];
    for (const c of contents) {
      for (const { schema } of Object.values(c ?? {})) {
        refsIn(schema, doc.components.schemas, reached);
        sinceIn(schema, m.since, doc.components.schemas, merged.versions, reachable);
      }
    }
    const op = must(
      ops.find((o) => o.descriptor.id === m.op.operationId),
      `the model of ${m.op.operationId}`,
    );
    for (const name of reached) {
      exposedBy.set(name, [...(exposedBy.get(name) ?? []), op]);
    }
  }
  return Object.entries(doc.components.schemas).flatMap(([name, schema]) => {
    if (errors.has(name)) {
      return [];
    }
    const s = wrappers.has(name) ? Object.values(schema.properties ?? {})[0] : schema;
    if (!s || s.$ref) {
      throw new Error(`schema ${name}: cannot unwrap`);
    }
    const type = pascal(name);
    const exposing = exposedBy.get(name) ?? [];
    const alpha = exposing.length > 0 && exposing.every((o) => o.descriptor.stability === "alpha");
    const since = added.has(name) ? (reachable.get(name) ?? added.get(name)) : undefined;
    const comment = jsDoc(s.description, [
      ...sinceTag(since === merged.versions[0] ? undefined : since),
      ...(alpha ? ["@stability alpha"] : []),
    ]);
    const text = s.properties
      ? `${comment}export interface ${type} ${objectBody(members(s))}\n`
      : `${comment}export type ${type} = ${tsType(s)};\n`;
    return [{ name: type, text }];
  });
}

function refsIn(s: Schema | undefined, components: Record<string, Schema>, acc: Set<string>): void {
  if (!s) {
    return;
  }
  if (s.$ref) {
    const name = refName(s.$ref);
    if (!acc.has(name)) {
      acc.add(name);
      refsIn(components[name], components, acc);
    }
    return;
  }
  for (const p of Object.values(s.properties ?? {})) {
    refsIn(p, components, acc);
  }
  for (const o of s.oneOf ?? []) {
    refsIn(o, components, acc);
  }
  refsIn(s.items, components, acc);
  if (typeof s.additionalProperties === "object") {
    refsIn(s.additionalProperties, components, acc);
  }
}

function sinceIn(
  s: Schema | undefined,
  at: string,
  components: Record<string, Schema>,
  versions: Array<string>,
  acc: Map<string, string>,
): void {
  if (!s) {
    return;
  }
  const own = s["x-since"];
  const here = own && versions.indexOf(own) > versions.indexOf(at) ? own : at;
  if (s.$ref) {
    const name = refName(s.$ref);
    const seen = acc.get(name);
    if (seen === undefined || versions.indexOf(here) < versions.indexOf(seen)) {
      acc.set(name, here);
      sinceIn(components[name], here, components, versions, acc);
    }
    return;
  }
  for (const p of Object.values(s.properties ?? {})) {
    sinceIn(p, here, components, versions, acc);
  }
  for (const o of s.oneOf ?? []) {
    sinceIn(o, here, components, versions, acc);
  }
  sinceIn(s.items, here, components, versions, acc);
  if (typeof s.additionalProperties === "object") {
    sinceIn(s.additionalProperties, here, components, versions, acc);
  }
}

function schemasFile(schemas: Array<SchemaType>): string {
  const body = schemas.map((s) => s.text).join("\n");
  return imports(body, [["BinarySource", "../core/files.ts"]]) + body;
}

function imports(body: string, candidates: Array<[name: string, from: string]>): string {
  const code = body.replaceAll(/\/\*\*[\s\S]*?\*\//g, "");
  const byModule = new Map<string, Array<string>>();
  for (const [name, from] of candidates) {
    if (new RegExp(`\\b${name}\\b`).test(code)) {
      byModule.set(from, [...(byModule.get(from) ?? []), name]);
    }
  }
  const lines = [...byModule].map(
    ([from, names]) => `import type { ${names.sort().join(", ")} } from "${from}";`,
  );
  return lines.length > 0 ? `${lines.join("\n")}\n\n` : "";
}

function schemaImports(schemas: Array<SchemaType>): Array<[string, string]> {
  return schemas.map((s) => [s.name, "./schemas.ts"]);
}

function inputImports(ops: Array<OpModel>): Array<[string, string]> {
  return ops.flatMap((o) => {
    const n = names(o);
    return [n.input, n.where, n.include].map((x): [string, string] => [x, "./inputs.ts"]);
  });
}

const names = (op: OpModel) => {
  const P = pascal(op.descriptor.id);
  return { input: `${P}Input`, where: `${P}Where`, include: `${P}Include` };
};

const PROOF_DOC = [
  "The newest journal the caller saw, by id, or 0 for none. The client first reads the issue's journals with",
  'the same options and refuses with kind "conflict", sending nothing, when a journal has a higher id or when',
  "`last_journal_id` names no journal of the issue that this user can see. Not sent to Redmine.",
].join("\n");

function inputTypes(op: OpModel): string {
  const n = names(op);
  const generic = op.descriptor.includes.length > 0;
  const hasWhere = op.where.length > 0 || op.descriptor.customFieldFilters;
  const out: Array<string> = [];
  if (generic) {
    out.push(
      `export type ${n.include} = ${op.descriptor.includes.map((i) => JSON.stringify(i)).join(" | ")};\n`,
    );
  }
  if (hasWhere) {
    const fields = op.where.map(
      (f) =>
        `${f.doc}${propertyKey(f.name)}?: Cond<string | number${f.caps.length > 0 ? `, ${f.caps.map((c) => JSON.stringify(c)).join(" | ")}` : ""}>;\n`,
    );
    if (op.descriptor.customFieldFilters) {
      fields.push(
        `${filterDoc(CUSTOM_FIELD_PROSE, undefined)}[field: \`cf_\${number}\`]: Cond<string | number, "not" | "range" | "text" | "presence">;\n`,
      );
    }
    out.push(
      `${jsDoc(whereLegend(op.where, op.descriptor.customFieldFilters))}export interface ${n.where} {\n${fields.join("")}}\n`,
    );
  }
  const fields: Array<Member> = [...op.fields];
  if (hasWhere && !op.list) {
    fields.push({
      key: "where",
      type: n.where,
      required: false,
      doc: "",
      schema: { type: "object" },
      description: undefined,
    });
  }
  const proof = op.descriptor.journalProof;
  if (proof !== undefined) {
    fields.push({
      key: proof,
      type: "JournalProof",
      required: false,
      doc: jsDoc(PROOF_DOC),
      schema: { type: "object" },
      description: undefined,
    });
  }
  const base = op.list ? `ListInput<${hasWhere ? n.where : "never"}>` : null;
  if (fields.length === 0) {
    out.push(`export type ${n.input} = ${base ?? "Record<string, never>"};\n`);
  } else {
    const params = generic ? `<I extends ${n.include} = ${n.include}>` : "";
    out.push(
      `export interface ${n.input}${params}${base ? ` extends ${base}` : ""} ${objectBody(fields)}\n`,
    );
  }
  return out.join("\n");
}

function returnType(op: OpModel, narrowed: boolean): string {
  const kind = op.descriptor.response.kind;
  if (kind === "empty") {
    return "Promise<void>";
  }
  if (kind === "binary") {
    return "Promise<Download>";
  }
  const narrows = op.narrows.map((i) => JSON.stringify(i)).join(" | ");
  const item =
    narrowed && narrows
      ? `[I] extends [never] ? ${op.item} : Included<${op.item}, Extract<I, ${narrows}>>`
      : must(op.item, `the item type of ${op.descriptor.id}`);
  if (kind === "list") {
    return `Listing<${item}>`;
  }
  return `Promise<${op.maybeEmpty ? `(${item}) | undefined` : item}>`;
}

function literal(v: unknown): string {
  if (Array.isArray(v)) {
    return `[${v.map(literal).join(", ")}]`;
  }
  if (v !== null && typeof v === "object") {
    return `{ ${Object.entries(v)
      .map(([k, x]) => `${propertyKey(k)}: ${literal(x)}`)
      .join(", ")} }`;
  }
  return JSON.stringify(v);
}

function inputsFile(ops: Array<OpModel>, schemas: Array<SchemaType>): string {
  const body = ops.flatMap((op) => (isVisible(op) ? [inputTypes(op)] : [])).join("\n");
  return (
    imports(body, [
      ["BinarySource", "../core/files.ts"],
      ["UploadEntry", "../core/files.ts"],
      ["JournalProof", "../core/journals.ts"],
      ["Cond", "../core/listing.ts"],
      ["ListInput", "../core/listing.ts"],
      ...schemaImports(schemas),
    ]) + body
  );
}

function opsFile(ops: Array<OpModel>, schemas: Array<SchemaType>): string {
  const types = ops.flatMap((o) => (o.verb ? [] : [inputTypes(o)])).join("\n");
  const consts = ops.map((op) => {
    const { id } = op.descriptor;
    return `export const ${id}: Op<${JSON.stringify(id)}, ${names(op).input}, ${returnType(op, false)}> = ${literal(op.descriptor)};\n`;
  });
  const registry = `type Ops = {\n${ops.map((o) => `readonly ${o.descriptor.id}: typeof ${o.descriptor.id};\n`).join("")}};\n\nexport const ops: Ops = { ${ops.map((o) => o.descriptor.id).join(", ")} };\n`;
  const body = `${types}\n${consts.join("\n")}\n${registry}`;
  return (
    imports(body, [
      ["BinarySource", "../core/files.ts"],
      ["Download", "../core/files.ts"],
      ["UploadEntry", "../core/files.ts"],
      ["JournalProof", "../core/journals.ts"],
      ["Cond", "../core/listing.ts"],
      ["ListInput", "../core/listing.ts"],
      ["Listing", "../core/listing.ts"],
      ["Op", "../core/op.ts"],
      ...inputImports(ops.filter(isVisible)),
      ...schemaImports(schemas),
    ]) + body
  );
}

function slotsFile(ops: Array<OpModel>): string {
  const byNamespace = new Map<string, Array<VisibleOp>>();
  for (const op of ops.filter(isVisible)) {
    byNamespace.set(op.namespace, [...(byNamespace.get(op.namespace) ?? []), op]);
  }
  const entries = [...byNamespace].map(
    ([ns, list]) =>
      `${propertyKey(ns)}: { ${list.map((o) => `${propertyKey(o.verb)}: ops.${o.descriptor.id}`).join(", ")} },\n`,
  );
  return `import type { SlotTable } from "../core/op.ts";
import { ops } from "./ops.ts";

export const SLOTS: SlotTable = {\n${entries.join("")}};
`;
}

function method(op: VisibleOp, oldest: string): string {
  const n = names(op);
  const generic = op.descriptor.includes.length > 0;
  const optional = !op.fields.some((f) => f.required);
  const tags = [
    ...(op.docsUrl ? [`@see ${op.docsUrl}`] : []),
    ...sinceTag(op.descriptor.since === oldest ? undefined : op.descriptor.since),
    ...(op.descriptor.stability === "alpha" ? ["@stability alpha"] : []),
  ];
  const text = [op.summary, op.description].filter(Boolean).join("\n\n");
  return `${jsDoc(text, tags)}${op.verb}${generic ? `<const I extends ${n.include} = never>` : ""}(input${optional ? "?" : ""}: ${n.input}${generic ? "<I>" : ""}, options?: CallOptions): ${returnType(op, generic)};\n`;
}

function resourcesFile(ops: Array<OpModel>, merged: Merged, schemas: Array<SchemaType>): string {
  const oldest = firstOf(merged.versions);
  const removed = ops.filter((o) => o.descriptor.until !== null && o.verb);
  if (removed.length > 0) {
    throw new Error(
      `version gating for removed operations is not generated yet: ${removed.map((o) => o.descriptor.id).join(", ")}`,
    );
  }
  const visible = ops.filter(isVisible);
  const tagOrder = merged.latest.tags.map((t) => t.name);
  const namespaces = [...new Set(visible.map((o) => o.namespace))].sort(
    (a, b) =>
      tagOrder.indexOf(
        must(
          visible.find((o) => o.namespace === a),
          `an operation in ${a}`,
        ).tag,
      ) -
      tagOrder.indexOf(
        must(
          visible.find((o) => o.namespace === b),
          `an operation in ${b}`,
        ).tag,
      ),
  );

  const interfaces: Array<string> = [];
  const groups = new Map<string, Array<string>>();
  for (const version of merged.versions) {
    const members: Array<string> = [];
    for (const ns of namespaces) {
      const list = visible.filter((o) => o.namespace === ns && o.descriptor.since === version);
      if (list.length === 0) {
        continue;
      }
      const tag = must(
        merged.latest.tags.find((t) => t.name === firstOf(list).tag),
        `the tag of ${ns}`,
      );
      const name =
        version === oldest
          ? `${pascal(ns)}Namespace`
          : `${pascal(ns)}Since${version.replace(".", "")}`;
      const doc = jsDoc(
        `${tag.name}. ${tag.description ?? ""}`.trim(),
        tag.externalDocs ? [`@see ${tag.externalDocs.url}`] : [],
      );
      interfaces.push(
        `${doc}export interface ${name} {\n${list.map((o) => method(o, oldest)).join("\n")}}\n`,
      );
      members.push(`${propertyKey(ns)}: ${name};\n`);
    }
    if (members.length > 0) {
      groups.set(version, members);
    }
  }

  const methods = namespaces.map(
    (ns) =>
      `${propertyKey(ns)}: { ${visible
        .flatMap((o) =>
          o.namespace === ns
            ? [`${propertyKey(o.verb)}: ${JSON.stringify(o.descriptor.method)}`]
            : [],
        )
        .join("; ")} };\n`,
  );
  const additions = [...groups.keys()].filter((v) => v !== oldest);
  const resources = [
    "BaseResources",
    ...additions.map(
      (v) =>
        `(AtLeast<V, ${JSON.stringify(v)}> extends true ? Additions${v.replace(".", "")} : unknown)`,
    ),
  ].join(" & ");
  const body = `${interfaces.join("\n")}
export interface BaseResources {\n${groups.get(oldest)?.join("") ?? ""}}

${additions.map((v) => `export interface Additions${v.replace(".", "")} {\n${must(groups.get(v), `the additions of ${v}`).join("")}}\n`).join("\n")}
/** The generated namespaces available on a server declared as V. */
export type Resources<${additions.length > 0 ? "V" : "_V"} extends RedmineVersion> = ${resources};

/** The HTTP method each generated method sends, in every version. \`access\` narrows the client type by it. */
export interface HttpMethods {\n${methods.join("")}}
`;
  return (
    imports(body, [
      ["CallOptions", "../core/config.ts"],
      ["Download", "../core/files.ts"],
      ["Listing", "../core/listing.ts"],
      ["Included", "../core/op.ts"],
      ["AtLeast", "../core/version.ts"],
      ...inputImports(visible),
      ...schemaImports(schemas),
      ["RedmineVersion", "./versions.ts"],
    ]) + body
  );
}
