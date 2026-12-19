import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { cruise, format } from "dependency-cruiser";
import type { ICruiseResult, IForbiddenRuleType } from "dependency-cruiser";
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";
import mcp from "../packages/mcp/package.json" with { type: "json" };
import sdk from "../packages/sdk/package.json" with { type: "json" };
import toolkit from "../packages/toolkit/package.json" with { type: "json" };
import depcruiseTsConfig from "../tsconfig.depcruise.json" with { type: "json" };

process.chdir(resolve(import.meta.dirname, ".."));

const SOURCE = /\.(?:[cm]?ts|[cm]?js)$/;
/** Its `to.path` names files that must not exist. */
const MATCHES_NOTHING = "source-imports-no-dist";
/** Edges that only a working resolver finds: a path alias, an `imports` alias, a type-only import. */
const KNOWN_EDGES = [
  ["packages/mcp/src/server.ts", "packages/toolkit/src/index.ts", "aliased-tsconfig-paths"],
  ["packages/toolkit/src/tool-layer.ts", "packages/toolkit/src/validator/ajv.ts", "aliased"],
  ["packages/sdk/src/core/files.ts", "packages/sdk/src/generated/schemas.ts", "type-only"],
] as const;

const options = await extractDepcruiseOptions("./.dependency-cruiser.mjs");
const tsConfigFile = options.tsConfig?.fileName;
const tsConfig = tsConfigFile === undefined ? undefined : extractTSConfig(tsConfigFile);
const { output } = await cruise(["packages"], options, {}, { tsConfig });
if (typeof output === "string") {
  throw new TypeError("dependency-cruiser returned text, not the cruise result");
}
const result: ICruiseResult = output;
const report = await format(result, { outputType: "err" });
process.stdout.write(String(report.output));

const problems = [...uncruised(), ...unmatchedRules(), ...missingEdges(), ...pathDrift()];
for (const problem of problems) {
  console.error(`  error deps-guard: ${problem}`);
}
if (problems.length > 0) {
  console.error(`x ${problems.length} problems with what the dependency check covers.`);
  process.exitCode = 1;
}
process.exitCode ||= report.exitCode;

function uncruised(): Array<string> {
  const seen = new Set(result.modules.map((module) => module.source));
  const missed = execFileSync("git", ["ls-files", "packages"], { encoding: "utf8" })
    .split("\n")
    .filter((file) => SOURCE.test(file) && !seen.has(file));
  return missed.length === 0
    ? []
    : [
        `${missed.length} tracked source files were not cruised, such as ${missed.slice(0, 3).join(", ")}`,
      ];
}

function unmatchedRules(): Array<string> {
  return (options.ruleSet?.forbidden ?? []).flatMap((rule) => [
    ...unmatched(rule, "from", rule.from.path),
    ...("to" in rule && rule.name !== MATCHES_NOTHING ? unmatched(rule, "to", rule.to.path) : []),
  ]);
}

function unmatched(rule: IForbiddenRuleType, side: string, path: unknown): Array<string> {
  return [path ?? []]
    .flat()
    .flatMap((pattern) =>
      typeof pattern === "string" &&
      !result.modules.some((module) => new RegExp(pattern).test(module.source))
        ? [`${rule.name}: ${side}.path ${pattern} matches no module`]
        : [],
    );
}

function missingEdges(): Array<string> {
  return KNOWN_EDGES.flatMap(([from, to, type]) =>
    result.modules
      .find((module) => module.source === from)
      ?.dependencies.some(
        (dependency) => dependency.resolved === to && dependency.dependencyTypes.includes(type),
      )
      ? []
      : [`${from} no longer reaches ${to} as ${type}`],
  );
}

function pathDrift(): Array<string> {
  const expected: Record<string, Array<string>> = {};
  for (const manifest of [sdk, toolkit, mcp]) {
    const dir = manifest.name.replace("@redmine-ts/", "");
    const source = (target: string) => [
      target.replace(/^\.\/dist\/(.+)\.mjs$/, `./packages/${dir}/src/$1.ts`),
    ];
    for (const [key, target] of Object.entries(manifest.exports)) {
      if (key !== "./package.json") {
        expected[manifest.name + key.slice(1)] = source(target);
      }
    }
    if ("imports" in manifest) {
      for (const [key, target] of Object.entries(manifest.imports)) {
        expected[key] = source(target.default);
      }
    }
  }
  const actual: Record<string, Array<string>> = depcruiseTsConfig.compilerOptions.paths;
  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])].flatMap((key) =>
    isDeepStrictEqual(actual[key], expected[key])
      ? []
      : [
          `tsconfig.depcruise.json maps ${key} to ${actual[key]?.join(", ") ?? "nothing"}, the manifests to ${expected[key]?.join(", ") ?? "nothing"}`,
        ],
  );
}
