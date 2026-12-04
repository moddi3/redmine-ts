import { readFileSync } from "node:fs";
import { parseSync } from "vite-plus";

const QUOTED = /^(["'`])(.*)\1$/s;

/**
 * The module specifiers a file names: in each import, `export … from`, dynamic `import()` of a
 * string, and type `import("…")`. A dynamic import of anything else comes back as its source text.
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
    ...importTypes(program),
  ];
}

function importTypes(node: unknown): Array<string> {
  if (Array.isArray(node)) {
    return node.flatMap(importTypes);
  }
  if (typeof node !== "object" || node === null) {
    return [];
  }
  const own =
    "type" in node &&
    node.type === "TSImportType" &&
    "source" in node &&
    typeof node.source === "object" &&
    node.source !== null &&
    "value" in node.source &&
    typeof node.source.value === "string"
      ? [node.source.value]
      : [];
  return [...own, ...Object.values(node).flatMap(importTypes)];
}
