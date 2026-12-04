import { expect, test } from "vite-plus/test";
import { catalogTools } from "../../src/catalog-tools.ts";
import { compile } from "../../src/validator/cfworker.ts";
import { workflowTools } from "../../src/workflow/index.ts";
import { sampleArgs } from "../sample-args.ts";

function ownKeys(value: unknown, seen = new Map<object, string>()): Map<object, string> {
  if (typeof value === "object" && value !== null && !seen.has(value)) {
    seen.set(value, Reflect.ownKeys(value).map(String).join());
    for (const inner of Object.values(value)) {
      ownKeys(inner, seen);
    }
  }
  return seen;
}

test("compiling and running every tool's schemas with @cfworker/json-schema changes none of them", () => {
  const specs = [...workflowTools("full", "/srv/files"), ...catalogTools];
  const schemas = specs.flatMap((tool) => [
    tool.inputSchema,
    tool.outputSchema,
    ...(tool.listedInputSchema === undefined ? [] : [tool.listedInputSchema]),
  ]);
  const before = ownKeys(schemas);
  for (const tool of specs) {
    compile(tool.inputSchema)(sampleArgs(tool.inputSchema));
    compile(tool.inputSchema)({ unknown: [1, "two", null] });
    compile(tool.outputSchema)({});
  }
  const changed = [...ownKeys(schemas)].filter(([object, keys]) => before.get(object) !== keys);
  expect(changed.map(([, keys]) => keys)).toEqual([]);
  expect(before.size).toBeGreaterThan(1000);
});
