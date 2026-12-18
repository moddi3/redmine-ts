import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Access } from "@redmine-ts/sdk";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { connect } from "../connect.ts";
import type { JsonObject } from "../connect.ts";

const ANNOTATIONS = new Set(["$schema", "title", "description", "default"]);

function* schemas(schema: unknown, path: string): Generator<[string, JsonObject]> {
  if (typeof schema !== "object" || schema === null) {
    return;
  }
  const node: JsonObject = Object.fromEntries(Object.entries(schema));
  yield [path, node];
  for (const key of ["properties", "patternProperties", "$defs"]) {
    for (const [name, sub] of Object.entries(node[key] ?? {})) {
      yield* schemas(sub, `${path}.${key}.${name}`);
    }
  }
  for (const key of ["anyOf", "allOf", "oneOf", "prefixItems"]) {
    const subs = node[key] ?? [];
    for (const [i, sub] of (Array.isArray(subs) ? subs : []).entries()) {
      yield* schemas(sub, `${path}.${key}[${i}]`);
    }
  }
  for (const key of ["items", "additionalProperties", "propertyNames", "not"]) {
    yield* schemas(node[key], `${path}.${key}`);
  }
}

describe("listed tool schemas", () => {
  const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-portable-"));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.each(
    (["full", "no-delete", "read-only"] as const).flatMap((access: Access) => [
      [access, false],
      [access, true],
    ]),
  )(
    "declare one type per schema and no untyped schema, %s access, files directory %s",
    async (access, files) => {
      const client = await connect(
        { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access },
        files ? { filesDir: dir } : {},
      );
      for (const tool of (await client.listTools()).tools) {
        for (const [name, schema] of [
          ["inputSchema", tool.inputSchema],
          ["outputSchema", tool.outputSchema],
        ] as const) {
          for (const [path, node] of schemas(schema, `${tool.name} ${name}`)) {
            expect(node.type, path).not.toBeInstanceOf(Array);
            expect(
              Object.keys(node).some((key) => !ANNOTATIONS.has(key)),
              `${path} accepts any value`,
            ).toBe(true);
          }
        }
      }
    },
  );
});
