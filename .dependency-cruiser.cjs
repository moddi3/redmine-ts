const TOOLKIT_ENTRIES = String.raw`^packages/toolkit/src/(index|node|workflows)\.ts$`;
const ZOD = "(^|/)node_modules/zod/|^zod(/|$)";

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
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
      to: { path: "^packages/(toolkit|mcp)/" },
    },
    {
      name: "engine-imports-no-generated-operations",
      comment:
        "The engine never imports generated operation data; redmine.ts joins the two halves. " +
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
      name: "toolkit-imports-no-server-or-mcp",
      comment:
        "No toolkit file imports the server or the MCP SDK, so the toolkit runs in any agent.",
      severity: "error",
      from: { path: "^packages/toolkit/" },
      to: { path: "^packages/mcp/|@modelcontextprotocol/" },
    },
    {
      name: "light-entries-reach-no-zod",
      comment:
        "The ./node and ./workflows entries, src/workflows/ and both validators reach no zod, " +
        "so the /workflows entry stays light.",
      severity: "error",
      from: {
        path: String.raw`^packages/toolkit/src/(node\.ts|workflows\.ts|workflows/|validator/)`,
      },
      to: { path: ZOD, reachable: true },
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
    doNotFollow: { path: "(^|/)node_modules/" },
    exclude: { path: "(^|/)dist/" },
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
