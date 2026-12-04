// `node scripts/catalog-diff.ts [base]` lists what changed in the SDK catalog since `base` (origin/main by default):
// operations added or removed, and for each operation every input or output field whose type, enum, or
// requiredness changed, including schemas under `patternProperties` and `additionalProperties`. Descriptions are left out. The catalog holds each method's input and returned item as
// JSON Schema, and the MCP server builds one tool per entry from it, so the list covers both packages.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JsonSchema } from "../packages/sdk/src/core/catalog.ts";

type Schema = JsonSchema;
interface Entry {
  id: string;
  namespace: string;
  verb: string;
  inputSchema: Schema;
  output: { kind: string; schema?: Schema };
}

const base = process.argv[2] ?? "origin/main";
const file = "packages/sdk/src/generated/catalog.ts";

function fieldsOf(value: unknown): Map<string, unknown> {
  return new Map(typeof value === "object" && value !== null ? Object.entries(value) : []);
}

function isEntry(value: unknown): value is Entry {
  const fields = fieldsOf(value);
  return (
    ["id", "namespace", "verb"].every((key) => typeof fields.get(key) === "string") &&
    ["inputSchema", "output"].every((key) => fieldsOf(fields.get(key)).size > 0)
  );
}

async function catalogIn(path: string): Promise<Array<Entry>> {
  const module: unknown = await import(path);
  const catalog = fieldsOf(module).get("CATALOG");
  if (!Array.isArray(catalog) || !catalog.every(isEntry)) {
    throw new Error(`${path} exports no CATALOG of operations`);
  }
  return catalog;
}

async function load(ref: string | null): Promise<Array<Entry>> {
  const text =
    ref === null ? null : execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" });
  if (text === null) {
    return catalogIn(join(process.cwd(), file));
  }
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    writeFileSync(join(dir, "catalog.ts"), text);
    return await catalogIn(join(dir, "catalog.ts"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Path -> what a payload at that path may hold. */
function flatten(
  s: Schema | undefined,
  path: string,
  out: Map<string, string>,
  required = false,
): void {
  if (!s) {
    return;
  }
  const {
    description: _,
    properties,
    items,
    anyOf: alternatives,
    additionalProperties,
    required: req,
    $schema: __,
    patternProperties,
    ...own
  } = s;
  out.set(
    path,
    JSON.stringify({
      ...own,
      ...(required ? { required } : {}),
      ...(alternatives ? { anyOf: alternatives.length } : {}),
      ...(typeof additionalProperties === "boolean" ? { additionalProperties } : {}),
    }),
  );
  for (const [key, p] of Object.entries(properties ?? {})) {
    flatten(p, `${path}.${key}`, out, (req ?? []).includes(key));
  }
  if (items) {
    flatten(items, `${path}[]`, out);
  }
  alternatives?.forEach((a, i) => flatten(a, `${path}|${i}`, out));
  for (const [pattern, p] of Object.entries(patternProperties ?? {})) {
    flatten(p, `${path}{/${pattern}/}`, out);
  }
  if (typeof additionalProperties === "object") {
    flatten(additionalProperties, `${path}{}`, out);
  }
}

function diff(before: Schema | undefined, after: Schema | undefined, root: string): Array<string> {
  const [a, b] = [new Map<string, string>(), new Map<string, string>()];
  flatten(before, root, a);
  flatten(after, root, b);
  const lines: Array<string> = [];
  for (const [path, value] of b) {
    if (!a.has(path)) {
      lines.push(`  + ${path} ${value}`);
    } else if (a.get(path) !== value) {
      lines.push(`  ~ ${path} ${a.get(path)} -> ${value}`);
    }
  }
  for (const [path, value] of a) {
    if (!b.has(path)) {
      lines.push(`  - ${path} ${value}`);
    }
  }
  return lines;
}

const [before, after] = [await load(base), await load(null)];
const name = (e: Entry) => `${e.namespace}.${e.verb} (${e.id})`;
for (const e of after) {
  if (!before.some((b) => b.id === e.id)) {
    console.log(`added ${name(e)}`);
  }
}
for (const e of before) {
  if (!after.some((a) => a.id === e.id)) {
    console.log(`removed ${name(e)}`);
  }
}
for (const e of after) {
  const b = before.find((x) => x.id === e.id);
  if (!b) {
    continue;
  }
  const lines = [
    ...diff(b.inputSchema, e.inputSchema, "in"),
    ...(b.output.kind !== e.output.kind
      ? [`  ~ output kind ${b.output.kind} -> ${e.output.kind}`]
      : []),
    ...diff(b.output.schema, e.output.schema, "out"),
  ];
  if (lines.length > 0) {
    console.log(`${name(e)}\n${lines.join("\n")}`);
  }
}
