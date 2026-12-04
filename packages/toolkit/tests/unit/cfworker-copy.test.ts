import { expect, test } from "vite-plus/test";
import { catalogTools } from "../../src/catalog-tools.ts";
import { compile } from "../../src/validator/cfworker.ts";
import { workflowTools } from "../../src/workflow/index.ts";
import { sampleArgs } from "../sample-args.ts";

type Snapshot = Map<object, string>;

/** Each object's own keys, each with its primitive value or an id for the object it holds. */
function snapshot(root: unknown, ids = new Map<unknown, number>()): Snapshot {
  const seen: Snapshot = new Map();
  const id = (value: unknown): number => {
    const known = ids.get(value);
    if (known !== undefined) {
      return known;
    }
    ids.set(value, ids.size);
    return ids.size - 1;
  };
  const visit = (value: unknown): void => {
    if (typeof value !== "object" || value === null || seen.has(value)) {
      return;
    }
    const entries = Reflect.ownKeys(value).map((key) => {
      const field: unknown = Object.getOwnPropertyDescriptor(value, key)?.value;
      return [
        String(key),
        typeof field === "object" && field !== null
          ? `#${id(field)}`
          : `${typeof field}:${String(field)}`,
      ];
    });
    seen.set(value, JSON.stringify(entries));
    for (const key of Reflect.ownKeys(value)) {
      visit(Object.getOwnPropertyDescriptor(value, key)?.value);
    }
  };
  visit(root);
  return seen;
}

test("compiling and running every tool's schemas with @cfworker/json-schema changes none of them", () => {
  const specs = [...workflowTools("full", "/srv/files"), ...catalogTools];
  const schemas = specs.flatMap((tool) => [
    tool.inputSchema,
    tool.outputSchema,
    ...(tool.listedInputSchema === undefined ? [] : [tool.listedInputSchema]),
  ]);
  const ids = new Map<unknown, number>();
  const before = snapshot(schemas, ids);
  for (const tool of specs) {
    compile(tool.inputSchema)(sampleArgs(tool.inputSchema));
    compile(tool.inputSchema)({ unknown: [1, "two", null] });
    compile(tool.outputSchema)({});
  }
  const changed = [...snapshot(schemas, ids)].filter(
    ([object, entries]) => before.get(object) !== entries,
  );
  expect(changed.map(([, entries]) => entries)).toEqual([]);
  expect(before.size).toBeGreaterThan(1000);
});
