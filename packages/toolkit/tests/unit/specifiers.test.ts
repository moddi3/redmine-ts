import { expect, test } from "vite-plus/test";
import { specifiersOf } from "../specifiers.ts";

test.each([
  ["a named import", 'import { a } from "named";', "named"],
  ["a type import", 'import type { A } from "typed";', "typed"],
  ["a side-effect import", 'import "side-effect";', "side-effect"],
  ["a namespace import", 'import * as all from "namespace";\nvoid all;', "namespace"],
  ["an export from", 'export { a as b } from "reexport";', "reexport"],
  ["an export star", 'export * from "star";', "star"],
  ["a type export", 'export type { A } from "type-reexport";', "type-reexport"],
  ["a dynamic import", 'await import("dynamic");', "dynamic"],
  ["a dynamic import over lines", 'await import(\n  "split"\n);', "split"],
  ["an import over lines", 'import {\n  a,\n} from\n  "wrapped";', "wrapped"],
  ["an import type", 'type T = import("import-type").Server;', "import-type"],
  ["a typeof import type", 'let t: typeof import("typeof-import");', "typeof-import"],
  ["a #-import", 'export { compile } from "#validator";', "#validator"],
  ["an import require", 'import fs = require("import-require");\nvoid fs;', "import-require"],
  ["a type import require", 'import type T = require("type-require");', "type-require"],
  ["an export import require", 'export import e = require("export-require");', "export-require"],
])("finds %s", (_form, source, specifier) => {
  expect(specifiersOf("fixture.ts", source)).toContainEqual({ kind: "module", name: specifier });
});

test.each([
  ["a variable", "await import(name);", "name"],
  ["a template with a placeholder", "await import(`./${name}.ts`);", "`./${name}.ts`"],
])("marks a dynamic import of %s as computed", (_form, source, text) => {
  expect(specifiersOf("fixture.ts", source)).toEqual([{ kind: "computed", source: text }]);
});

test("finds nothing in comments and strings", () => {
  expect(
    specifiersOf("fixture.ts", '// import "commented";\nconst text = \'from "quoted"\';'),
  ).toEqual([]);
});

test("does not follow require calls", () => {
  expect(
    specifiersOf(
      "fixture.ts",
      'const a = require("bare");\nconst b = createRequire(import.meta.url)("created");',
    ),
  ).toEqual([]);
});
