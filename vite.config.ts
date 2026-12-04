import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["spec/redmine-openapi/**", ".audit/arena/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ".audit/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "quality/no-conditional-empty-object-spread": "off",
      "@nkzw/no-instanceof": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
    overrides: [
      {
        files: ["packages/*/tests/**"],
        rules: {
          "import-x/no-namespace": "off",
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-return": "off",
          "typescript/no-unsafe-assignment": "off",
          "quality/no-chained-type-assertions": "off",
          "unicorn/consistent-function-scoping": "off",
          "typescript/no-unsafe-type-assertion": "off",
          "quality/no-unsafe-dictionary-type": "off",
          "quality/no-unknown-returns": "off",
          "quality/no-known-value-widening": "off",
          "typescript/no-non-null-assertion": "off",
          "quality/no-array-filter-map": "off",
        },
      },
      {
        files: [
          "scripts/**",
          "packages/sdk/generator/**",
          "packages/*/examples/**",
          "packages/mcp/src/cli.ts",
        ],
        rules: { "no-console": "off" },
      },
      {
        files: ["scripts/**", "packages/sdk/generator/**", "packages/*/examples/**"],
        rules: {
          "quality/no-array-filter-map": "off",
          "typescript/no-non-null-assertion": "off",
          "quality/no-known-value-widening": "off",
          "quality/no-unknown-returns": "off",
          "quality/no-unsafe-dictionary-type": "off",
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
      {
        files: ["packages/sdk/src/core/raw.ts", "packages/mcp/src/json.ts"],
        rules: { "quality/no-unsafe-dictionary-type": "off" },
      },
      {
        files: ["packages/mcp/src/api-keys.ts"],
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
      {
        files: ["scripts/catalog-diff.ts", "scripts/redmine-env.ts"],
        rules: {
          "typescript/no-unsafe-member-access": "off",
          "typescript/no-unsafe-return": "off",
        },
      },
      {
        files: ["scripts/redmine-env.ts"],
        rules: {
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-assignment": "off",
        },
      },
      {
        files: ["scripts/contract-lock.ts"],
        rules: { "typescript/no-unsafe-assignment": "off" },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    projects: ["packages/*"],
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
      "version-packages": { command: "changeset version && vp fmt", cache: false },
      release: { command: "vp run -r build && changeset publish", cache: false },
    },
  },
});
