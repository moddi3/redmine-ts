import { readFileSync } from "node:fs";
import { parseSync } from "vite-plus";

const QUOTED = /^(["'`])(.*)\1$/s;

export type Specifier =
  | { readonly kind: "module"; readonly name: string }
  | { readonly kind: "computed"; readonly source: string };

const module = (name: string): Specifier => ({ kind: "module", name });

/** Throws for an import whose module is computed at run time, because no check can follow it. */
export function specifiers(path: string): Array<string> {
  return specifiersOf(path, readFileSync(path, "utf8")).map((specifier) => {
    if (specifier.kind === "computed") {
      throw new Error(`${path} imports a module computed at run time: ${specifier.source}`);
    }
    return specifier.name;
  });
}

export function specifiersOf(path: string, source: string): Array<Specifier> {
  const { program, module: parsed, errors } = parseSync(path, source);
  if (errors.length > 0) {
    throw new Error(`${path} does not parse: ${errors.map((error) => error.message).join("; ")}`);
  }
  return [
    ...parsed.staticImports.map((entry) => module(entry.moduleRequest.value)),
    ...parsed.staticExports.flatMap((entry) =>
      entry.entries.flatMap(({ moduleRequest }) =>
        moduleRequest === null ? [] : [module(moduleRequest.value)],
      ),
    ),
    ...parsed.dynamicImports.map(({ moduleRequest }): Specifier => {
      const text = source.slice(moduleRequest.start, moduleRequest.end);
      const [, quote, name] = QUOTED.exec(text) ?? [];
      return name === undefined || (quote === "`" && name.includes("${"))
        ? { kind: "computed", source: text }
        : module(name);
    }),
    ...inTypes(program).map(module),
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
