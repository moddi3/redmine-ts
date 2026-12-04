import { firstOf, lastOf, must } from "./must.ts";
import { deref, escapePointer, operations, refName } from "./spec.ts";
import type {
  Content,
  OpenApi,
  Param,
  ResolvedOperation,
  Response,
  Schema,
  SpecFile,
} from "./spec.ts";

export interface Drift {
  addedOps: Array<{ id: string; since: string }>;
  removedOps: Array<{ id: string; until: string }>;
  addedSchemas: Array<{ name: string; since: string }>;
  addedProperties: Array<{ pointer: string; since: string }>;
  addedValues: Array<{ pointer: string; value: string | number | boolean; since: string }>;
  conflicts: Array<string>;
  resolved: Array<{ pointer: string; reason: string }>;
}

export interface MergedOp {
  path: string;
  method: string;
  op: ResolvedOperation;
  since: string;
  until: string | null;
}

export interface Merged {
  versions: Array<string>;
  latest: OpenApi;
  ops: Array<MergedOp>;
  drift: Drift;
}

interface At<T> {
  version: string;
  node: T;
}

export function mergeSpecs(
  specs: Array<SpecFile>,
  resolved: Readonly<Record<string, string>>,
): Merged {
  const versions = specs.map((s) => s.version);
  const newest = lastOf(specs);
  const drift: Drift = {
    addedOps: [],
    removedOps: [],
    addedSchemas: [],
    addedProperties: [],
    addedValues: [],
    conflicts: [],
    resolved: [],
  };
  const conflicts: Array<{ pointer: string; detail: string }> = [];
  const ctx: Ctx = {
    conflict: (pointer, detail) => conflicts.push({ pointer, detail }),
    added: (pointer, since) => drift.addedProperties.push({ pointer, since }),
    addedValue: (pointer, value, since) => drift.addedValues.push({ pointer, value, since }),
    doc: (version) =>
      must(
        specs.find((s) => s.version === version),
        `the ${version} spec`,
      ).doc,
  };

  const schemas: Record<string, Schema> = {};
  for (const name of Object.keys(newest.doc.components.schemas)) {
    const having = specs.flatMap((s) => {
      const n = s.doc.components.schemas[name];
      return n ? [{ version: s.version, node: n }] : [];
    });
    if (having.length < specs.length) {
      drift.addedSchemas.push({ name, since: firstOf(having).version });
    }
    schemas[name] = mergeSchema(`#/components/schemas/${escapePointer(name)}`, having, ctx);
  }
  for (const s of specs) {
    for (const name of Object.keys(s.doc.components.schemas)) {
      if (!(name in schemas)) {
        ctx.conflict(
          `#/components/schemas/${escapePointer(name)}`,
          `schema removed after ${s.version}`,
        );
      }
    }
  }

  const byId = new Map<
    string,
    Array<At<{ path: string; method: string; op: ResolvedOperation }>>
  >();
  for (const s of specs) {
    for (const entry of operations(s.doc)) {
      const list = byId.get(entry.op.operationId) ?? [];
      list.push({ version: s.version, node: entry });
      byId.set(entry.op.operationId, list);
    }
  }

  const ops: Array<MergedOp> = [];
  for (const [id, having] of byId) {
    const since = firstOf(having).version;
    const last = lastOf(having);
    const until = last.version === newest.version ? null : last.version;
    if (since !== versions[0]) {
      drift.addedOps.push({ id, since });
    }
    if (until) {
      drift.removedOps.push({ id, until });
    }
    for (const [i, h] of having.entries()) {
      if (h.version !== versions[versions.indexOf(since) + i]) {
        ctx.conflict(
          `#/paths/${escapePointer(last.node.path)}/${last.node.method}`,
          `${id} is missing in a version between ${since} and ${last.version}`,
        );
      }
    }
    ops.push({ ...last.node, op: mergeOperation(having, specs, ctx), since, until });
  }

  const order = [...operations(newest.doc)].map((e) => e.op.operationId);
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  ops.sort((a, b) => rank(a.op.operationId) - rank(b.op.operationId));

  for (const { pointer, detail } of conflicts) {
    const reason = resolved[pointer];
    if (reason === undefined) {
      drift.conflicts.push(`${pointer}: ${detail}`);
    } else if (!drift.resolved.some((r) => r.pointer === pointer)) {
      drift.resolved.push({ pointer, reason });
    }
  }
  for (const pointer of Object.keys(resolved)) {
    if (!conflicts.some((c) => c.pointer === pointer)) {
      throw new Error(`overlay.resolved names ${pointer}, which is not a conflict`);
    }
  }
  if (drift.conflicts.length > 0) {
    throw new Error(
      `non-additive spec drift; resolve each in generator/overlay.ts#resolved:\n  ${drift.conflicts.join("\n  ")}`,
    );
  }

  return {
    versions,
    latest: { ...newest.doc, components: { ...newest.doc.components, schemas } },
    ops,
    drift,
  };
}

interface Ctx {
  conflict(pointer: string, detail: string): void;
  added(pointer: string, since: string): void;
  addedValue(pointer: string, value: string | number | boolean, since: string): void;
  doc(version: string): OpenApi;
}

