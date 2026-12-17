import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

const sdk = (file: string): string => fileURLToPath(new URL(`../sdk/src/${file}`, import.meta.url));
const toolkit = (file: string): string =>
  fileURLToPath(new URL(`../toolkit/src/${file}`, import.meta.url));

const contractLock = fileURLToPath(new URL("../../scripts/contract-lock.ts", import.meta.url));

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    entry: {
      index: "src/index.ts",
      node: "src/node.ts",
      cli: "src/cli.ts",
    },
    dts: {
      generator: "tsgo",
    },
    // The command is redmine-mcp; without a name, tsdown names it after the package, mcp.
    exports: { exclude: ["cli"], bin: { "redmine-mcp": "./src/cli.ts" } },
    publint: { level: "error" },
    attw: { profile: "esm-only", level: "error" },
  },
  resolve: {
    alias: [
      { find: /^#validator$/, replacement: toolkit("validator/ajv.ts") },
      { find: /^@redmine-ts\/toolkit\/node$/, replacement: toolkit("node.ts") },
      { find: /^@redmine-ts\/toolkit$/, replacement: toolkit("index.ts") },
      { find: /^@redmine-ts\/sdk\/catalog$/, replacement: sdk("catalog.ts") },
      { find: /^@redmine-ts\/sdk$/, replacement: sdk("index.ts") },
    ],
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], testTimeout: 20_000 },
      },
      {
        extends: true,
        test: {
          name: "contract",
          include: ["tests/contract/**/*.test.ts"],
          globalSetup: [contractLock],
          testTimeout: 60_000,
          hookTimeout: 60_000,
          fileParallelism: false,
        },
      },
    ],
  },
});
