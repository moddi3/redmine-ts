import { readFileSync } from "node:fs";
import { parseSync } from "vite-plus";

const QUOTED = /^(["'`])(.*)\1$/s;

/**
 * The module specifiers a file names: in each import, `export … from`, dynamic `import()` of a
 * string, type `import("…")`, and `import … = require("…")`. A dynamic import of anything else
 * comes back as its source text.
 */
export function specifiers(path: string): Array<string> {
  return specifiersOf(path, readFileSync(path, "utf8"));
}

export function specifiersOf(path: string, source: string): Array<string> {
  const { program, module, errors } = parseSync(path, source);
  if (errors.length > 0) {
    throw new Error(`${path} does not parse: ${errors.map((error) => error.message).join("; ")}`);
  }
  return [
    ...module.staticImports.map((entry) => entry.moduleRequest.value),
    ...module.staticExports.flatMap((entry) =>
      entry.entries.flatMap(({ moduleRequest }) =>
        moduleRequest === null ? [] : [moduleRequest.value],
      ),
    ),
    ...module.dynamicImports.map(({ moduleRequest }) => {
      const text = source.slice(moduleRequest.start, moduleRequest.end);
      return QUOTED.exec(text)?.[2] ?? text;
    }),
    ...inTypes(program),
  ];
}

function inTypes(node: unknown): Array<string> {
  if (Array.isArray(node)) {
    return node.flatMap(inTypes);
  }
  if (typeof node !== "object" || node === null) {
    return [];
  }
  const own =
    "type" in node && node.type === "TSImportType" && "source" in node
      ? valueOf(node.source)
      : "type" in node && node.type === "TSExternalModuleReference" && "expression" in node
        ? valueOf(node.expression)
        : [];
  return [...own, ...Object.values(node).flatMap(inTypes)];
}

const valueOf = (literal: unknown): Array<string> =>
  typeof literal === "object" &&
  literal !== null &&
  "value" in literal &&
  typeof literal.value === "string"
    ? [literal.value]
    : [];