function shallowShape(s: Schema): string {
  const additional =
    typeof s.additionalProperties === "object" ? "schema" : (s.additionalProperties ?? null);
  return JSON.stringify([
    s.$ref,
    s.type,
    s.format,
    Boolean(s.nullable),
    s.enum !== undefined,
    s.oneOf?.length,
    additional,
  ]);
}

/** A schema's shape without its descriptions, compared as JSON across spec versions. */
type Structure = null | boolean | number | string | { cycle: number } | ReadonlyArray<Structure>;

function deepStructure(s: Schema, doc: OpenApi, seen: ReadonlyArray<string> = []): Structure {
  if (s.$ref) {
    const name = refName(s.$ref);
    if (seen.includes(name)) {
      return { cycle: seen.length - seen.indexOf(name) };
    }
    return deepStructure(deref(doc, "schemas", s), doc, [...seen, name]);
  }
  const additional =
    typeof s.additionalProperties === "object"
      ? deepStructure(s.additionalProperties, doc, seen)
      : (s.additionalProperties ?? null);
  return [
    s.type ?? null,
    s.format ?? null,
    Boolean(s.nullable),
    s.enum ? s.enum.map((v) => JSON.stringify(v)).sort((a, b) => a.localeCompare(b)) : null,
    s.minimum ?? null,
    s.maximum ?? null,
    [...(s.required ?? [])].sort(),
    Object.entries(s.properties ?? {})
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, p]) => [key, deepStructure(p, doc, seen)]),
    s.items ? deepStructure(s.items, doc, seen) : null,
    (s.oneOf ?? []).map((o) => deepStructure(o, doc, seen)),
    additional,
  ];
}

function mergeEnum(pointer: string, nodes: Array<At<Schema>>, ctx: Ctx): Array<string> {
  const latest = lastOf(nodes).node.enum;
  if (!latest) {
    return [];
  }
  const notes: Array<string> = [];
  for (const value of latest) {
    const first = nodes.findIndex((n) => n.node.enum?.includes(value));
    if (nodes.slice(first).some((n) => !n.node.enum?.includes(value))) {
      ctx.conflict(pointer, `enum value ${JSON.stringify(value)} disappears and comes back`);
    }
    if (first > 0) {
      const since = must(nodes[first], "the first node with the value").version;
      ctx.addedValue(pointer, value, since);
      notes.push(`\`${String(value)}\` needs Redmine ${since} or newer.`);
    }
  }
  for (const { version, node } of nodes) {
    for (const value of node.enum ?? []) {
      if (!latest.includes(value)) {
        ctx.conflict(pointer, `enum value ${JSON.stringify(value)} removed after ${version}`);
      }
    }
  }
  return notes;
}

function schemaName(s: Schema): string {
  return s.$ref ? refName(s.$ref) : "an inline schema";
}

function mergeSchema(pointer: string, nodes: Array<At<Schema>>, ctx: Ctx, describe = true): Schema {
  const at = lastOf(nodes);
  const latest = at.node;
  if (nodes.some(({ node }) => node.$ref !== latest.$ref)) {
    const want = JSON.stringify(deepStructure(latest, ctx.doc(at.version)));
    for (const { version, node } of nodes.slice(0, -1)) {
      if (JSON.stringify(deepStructure(node, ctx.doc(version))) !== want) {
        ctx.conflict(
          pointer,
          `${version} ${schemaName(node)} holds another shape than ${schemaName(latest)}`,
        );
      }
    }
    return { ...latest };
  }
  for (const { version, node } of nodes.slice(0, -1)) {
    if (shallowShape(node) !== shallowShape(latest)) {
      ctx.conflict(pointer, `${version} ${shallowShape(node)} became ${shallowShape(latest)}`);
    }
  }
  const out: Schema = { ...latest };
  const notes = [
    ...(describe ? mergeEnum(pointer, nodes, ctx) : []),
    ...(latest.items
      ? mergeEnum(
          `${pointer}/items`,
          present(nodes, (n) => n.items),
          ctx,
        )
      : []),
  ];
  if (notes.length > 0) {
    out.description = [latest.description?.trim(), ...notes].filter(Boolean).join("\n");
  }
  if (latest.properties) {
    out.properties = {};
    for (const key of Object.keys(latest.properties)) {
      const at = `${pointer}/properties/${escapePointer(key)}`;
      const having = nodes.flatMap(({ version, node }) => {
        const p = node.properties?.[key];
        return p ? [{ version, node: p }] : [];
      });
      const merged = mergeSchema(at, having, ctx);
      if (having.length < nodes.length) {
        const since = firstOf(having).version;
        const firstIndex = nodes.findIndex((n) => n.version === since);
        if (nodes.slice(firstIndex).some((n) => !n.node.properties?.[key])) {
          ctx.conflict(at, `property disappears after ${since} and comes back`);
        }
        merged["x-since"] = since;
        ctx.added(at, since);
      }
      out.properties[key] = merged;
    }
    out.required = (latest.required ?? []).filter((key) =>
      nodes.every((n) => n.node.properties?.[key]),
    );
  }
  for (const { version, node } of nodes) {
    for (const key of Object.keys(node.properties ?? {})) {
      if (!latest.properties?.[key]) {
        ctx.conflict(
          `${pointer}/properties/${escapePointer(key)}`,
          `property removed after ${version}`,
        );
      }
    }
  }
  if (latest.items) {
    out.items = mergeSchema(
      `${pointer}/items`,
      present(nodes, (n) => n.items),
      ctx,
      false,
    );
  }
  if (latest.oneOf) {
    out.oneOf = latest.oneOf.map((_, i) =>
      mergeSchema(
        `${pointer}/oneOf/${i}`,
        present(nodes, (n) => n.oneOf?.[i]),
        ctx,
      ),
    );
  }
  if (typeof latest.additionalProperties === "object") {
    out.additionalProperties = mergeSchema(
      `${pointer}/additionalProperties`,
      present(nodes, (n) =>
        typeof n.additionalProperties === "object" ? n.additionalProperties : undefined,
      ),
      ctx,
    );
  }
  return out;
}

