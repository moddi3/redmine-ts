// `node scripts/catalog-diff.ts [base]` lists what changed in the SDK catalog since `base` (origin/main by default):
// operations added or removed, and for each operation every input or output field whose type, enum, or
// requiredness changed, including schemas under `patternProperties` and `additionalProperties`. Descriptions are left out. The catalog holds each method's input and returned item as
// JSON Schema, and the MCP server builds one tool per entry from it, so the list covers both packages.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Schema = Record<string, unknown>;
interface SchemaParts {
  description?: unknown;
  properties?: Record<string, Schema>;
  items?: Schema;
  anyOf?: Array<Schema>;
  additionalProperties?: Schema | boolean;
  required?: Array<string>;
  $schema?: unknown;
  patternProperties?: Record<string, Schema>;
  [key: string]: unknown;
}
interface Entry {
  id: string;
  namespace: string;
  verb: string;
  inputSchema: Schema;
  output: { kind: string; schema?: Schema };
}

const base = process.argv[2] ?? "origin/main";
const file = "packages/sdk/src/generated/catalog.ts";

async function load(ref: string | null): Promise<Array<Entry>> {
  const text =
    ref === null ? null : execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf8" });
  if (text === null) {
    return (await import(join(process.cwd(), file))).CATALOG;
  }
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    writeFileSync(join(dir, "catalog.ts"), text);
    return (await import(join(dir, "catalog.ts"))).CATALOG;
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
  }: SchemaParts = s;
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
