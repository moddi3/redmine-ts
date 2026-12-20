import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["spec/redmine-openapi/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: cloudflare.ignorePatterns,
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "redmine", specifier: "./tools/oxlint-plugin/index.ts" },
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "redmine/require-suppression-reason": "error",
      "redmine/no-low-value-comments": [
        "error",
        {
          publicApi: [
            "packages/sdk/src/index.ts",
            "packages/sdk/src/catalog.ts",
            "packages/mcp/src/index.ts",
            "packages/mcp/src/node.ts",
            "packages/toolkit/src/index.ts",
            "packages/toolkit/src/node.ts",
            "packages/toolkit/src/workflows.ts",
          ],
        },
      ],
      "redmine/no-scent-comments": "error",
      "unicorn/no-abusive-eslint-disable": "error",
      "quality/no-conditional-empty-object-spread": "off",
      "@nkzw/no-instanceof": "off",
      "no-empty": "error",
    },
    overrides: [
      {
        // dependency-cruiser follows only literal specifiers.
        files: ["packages/**"],
        rules: { "import/no-dynamic-require": ["error", { esmodule: true }] },
      },
      {
        files: ["packages/*/tests/**"],
        rules: {
          "unicorn/consistent-function-scoping": "off",
          "typescript/no-non-null-assertion": "off",
          "import/no-namespace": ["error", { ignore: ["fast-check"] }],
        },
      },
      {
        // The contract and plugins projects poll Docker, so real time is their subject.
        files: ["packages/*/tests/unit/**", "tools/*/tests/**"],
        rules: {
          "redmine/no-own-module-mocking": "error",
          "redmine/no-time-in-tests": "error",
          "redmine/no-unreasoned-test-timeout": "error",
        },
      },
      {
        files: [
          "scripts/**",
          "packages/*/scripts/**",
          "packages/sdk/generator/**",
          "packages/*/examples/**",
          "packages/mcp/src/cli.ts",
        ],
        rules: { "no-console": "off" },
      },
      {
        // Examples are excerpted into the docs, where `process.env.X!` and a cast on what `rm.request`
        // returns read best.
        files: ["packages/*/examples/**"],
        rules: {
          "typescript/no-non-null-assertion": "off",
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
      {
        files: ["packages/sdk/src/generated/**"],
        rules: { "redmine/no-low-value-comments": "off" },
      },
      {
        files: ["packages/sdk/src/core/raw.ts", "packages/toolkit/src/json.ts"],
        rules: { "quality/no-unsafe-dictionary-type": "off" },
      },
      {
        files: ["packages/toolkit/src/api-keys.ts"],
        rules: { "quality/no-unknown-returns": "off" },
      },
      {
        files: [
          "packages/sdk/examples/access.ts",
          "packages/sdk/examples/architecture.ts",
          "packages/sdk/examples/versions.ts",
        ],
        rules: { "typescript/no-unsafe-call": "off" },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    projects: ["packages/*", "tools/*"],
  },
  run: {
    cache: true,
    // Tasks rather than package.json scripts: `cache: true` would replay a script's output on a
    // second run and skip its side effects, such as the version bump or the publish.
    tasks: {
      changeset: { command: "changeset", cache: false },
      // Reads every Markdown file that git lists, which the cache cannot see as inputs.
      "docs:check": { command: "node scripts/check-docs.ts", cache: false },
      // changeset version leaves trailing spaces in multi-paragraph entries, which vp check rejects.
      "version-packages": {
        command: "changeset version && node scripts/sync-server-json.ts && vp fmt",
        cache: false,
      },
      release: { command: "vp run -r build && changeset publish", cache: false },
      "deps:check": { command: "node scripts/check-deps.ts", cache: false },
      evals: { command: "node packages/evals/src/cli.ts", cache: false },
      mutation: { command: "stryker run", cache: false },
      // The first run hides config hints: knip calls the generator's "!" entry
      // redundant, because the gen script already makes it an entry, though not a production one.
      knip: {
        command:
          "knip --no-config-hints && knip --production --workspace packages/sdk --workspace packages/toolkit --workspace packages/mcp",
        cache: false,
      },
    },
  },
});