function present<T>(nodes: Array<At<Schema>>, pick: (s: Schema) => T | undefined): Array<At<T>> {
  return nodes.flatMap(({ version, node }) => {
    const n = pick(node);
    return n === undefined ? [] : [{ version, node: n }];
  });
}

function success(op: ResolvedOperation): Array<string> {
  return Object.keys(op.responses).filter((c) => c.startsWith("2"));
}

function mergeOperation(
  having: Array<At<{ path: string; method: string; op: ResolvedOperation }>>,
  specs: Array<SpecFile>,
  ctx: Ctx,
): ResolvedOperation {
  const last = lastOf(having).node;
  const pointer = `#/paths/${escapePointer(last.path)}/${last.method}`;
  for (const { version, node } of having.slice(0, -1)) {
    if (node.path !== last.path || node.method !== last.method) {
      ctx.conflict(pointer, `${version} served it at ${node.method.toUpperCase()} ${node.path}`);
    }
  }
  const docOf = (version: string) =>
    must(
      specs.find((s) => s.version === version),
      `the ${version} spec`,
    ).doc;

  const params = last.op.parameters.map((param) => {
    const at = `${pointer}/parameters/${escapePointer(param.name)}`;
    const versions = having.flatMap(({ version, node }) => {
      const p = node.op.parameters.find((q) => q.name === param.name && q.in === param.in);
      return p ? [{ version, node: p }] : [];
    });
    const merged: Param = {
      ...param,
      schema: mergeSchema(
        `${at}/schema`,
        versions.map(({ version, node }) => ({ version, node: node.schema })),
        ctx,
      ),
    };
    if (versions.length < having.length) {
      merged["x-since"] = firstOf(versions).version;
      merged.required = false;
      ctx.added(at, firstOf(versions).version);
    }
    return merged;
  });
  for (const { version, node } of having) {
    for (const p of node.op.parameters) {
      if (!params.some((q) => q.name === p.name && q.in === p.in)) {
        ctx.conflict(
          `${pointer}/parameters/${escapePointer(p.name)}`,
          `parameter removed after ${version}`,
        );
      }
    }
  }

  const contents = (
    pick: (op: ResolvedOperation, doc: OpenApi) => Record<string, Content> | undefined,
    at: string,
  ) => {
    const latestContent = pick(last.op, docOf(lastOf(having).version)) ?? {};
    const out: Record<string, Content> = {};
    for (const { version, node } of having) {
      const c = pick(node.op, docOf(version)) ?? {};
      if (Object.keys(c).sort().join() !== Object.keys(latestContent).sort().join()) {
        ctx.conflict(at, `${version} content types ${Object.keys(c).join(", ") || "none"}`);
      }
    }
    for (const [type, { schema }] of Object.entries(latestContent)) {
      if (!schema) {
        out[type] = {};
        continue;
      }
      const versions = having.flatMap(({ version, node }) => {
        const s = pick(node.op, docOf(version))?.[type]?.schema;
        return s ? [{ version, node: s }] : [];
      });
      out[type] = {
        schema: mergeSchema(`${at}/content/${escapePointer(type)}/schema`, versions, ctx),
      };
    }
    return out;
  };

  const responses: Record<string, Response> = {};
  for (const code of success(last.op)) {
    const at = `${pointer}/responses/${code}`;
    responses[code] = {
      content: contents((op, doc) => {
        const r = op.responses[code];
        return r && deref(doc, "responses", r).content;
      }, at),
    };
  }
  for (const { version, node } of having) {
    if (success(node.op).join() !== success(last.op).join()) {
      ctx.conflict(
        `${pointer}/responses`,
        `${version} success codes ${success(node.op).join(", ")}`,
      );
    }
  }

  const op: ResolvedOperation = { ...last.op, parameters: params, responses };
  if (last.op.requestBody) {
    op.requestBody = { content: contents((o) => o.requestBody?.content, `${pointer}/requestBody`) };
  } else if (having.some(({ node }) => node.op.requestBody)) {
    ctx.conflict(`${pointer}/requestBody`, "request body removed");
  }
  return op;
}
