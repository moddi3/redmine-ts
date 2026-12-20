import toolkit from "./packages/toolkit/package.json" with { type: "json" };

const TOOLKIT_ENTRIES = `^packages/toolkit/src/(${Object.entries(toolkit.exports)
  .filter(([key]) => key !== "./package.json")
  .map(([, target]) => target.replace(/^\.\/dist\/(.+)\.mjs$/, "$1"))
  .join("|")})\\.ts$`;
const DIST = "^packages/[^/]+/dist/";
const ZOD = "(^|/)node_modules/zod/|^zod(/|$)";

/** @type {import("dependency-cruiser").IConfiguration} */
export default {
  forbidden: [
    {
      name: "sdk-has-no-dependencies",
      comment: "The SDK has no runtime dependencies and uses only web platform APIs.",
      severity: "error",
      from: { path: "^packages/sdk/src/" },
      to: { pathNot: "^packages/sdk/src/" },
    },
    {
      name: "sdk-imports-no-toolkit-or-server",
      comment: "The toolkit and the server build on the SDK, never the other way round.",
      severity: "error",
      from: { path: "^packages/sdk/" },
      to: { path: ["^packages/toolkit/", "^packages/mcp/"] },
    },
    {
      name: "engine-imports-no-generated-operations",
      comment:
        "The engine never imports generated operation data; index.ts hands it to the engine through redmine.ts. " +
        "core/ may take the version ladder from generated/versions.ts and types from generated/schemas.ts.",
      severity: "error",
      from: { path: "^packages/sdk/src/core/" },
      to: {
        path: "^packages/sdk/src/generated/",
        pathNot: String.raw`^packages/sdk/src/generated/(versions|schemas)\.ts$`,
      },
    },
    {
      name: "engine-takes-generated-schemas-as-types",
      comment: "generated/schemas.ts holds types only, so core/ imports it with `import type`.",
      severity: "error",
      from: { path: "^packages/sdk/src/core/" },
      to: {
        path: String.raw`^packages/sdk/src/generated/schemas\.ts$`,
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "generated-takes-core-as-types",
      comment: "Generated code is data: it takes only types from core/.",
      severity: "error",
      from: { path: "^packages/sdk/src/generated/" },
      to: { path: "^packages/sdk/src/core/", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "toolkit-imports-no-server-or-mcp",
      comment:
        "No toolkit file imports the server or the MCP SDK, so the toolkit runs in any agent.",
      severity: "error",
      from: { path: "^packages/toolkit/" },
      to: { path: ["^packages/mcp/", "@modelcontextprotocol/"] },
    },
    {
      name: "light-entries-reach-no-zod",
      comment:
        "The ./node and ./workflows entries, src/workflows/ and both validators reach no zod, " +
        "so the /workflows entry stays light.",
      severity: "error",
      from: {
        path: [
          String.raw`^packages/toolkit/src/node\.ts$`,
          String.raw`^packages/toolkit/src/workflows\.ts$`,
          "^packages/toolkit/src/workflows/",
          "^packages/toolkit/src/validator/",
        ],
      },
      to: { path: ZOD, reachable: true },
    },
    {
      name: "workflows-use-no-result-budget",
      comment: "src/workflows/ returns typed values, so it never cuts a result to the budget.",
      severity: "error",
      from: { path: "^packages/toolkit/src/workflows/" },
      to: {
        path: String.raw`^packages/toolkit/src/result-budget\.ts$`,
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "server-reaches-toolkit-entries-only",
      comment: "The server imports the toolkit only through its published entries.",
      severity: "error",
      from: { path: "^packages/mcp/src/" },
      to: { path: "^packages/toolkit/", pathNot: TOOLKIT_ENTRIES },
    },
    {
      name: "server-imports-toolkit-by-name",
      comment: "The server names the toolkit by its package name, never by a relative path.",
      severity: "error",
      from: { path: "^packages/mcp/src/" },
      to: { path: "^packages/toolkit/", dependencyTypesNot: ["aliased"] },
    },
    {
      name: "server-tests-import-no-toolkit-source",
      comment: "Server tests import the toolkit by its package name, never its source by path.",
      severity: "error",
      from: { path: "^packages/mcp/tests/" },
      to: { path: "^packages/toolkit/src/", dependencyTypesNot: ["aliased"] },
    },
    {
      name: "source-imports-no-dist",
      comment:
        "tsconfig.depcruise.json maps every published entry to src/, so an import that lands in " +
        "dist/ names an entry the manifests or the paths lack.",
      severity: "error",
      from: { path: "^packages/", pathNot: DIST },
      to: { path: DIST },
    },
    {
      name: "no-runtime-cycles",
      comment: "Modules form no import cycle at run time; type-only edges may close one.",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
    {
      name: "imports-resolve",
      comment:
        "Every rule matches resolved paths, so an import that does not resolve would slip past them.",
      severity: "error",
      from: {},
      to: { couldNotResolve: true, pathNot: "^cloudflare:" },
    },
  ],
  options: {
    doNotFollow: { path: `(^|/)node_modules/|${DIST}` },
    parser: "tsc",
    tsConfig: { fileName: "tsconfig.depcruise.json" },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
  },
};
