import { readFileSync } from "node:fs";
import { parseSync } from "vite-plus";

const QUOTED = /^(["'`])(.*)\1$/s;

/**
 * The module specifiers a file names: in each import, `export … from`, and dynamic `import()` of a
 * string. A dynamic import of anything else comes back as its source text.
 */
export function specifiers(path: string): Array<string> {
  const source = readFileSync(path, "utf8");
  const { module, errors } = parseSync(path, source);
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
  ];
}
